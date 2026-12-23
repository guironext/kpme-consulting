"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { runAction, type ActionState } from "@/lib/actions";
import { audit } from "@/lib/audit";
import { pathsFor, payrollCachePaths } from "@/lib/auth/app-paths";
import { requirePermission } from "@/lib/auth/session";
import { db, INTERACTIVE_TX } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";
import { UserError } from "@/lib/errors";
import { periodLabel } from "@/lib/format";
import {
  calculateEmployeePayslip,
  calculatePeriod,
  type IssuablePayslipType,
} from "@/lib/payroll/service";
import {
  isBaseSalaryPayslipLine,
  isCongesRemovedPayslipLine,
  isGratificationPayrollItem,
  isGratificationRemovedPayslipLine,
  isHourlyBaseSalaryLine,
  isSeniorityPayslipLine,
  payslipLineShownOnBulletin,
} from "@/lib/labels";
import { GRATIFICATION_FORMULA, gratificationLineFormula } from "@/lib/payroll/gratification-nombre";
import { syncFormulasAcrossUserCompanies, totalsFromLines } from "@/lib/payroll/formula-catalog";
import {
  evaluateLineFormula,
  FormulaError,
  formulaInputsReady,
  moneyString,
  parseDecimalInput,
  resolvePayslipLineFormula,
} from "@/lib/payroll/line-formula";
import { formObject } from "@/lib/validation/common";

const issuablePayslipType = z.enum(["NORMAL", "CONGES", "GRATIFICATION", "EMPLOYER"]);

async function loadPeriod(organizationId: string, periodId: string) {
  const period = await db.payrollPeriod.findFirst({ where: { id: periodId, organizationId } });
  if (!period) throw new UserError("Période introuvable.");
  return period;
}

function refresh(periodId: string) {
  for (const p of payrollCachePaths(periodId)) revalidatePath(p);
  revalidatePath("/dashboard");
}

// ---------------------------------------------------------------------------

const openSchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100),
  month: z.coerce.number().int().min(1).max(12),
});

export async function openPeriod(_prev: ActionState, formData: FormData): Promise<ActionState> {
  let createdId: string | null = null;
  let role: Awaited<ReturnType<typeof requirePermission>>["role"] | null = null;
  const result = await runAction(async () => {
    const session = await requirePermission("payroll:calculate");
    role = session.role;
    const { year, month } = openSchema.parse(formObject(formData));
    const exists = await db.payrollPeriod.findUnique({
      where: { organizationId_year_month: { organizationId: session.organizationId, year, month } },
    });
    if (exists) throw new UserError(`La période ${periodLabel(year, month)} existe déjà.`);
    const created = await db.$transaction(async (tx) => {
      const p = await tx.payrollPeriod.create({ data: { organizationId: session.organizationId, year, month } });
      await audit(
        session,
        { action: "period.open", entity: "PayrollPeriod", entityId: p.id, summary: `Ouverture de la période ${periodLabel(year, month)}.` },
        tx,
      );
      return p;
    });
    createdId = created.id;
  });
  if (result?.ok && createdId && role) {
    for (const p of payrollCachePaths(createdId)) revalidatePath(p);
    redirect(`${pathsFor(role).payroll}/${createdId}`);
  }
  return result;
}

// ---------------------------------------------------------------------------
// Monthly variables
// ---------------------------------------------------------------------------

const changesSchema = z
  .array(
    z.object({
      employeeId: z.string().min(1),
      itemId: z.string().min(1),
      /** Empty string removes the variable. */
      value: z.string().max(30),
    }),
  )
  .max(20_000);

export async function saveVariables(periodId: string, changesJson: string): Promise<ActionState<{ saved: number }>> {
  return runAction<{ saved: number }>(async () => {
    const session = await requirePermission("variables:write");
    const orgId = session.organizationId;
    const period = await loadPeriod(orgId, periodId);
    if (period.status === "CLOSED") throw new UserError("La période est clôturée.");
    if (period.status === "VALIDATED") throw new UserError("La période est validée : dévalidez-la pour modifier les variables.");

    let parsed: unknown;
    try {
      parsed = JSON.parse(changesJson);
    } catch {
      throw new UserError("Données invalides.");
    }
    const changes = changesSchema.parse(parsed);
    if (changes.length === 0) return { data: { saved: 0 }, message: "Aucune modification." };

    const [items, employees] = await Promise.all([
      db.payrollItem.findMany({ where: { organizationId: orgId, active: true } }),
      db.employee.findMany({
        where: { organizationId: orgId, id: { in: [...new Set(changes.map((c) => c.employeeId))] } },
        select: { id: true },
      }),
    ]);
    const itemById = new Map(items.map((i) => [i.id, i]));
    const employeeIds = new Set(employees.map((e) => e.id));

    const ops = [];
    for (const change of changes) {
      const item = itemById.get(change.itemId);
      if (!item || !employeeIds.has(change.employeeId)) throw new UserError("Référence invalide dans la grille.");
      const key = { periodId_employeeId_itemId: { periodId, employeeId: change.employeeId, itemId: change.itemId } };
      const raw = change.value.replace(/[\s\u00a0\u202f]/g, "").replace(",", ".");
      if (raw === "") {
        ops.push(db.payrollVariable.deleteMany({ where: { periodId, employeeId: change.employeeId, itemId: change.itemId, organizationId: orgId } }));
        continue;
      }
      if (!/^-?\d+(\.\d+)?$/.test(raw)) throw new UserError(`Valeur invalide : « ${change.value} ».`);
      if (item.calc !== "AMOUNT" && Number(raw) < 0) throw new UserError(`${item.label} : valeur négative interdite.`);
      const field =
        item.calc === "AMOUNT" ? { amount: raw } : item.calc === "RATE_OF_BASE" ? { rate: raw } : { quantity: raw };
      ops.push(
        db.payrollVariable.upsert({
          where: key,
          create: { organizationId: orgId, periodId, employeeId: change.employeeId, itemId: item.id, updatedBy: session.userId, ...field },
          update: { amount: null, quantity: null, rate: null, updatedBy: session.userId, ...field },
        }),
      );
    }

    await db.$transaction([
      ...ops,
      // Variables changed: the previous calculation is stale and must be redone.
      db.payrollPeriod.update({ where: { id: periodId }, data: { status: "OPEN", calculatedAt: null } }),
      db.auditLog.create({
        data: {
          organizationId: orgId,
          actorId: session.userId,
          actorName: session.displayName,
          action: "variables.save",
          entity: "PayrollPeriod",
          entityId: periodId,
          summary: `Saisie des variables ${periodLabel(period.year, period.month)} : ${changes.length} modification(s).`,
          after: { changes: changes.length },
        },
      }),
    ]);
    refresh(periodId);
    return { data: { saved: changes.length }, message: `${changes.length} modification(s) enregistrée(s). Relancez le calcul.` };
  });
}

// ---------------------------------------------------------------------------
// Workflow
// ---------------------------------------------------------------------------

type Transition = (session: Awaited<ReturnType<typeof requirePermission>>) => Promise<string>;

async function transition(periodId: string, permission: Parameters<typeof requirePermission>[0], run: Transition): Promise<ActionState> {
  const result = await runAction(async () => {
    const session = await requirePermission(permission);
    const message = await run(session);
    refresh(periodId);
    return { message };
  });
  return result;
}

export async function calculateAction(periodId: string, _prev: ActionState, _fd: FormData): Promise<ActionState> {
  return transition(periodId, "payroll:calculate", async (session) => {
    const summary = await calculatePeriod(session, periodId);
    return `${summary.calculated} bulletin(s) calculé(s) en ${summary.durationMs} ms${
      summary.errors ? ` — ${summary.errors} contrôle(s) bloquant(s) à corriger` : ""
    }.`;
  });
}

function salaryLineForRecalc<T extends { label: string; section: string }>(
  lines: T[],
  payslipType: string,
): T | undefined {
  return (
    lines.find((line) => line.section === "EARNING" && isBaseSalaryPayslipLine(line)) ??
    lines.find((line) => line.section === "EARNING" && isHourlyBaseSalaryLine(line))
  );
}

/** Recalculate the open bulletin from the edited salary Base and Taux. */
export async function recalculatePayslipSalary(
  payslipId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await runAction(async () => {
    const session = await requirePermission("payroll:validate");
    const orgId = session.organizationId;
    const payslip = await db.payslip.findFirst({
      where: { id: payslipId, organizationId: orgId },
      include: { period: true, lines: { orderBy: { sortOrder: "asc" } } },
    });
    if (!payslip) throw new UserError("Bulletin introuvable.");
    if (payslip.period.status === "CLOSED") {
      throw new UserError("La période est clôturée : modification impossible.");
    }

    if (payslip.type === "GRATIFICATION") {
      const base = parseDecimalInput(String(formData.get("base") ?? ""));
      const rate = parseDecimalInput(String(formData.get("rate") ?? ""));
      const nombre = parseDecimalInput(String(formData.get("nombre") ?? ""));
      if (base === null) throw new UserError("Indiquez la base de la gratification.");
      if (rate === null) throw new UserError("Indiquez le taux de la gratification.");
      if (nombre === null) throw new UserError("Indiquez le nombre de la gratification.");
      if (base < 0 || rate < 0 || nombre < 0) {
        throw new UserError("La base, le taux et le nombre de la gratification doivent être positifs.");
      }

      const gratification = payslip.lines.find((line) => isGratificationPayrollItem(line));
      if (!gratification) throw new UserError("Aucune ligne Gratification à recalculer sur ce bulletin.");

      const amount = Math.round(base * rate * nombre);
      await db.$transaction(async (tx) => {
        await tx.payslipLine.update({
          where: { id: gratification.id },
          data: {
            base: String(base),
            rate: String(rate),
            quantity: String(nombre),
            amount: String(amount),
            formula: GRATIFICATION_FORMULA,
            note: `${base} × ${rate} × ${nombre}`,
          },
        });
        await audit(
          session,
          {
            action: "payslip.recalculate_salary",
            entity: "Payslip",
            entityId: payslip.id,
            summary: `Recalcul de la gratification du bulletin ${payslip.number} : base ${base} × taux ${rate} × nombre ${nombre}.`,
            before: {
              amount: gratification.amount.toString(),
              base: gratification.base?.toString() ?? null,
              rate: gratification.rate?.toString() ?? null,
              quantity: gratification.quantity?.toString() ?? null,
            },
            after: { amount: String(amount), base: String(base), rate: String(rate), quantity: String(nombre) },
          },
          tx,
        );
      }, INTERACTIVE_TX);

      const { ensurePayslipExceptionalLines } = await import("@/lib/payroll/exceptional-lines");
      await ensurePayslipExceptionalLines(orgId, payslip.id);
      const { refreshPayslipStatutoryAmounts } = await import("@/lib/payroll/recurring-lines");
      await refreshPayslipStatutoryAmounts(orgId, payslip.id);
      const { ensurePayslipCmu } = await import("@/lib/payroll/cmu");
      await ensurePayslipCmu(orgId, payslip.id);
      const { recomputePayslipTotals } = await import("@/lib/payroll/payslip-totals");
      await recomputePayslipTotals(orgId, payslip.id);
      return { message: "Gratification recalculée." };
    }

    const base = parseDecimalInput(String(formData.get("base") ?? ""));
    const rateRaw = String(formData.get("rate") ?? "").trim();
    const rate = rateRaw ? parseDecimalInput(rateRaw) : null;
    if (base === null) throw new UserError("Indiquez la base du salaire.");
    if (rateRaw && rate === null) throw new UserError("Le taux du salaire est invalide.");
    if (base < 0 || (rate !== null && rate < 0)) {
      throw new UserError("La base et le taux du salaire doivent être positifs.");
    }

    const salary = salaryLineForRecalc(payslip.lines, payslip.type);
    if (!salary) throw new UserError("Aucune ligne de salaire à recalculer sur ce bulletin.");

    const amount = Math.round(rate === null ? base : base * rate);
    const hours = payslip.type === "EMPLOYER" ? rate : null;
    const note =
      payslip.type === "EMPLOYER" && hours !== null
        ? `${hours} h × ${base.toFixed(2)}`
        : salary.note;

    await db.$transaction(async (tx) => {
      await tx.payslipLine.update({
        where: { id: salary.id },
        data: {
          base: String(base),
          rate: rate === null ? null : String(rate),
          amount: String(amount),
          formula: rate === null ? salary.formula : "BASE * RATE",
          note,
        },
      });

      const seniority = payslip.lines.find(
        (line) => line.section === "EARNING" && isSeniorityPayslipLine(line),
      );
      if (seniority) {
        const seniorityRate = seniority.rate === null ? null : Number(seniority.rate);
        const seniorityAmount =
          seniorityRate !== null && Number.isFinite(seniorityRate)
            ? Math.round((amount * seniorityRate) / 100)
            : Number(seniority.amount);
        await tx.payslipLine.update({
          where: { id: seniority.id },
          data: {
            base: String(amount),
            amount: String(seniorityAmount),
          },
        });
      }

      await audit(
        session,
        {
          action: "payslip.recalculate_salary",
          entity: "Payslip",
          entityId: payslip.id,
          summary: `Recalcul du salaire du bulletin ${payslip.number} : base ${base}${rate === null ? "" : ` × taux ${rate}`}.`,
          before: { amount: salary.amount.toString(), base: salary.base?.toString() ?? null, rate: salary.rate?.toString() ?? null },
          after: { amount: String(amount), base: String(base), rate: rate === null ? null : String(rate) },
        },
        tx,
      );
    }, INTERACTIVE_TX);

    const { removePayslipHourlyBaseSalaryLine } = await import("@/lib/payroll/hourly-base");
    await removePayslipHourlyBaseSalaryLine(orgId, payslip.id);
    const { refreshPayslipStatutoryAmounts } = await import("@/lib/payroll/recurring-lines");
    await refreshPayslipStatutoryAmounts(orgId, payslip.id);
    const { ensurePayslipCmu } = await import("@/lib/payroll/cmu");
    await ensurePayslipCmu(orgId, payslip.id);
    const { recomputePayslipTotals } = await import("@/lib/payroll/payslip-totals");
    await recomputePayslipTotals(orgId, payslip.id);

    return { message: "Salaire recalculé." };
  });

  if (result?.ok) {
    const payslip = await db.payslip.findFirst({
      where: { id: payslipId },
      select: { periodId: true },
    });
    if (payslip) {
      refresh(payslip.periodId);
      revalidatePath(`/payroll/${payslip.periodId}/payslips/${payslipId}`);
      revalidatePath(`/gestionnaire/paie/${payslip.periodId}/payslips/${payslipId}`);
      revalidatePath(`/gestionnaire/bulletins/${payslip.periodId}`);
    }
  }
  return result;
}

/** Create or replace one employee's bulletin of a given type on a period. */
export async function createEmployeeBulletin(
  periodId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  let payslipId: string | null = null;
  let role: Awaited<ReturnType<typeof requirePermission>>["role"] | null = null;
  const result = await runAction(async () => {
    const session = await requirePermission("payroll:calculate");
    role = session.role;
    const employeeId = String(formData.get("employeeId") ?? "").trim();
    if (!employeeId) throw new UserError("Choisissez un salarié.");
    const typeRaw = String(formData.get("payslipType") ?? "NORMAL").trim();
    const payslipType = issuablePayslipType.parse(typeRaw) as IssuablePayslipType;
    const belongs = await db.employee.count({
      where: { id: employeeId, organizationId: session.organizationId },
    });
    if (!belongs) throw new UserError("Ce salarié n'appartient pas à la société active.");
    const created = await calculateEmployeePayslip(session, periodId, employeeId, payslipType);
    payslipId = created.payslipId;
    return { message: "Bulletin créé." };
  });
  if (result?.ok && payslipId && role) {
    refresh(periodId);
    revalidatePath(`/gestionnaire/bulletins/${periodId}`);
    revalidatePath(`/bulletins/${periodId}`);
    redirect(`${pathsFor(role).payroll}/${periodId}/payslips/${payslipId}`);
  }
  return result;
}

/** Delete a whole payroll period, including its bulletins, variables and controls. Closed periods stay locked. */
export async function deletePeriod(
  periodId: string,
  _prev: ActionState,
  _formData: FormData,
): Promise<ActionState> {
  const result = await runAction(async () => {
    const session = await requirePermission("payroll:calculate");
    const orgId = session.organizationId;
    const period = await loadPeriod(orgId, periodId);
    if (period.status === "CLOSED") {
      throw new UserError("La période est clôturée : suppression impossible.");
    }

    const label = periodLabel(period.year, period.month);
    await db.$transaction(async (tx) => {
      await tx.payrollPeriod.delete({ where: { id: period.id } });
      await audit(
        session,
        {
          action: "period.delete",
          entity: "PayrollPeriod",
          entityId: period.id,
          summary: `Suppression de la période ${label}.`,
          before: { year: period.year, month: period.month, status: period.status },
        },
        tx,
      );
    }, INTERACTIVE_TX);

    return { message: `Période ${label} supprimée.` };
  });
  if (result?.ok) {
    refresh(periodId);
    revalidatePath("/gestionnaire/bulletins");
    revalidatePath("/bulletins");
    revalidatePath(`/gestionnaire/bulletins/${periodId}`);
    revalidatePath(`/bulletins/${periodId}`);
  }
  return result;
}

/** Remove a salarié from this period: their bulletins leave the cycle, and a later calculation skips them. */
export async function deletePeriodEmployee(
  periodId: string,
  employeeId: string,
  _prev: ActionState,
  _formData: FormData,
): Promise<ActionState> {
  const result = await runAction(async () => {
    const session = await requirePermission("payroll:calculate");
    const orgId = session.organizationId;
    const period = await loadPeriod(orgId, periodId);
    if (period.status === "CLOSED") {
      throw new UserError("La période est clôturée : suppression impossible.");
    }
    if (period.status === "VALIDATED") {
      throw new UserError("La période est validée : dévalidez-la pour retirer un salarié.");
    }

    const employee = await db.employee.findFirst({
      where: { id: employeeId, organizationId: orgId },
      select: { id: true, firstName: true, lastName: true, matricule: true },
    });
    if (!employee) throw new UserError("Salarié introuvable.");

    const slips = await db.payslip.findMany({
      where: { organizationId: orgId, periodId, employeeId },
      select: { id: true, number: true, type: true },
    });
    if (slips.length === 0) throw new UserError("Ce salarié n'a pas de bulletin sur cette période.");

    await db.$transaction(async (tx) => {
      await tx.payslip.deleteMany({ where: { organizationId: orgId, periodId, employeeId } });
      await tx.payrollAlert.deleteMany({ where: { organizationId: orgId, periodId, employeeId } });
      await tx.payrollVariable.deleteMany({ where: { organizationId: orgId, periodId, employeeId } });
      await tx.payrollPeriodExclusion.upsert({
        where: { periodId_employeeId: { periodId, employeeId } },
        create: { organizationId: orgId, periodId, employeeId },
        update: {},
      });
      await audit(
        session,
        {
          action: "period.employee.delete",
          entity: "PayrollPeriod",
          entityId: periodId,
          summary: `Retrait de ${employee.lastName} ${employee.firstName} (${employee.matricule}) de la paie ${periodLabel(period.year, period.month)}.`,
          before: { employeeId, payslips: slips.map((slip) => slip.number) },
        },
        tx,
      );
    }, INTERACTIVE_TX);

    return { message: `${employee.lastName} ${employee.firstName} a été retiré de cette période.` };
  });
  if (result?.ok) {
    refresh(periodId);
    revalidatePath(`/gestionnaire/bulletins/${periodId}`);
    revalidatePath(`/bulletins/${periodId}`);
    revalidatePath("/gestionnaire/bulletins");
    revalidatePath("/bulletins");
    revalidatePath(`/payroll/${periodId}/variables`);
    revalidatePath(`/gestionnaire/paie/${periodId}/variables`);
  }
  return result;
}

export async function validatePeriodAction(periodId: string, _prev: ActionState, _fd: FormData): Promise<ActionState> {
  return transition(periodId, "payroll:validate", async (session) => {
    const period = await loadPeriod(session.organizationId, periodId);
    if (period.status !== "CALCULATED") throw new UserError("Seule une période calculée peut être validée.");
    const blocking = await db.payrollAlert.count({
      where: { periodId, organizationId: session.organizationId, severity: "ERROR" },
    });
    if (blocking > 0) throw new UserError(`${blocking} contrôle(s) bloquant(s) à corriger avant validation.`);
    await db.$transaction(async (tx) => {
      await tx.payrollPeriod.update({
        where: { id: periodId },
        data: { status: "VALIDATED", validatedAt: new Date(), validatedBy: session.userId },
      });
      await audit(session, { action: "period.validate", entity: "PayrollPeriod", entityId: periodId, summary: `Validation de la paie ${periodLabel(period.year, period.month)}.` }, tx);
    });
    return "Période validée.";
  });
}

export async function reopenPeriodAction(periodId: string, _prev: ActionState, _fd: FormData): Promise<ActionState> {
  return transition(periodId, "payroll:validate", async (session) => {
    const period = await loadPeriod(session.organizationId, periodId);
    if (period.status !== "VALIDATED") throw new UserError("Seule une période validée peut être dévalidée.");
    await db.$transaction(async (tx) => {
      await tx.payrollPeriod.update({
        where: { id: periodId },
        data: { status: "CALCULATED", validatedAt: null, validatedBy: null },
      });
      await audit(session, { action: "period.unvalidate", entity: "PayrollPeriod", entityId: periodId, summary: `Dévalidation de la paie ${periodLabel(period.year, period.month)}.` }, tx);
    });
    return "Période dévalidée : elle peut être recalculée.";
  });
}

export async function closePeriodAction(periodId: string, _prev: ActionState, _fd: FormData): Promise<ActionState> {
  return transition(periodId, "payroll:close", async (session) => {
    const period = await loadPeriod(session.organizationId, periodId);
    if (period.status !== "VALIDATED") throw new UserError("Seule une période validée peut être clôturée.");
    await db.$transaction(async (tx) => {
      await tx.payrollPeriod.update({
        where: { id: periodId },
        data: { status: "CLOSED", closedAt: new Date(), closedBy: session.userId },
      });
      await audit(session, { action: "period.close", entity: "PayrollPeriod", entityId: periodId, summary: `Clôture de la paie ${periodLabel(period.year, period.month)} (verrouillée).` }, tx);
    });
    return "Période clôturée et verrouillée.";
  });
}

// ---------------------------------------------------------------------------
// Manual payslip line edits (gestionnaire, after issue / validation)
// ---------------------------------------------------------------------------

const LINE_SECTIONS_ENUM = z.enum([
  "EARNING",
  "EMPLOYEE_CONTRIBUTION",
  "TAX",
  "DEDUCTION",
  "EMPLOYER_CONTRIBUTION",
  "EMPLOYER_TAX",
]);

const PAYSLIP_RUBRIQUE_ENUM = z.enum([
  "EARNING",
  "NON_IMPOSABLE",
  "EXCEPTIONAL",
  "EMPLOYEE_CONTRIBUTION",
  "TAX",
  "DEDUCTION",
  "EMPLOYER_CONTRIBUTION",
  "EMPLOYER_TAX",
]);

const editableLineSchema = z.object({
  id: z.string().min(1),
  code: z
    .string()
    .trim()
    .min(1, "Code requis.")
    .max(10)
    .regex(/^\d{1,10}$/, "N° ASCII numérique requis (ex. 1000, 1020)."),
  label: z.string().trim().min(1, "Libellé requis.").max(200),
  section: LINE_SECTIONS_ENUM,
  rubrique: PAYSLIP_RUBRIQUE_ENUM.nullable().optional(),
  base: z.string().optional(),
  rate: z.string().optional(),
  quantity: z.string().optional(),
  amount: z.string().optional(),
  formula: z.string().optional(),
  note: z.string().optional(),
  deleted: z.boolean().optional(),
});

const editablePayloadSchema = z.object({
  lines: z.array(editableLineSchema).min(1, "Au moins une ligne est requise."),
});

/**
 * Replace / update / delete payslip lines, evaluate formulas, recompute totals.
 * Allowed while the period is OPEN / CALCULATED / VALIDATED — not CLOSED.
 */
export async function updatePayslipLines(
  payslipId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await runAction(async () => {
    const session = await requirePermission("payroll:validate");
    const orgId = session.organizationId;

    const payslip = await db.payslip.findFirst({
      where: { id: payslipId, organizationId: orgId },
      include: { period: true, lines: true },
    });
    if (!payslip) throw new UserError("Bulletin introuvable.");
    if (payslip.period.status === "CLOSED") {
      throw new UserError("La période est clôturée : modification impossible.");
    }

    const rawPayload = formData.get("payload");
    if (typeof rawPayload !== "string" || !rawPayload.trim()) {
      throw new UserError("Données de bulletin manquantes.");
    }
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawPayload);
    } catch {
      throw new UserError("Données de bulletin invalides.");
    }
    const payload = editablePayloadSchema.parse(parsedJson);
    const active = payload.lines.filter(
      (l) =>
        !l.deleted &&
        !(payslip.type === "GRATIFICATION" && isGratificationRemovedPayslipLine(l)) &&
        !(payslip.type === "CONGES" && isCongesRemovedPayslipLine(l)),
    );
    if (active.length === 0) throw new UserError("Conservez au moins une ligne sur le bulletin.");

    const codes = active.map((l) => l.code.toUpperCase());
    if (new Set(codes).size !== codes.length) {
      throw new UserError("Chaque code de ligne doit être unique sur le bulletin.");
    }

    const existingById = new Map(payslip.lines.map((l) => [l.id, l]));
    for (const line of active) {
      if (!line.id.startsWith("new:") && !existingById.has(line.id)) {
        throw new UserError("Ligne de bulletin invalide.");
      }
    }

    // Resolve amounts: formula wins when present; variables can reference other line codes.
    type Resolved = {
      id: string;
      isNew: boolean;
      code: string;
      label: string;
      section: z.infer<typeof LINE_SECTIONS_ENUM>;
      rubrique: string | null;
      base: string | null;
      rate: string | null;
      quantity: string | null;
      amount: string;
      formula: string | null;
      note: string | null;
      sortOrder: number;
    };

    const resolved: Resolved[] = active.map((line, index) => {
      const base = parseDecimalInput(line.base ?? "");
      const rate = parseDecimalInput(line.rate ?? "");
      const nombre = parseDecimalInput(line.quantity ?? "");
      const formula =
        payslip.type === "GRATIFICATION" && isGratificationPayrollItem({ label: line.label })
          ? gratificationLineFormula(line.formula)
          : resolvePayslipLineFormula({
              formula: line.formula,
              base: line.base,
              rate: line.rate,
              hourly: isHourlyBaseSalaryLine({ label: line.label }),
            });
      let amount: number | null = parseDecimalInput(line.amount ?? "");

      if (formula && formulaInputsReady(formula, line.base, line.rate, line.quantity)) {
        try {
          // First pass: BASE / RATE / NOMBRE only (cross-line refs filled in second pass).
          amount = evaluateLineFormula(formula, {
            BASE: base ?? 0,
            RATE: rate ?? 0,
            NOMBRE: nombre ?? 0,
          });
        } catch (error) {
          if (error instanceof FormulaError && /Variable inconnue/i.test(error.message)) {
            // Defer cross-line evaluation; keep the form amount as a seed.
          } else if (error instanceof FormulaError) {
            throw new UserError(`${line.label || line.code} : ${error.message}`);
          } else {
            throw error;
          }
        }
      }

      if (amount === null && !formula) {
        throw new UserError(`${line.label || line.code} : indiquez un montant ou une formule.`);
      }
      if (amount === null) amount = 0;

      return {
        id: line.id,
        isNew: line.id.startsWith("new:"),
        code: line.code.trim().toUpperCase(),
        label: line.label.trim(),
        section: line.section,
        rubrique: line.rubrique ?? null,
        base: base === null ? null : String(base),
        rate: rate === null ? null : String(rate),
        quantity: nombre === null ? null : String(nombre),
        amount: moneyString(amount),
        formula,
        note: (line.note ?? "").trim() || null,
        sortOrder: index + 1,
      };
    });

    // Second pass for formulas that reference other line codes.
    const amountByCode: Record<string, number> = {};
    for (const r of resolved) amountByCode[r.code] = Number(r.amount);

    for (let pass = 0; pass < resolved.length; pass++) {
      let changed = false;
      for (const r of resolved) {
        if (!r.formula) continue;
        if (!formulaInputsReady(r.formula, r.base, r.rate, r.quantity)) continue;
        const base = r.base === null ? 0 : Number(r.base);
        const rate = r.rate === null ? 0 : Number(r.rate);
        const nombre = r.quantity === null ? 0 : Number(r.quantity);
        try {
          const next = evaluateLineFormula(r.formula, {
            BASE: base,
            RATE: rate,
            NOMBRE: nombre,
            ...amountByCode,
          });
          const asStr = moneyString(next);
          if (asStr !== r.amount) {
            r.amount = asStr;
            amountByCode[r.code] = next;
            changed = true;
          }
        } catch (error) {
          if (error instanceof FormulaError) {
            throw new UserError(`${r.label} : ${error.message}`);
          }
          throw error;
        }
      }
      if (!changed) break;
    }

    const deletedIds = payslip.lines
      .filter(
        (l) =>
          (payslip.type === "GRATIFICATION" && isGratificationRemovedPayslipLine(l)) ||
          (payslip.type === "CONGES" && isCongesRemovedPayslipLine(l)) ||
          (payslipLineShownOnBulletin(l, payslip.type) && !resolved.some((r) => r.id === l.id)),
      )
      .map((l) => l.id);

    await db.$transaction(async (tx) => {
      if (deletedIds.length) {
        await tx.payslipLine.deleteMany({
          where: { payslipId: payslip.id, organizationId: orgId, id: { in: deletedIds } },
        });
      }

      const created = resolved.filter((r) => r.isNew);
      const updated = resolved.filter((r) => !r.isNew);
      if (created.length > 0) {
        await tx.payslipLine.createMany({
          data: created.map((r) => ({
            organizationId: orgId,
            payslipId: payslip.id,
            code: r.code,
            label: r.label,
            section: r.section,
            rubrique: r.rubrique,
            base: r.base,
            rate: r.rate,
            quantity: r.quantity,
            amount: r.amount,
            formula: r.formula,
            note: r.note,
            sortOrder: r.sortOrder,
            manual: true,
          })),
        });
      }
      if (updated.length > 0) {
        // One statement keeps the save under the transaction timeout on Neon.
        await tx.$executeRaw`
          UPDATE "PayslipLine" AS line
          SET
            code = data.code,
            label = data.label,
            section = data.section,
            rubrique = data.rubrique,
            base = data.base,
            rate = data.rate,
            quantity = data.quantity,
            amount = data.amount,
            formula = data.formula,
            note = data.note,
            "sortOrder" = data.sort_order
          FROM (
            VALUES ${Prisma.join(
              updated.map(
                (r) => Prisma.sql`(
                  ${r.id},
                  ${r.code},
                  ${r.label},
                  ${r.section}::"LineSection",
                  ${r.rubrique},
                  ${r.base}::numeric,
                  ${r.rate}::numeric,
                  ${r.quantity}::numeric,
                  ${r.amount}::numeric,
                  ${r.formula},
                  ${r.note},
                  ${r.sortOrder}::int
                )`,
              ),
            )}
          ) AS data(id, code, label, section, rubrique, base, rate, quantity, amount, formula, note, sort_order)
          WHERE line.id = data.id
            AND line."payslipId" = ${payslip.id}
            AND line."organizationId" = ${orgId}
        `;
      }

      const lines = await tx.payslipLine.findMany({ where: { payslipId: payslip.id } });
      const planItems = await tx.payrollItem.findMany({
        where: { organizationId: orgId },
        select: { code: true, label: true, kind: true, taxable: true, cnpsSubject: true, active: true },
      });
      const totals = totalsFromLines(
        lines.map((line) => ({
          code: line.code,
          label: line.label,
          section: line.section,
          amount: line.amount.toString(),
          rubrique: line.rubrique,
        })),
        planItems,
        payslip.type,
      );
      const gross = totals.gross;
      const employeeContributions = totals.employeeContributions;
      const its = totals.its;
      const deductions = totals.deductions;
      const employerContributions = totals.employerContributions;
      const employerTaxes = totals.employerTaxes;
      const netPay = totals.netPay;
      const employerCost = totals.employerCost;

      const prevWarnings = (payslip.warnings as Array<{ code: string; message: string }>) ?? [];
      const warnings = [
        ...prevWarnings.filter((w) => w.code !== "MANUAL_EDIT"),
        {
          code: "MANUAL_EDIT",
          message:
            "Bulletin modifié manuellement par le gestionnaire (lignes ajoutées, modifiées ou supprimées).",
        },
      ];

      await tx.payslip.update({
        where: { id: payslip.id },
        data: {
          gross,
          employeeContributions,
          its,
          deductions,
          employerContributions,
          employerTaxes,
          netPay,
          employerCost,
          warnings,
        },
      });

      await audit(
        session,
        {
          action: "payslip.manual_edit",
          entity: "Payslip",
          entityId: payslip.id,
          summary: `Édition manuelle du bulletin ${payslip.number} : ${resolved.length} ligne(s), ${deletedIds.length} suppression(s).`,
          before: {
            netPay: payslip.netPay,
            lineCount: payslip.lines.length,
          },
          after: {
            netPay,
            lineCount: resolved.length,
            deleted: deletedIds.length,
          },
        },
        tx,
      );
    }, INTERACTIVE_TX);

    const { removePayslipHourlyBaseSalaryLine } = await import("@/lib/payroll/hourly-base");
    await removePayslipHourlyBaseSalaryLine(orgId, payslip.id);
    const { ensurePayslipExceptionalLines } = await import("@/lib/payroll/exceptional-lines");
    await ensurePayslipExceptionalLines(orgId, payslip.id);

    // Keep formulas on payroll rubriques for every company of this user (numeric codes included).
    const formulaEntries = resolved
      .filter((r) => Boolean(r.formula?.trim()))
      .map((r) => ({
        code: r.code,
        formula: r.formula,
        label: r.label,
        section: r.section,
      }));
    const synced = await syncFormulasAcrossUserCompanies(session.userId, formulaEntries);

    return {
      message:
        synced > 0
          ? `Bulletin mis à jour. Formules conservées sur ${synced} rubrique(s) de vos sociétés.`
          : "Bulletin mis à jour.",
    };
  });

  if (result?.ok) {
    const payslip = await db.payslip.findFirst({
      where: { id: payslipId },
      select: { periodId: true },
    });
    if (payslip) {
      refresh(payslip.periodId);
      revalidatePath(`/payroll/${payslip.periodId}/payslips/${payslipId}`);
      revalidatePath(`/gestionnaire/paie/${payslip.periodId}/payslips/${payslipId}`);
      revalidatePath(`/gestionnaire/bulletins/${payslip.periodId}`);
      revalidatePath(`/bulletins/${payslip.periodId}`);
      revalidatePath("/settings/payroll-items");
      revalidatePath("/gestionnaire/parametres/payroll-items");
    }
  }
  return result;
}
