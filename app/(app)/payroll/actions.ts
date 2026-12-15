"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { runAction, type ActionState } from "@/lib/actions";
import { audit } from "@/lib/audit";
import { pathsFor, payrollCachePaths } from "@/lib/auth/app-paths";
import { requirePermission } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { periodLabel } from "@/lib/format";
import {
  calculateEmployeePayslip,
  calculatePeriod,
  type IssuablePayslipType,
} from "@/lib/payroll/service";
import { formObject } from "@/lib/validation/common";

const issuablePayslipType = z.enum(["NORMAL", "CONGES", "GRATIFICATION"]);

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

const lineAmountSchema = z
  .string()
  .transform((s) => s.replace(/[\s\u00a0\u202f]/g, "").replace(",", "."))
  .pipe(z.string().regex(/^-?\d+(\.\d{1,2})?$/, "Montant invalide."));

/**
 * Update payslip line amounts by hand and recompute header totals.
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

    const updates: Array<{ id: string; amount: string; before: string }> = [];
    for (const line of payslip.lines) {
      const raw = formData.get(`amount_${line.id}`);
      if (typeof raw !== "string") continue;
      const amount = lineAmountSchema.parse(raw.trim());
      const before = line.amount.toString();
      if (amount === before) continue;
      updates.push({ id: line.id, amount, before });
    }
    if (updates.length === 0) return { message: "Aucune modification." };

    const updateIds = new Set(updates.map((u) => u.id));
    for (const id of updateIds) {
      if (!payslip.lines.some((l) => l.id === id)) {
        throw new UserError("Ligne de bulletin invalide.");
      }
    }

    await db.$transaction(async (tx) => {
      for (const u of updates) {
        await tx.payslipLine.update({
          where: { id: u.id },
          data: { amount: u.amount },
        });
      }

      const lines = await tx.payslipLine.findMany({ where: { payslipId: payslip.id } });
      const sumSection = (section: (typeof lines)[number]["section"]) =>
        lines.filter((l) => l.section === section).reduce((acc, l) => acc + Number(l.amount), 0);

      const gross = sumSection("EARNING");
      const employeeContributions = sumSection("EMPLOYEE_CONTRIBUTION");
      const its = sumSection("TAX");
      const deductions = sumSection("DEDUCTION");
      const employerContributions = sumSection("EMPLOYER_CONTRIBUTION");
      const employerTaxes = sumSection("EMPLOYER_TAX");
      const netPay = gross - employeeContributions - its - deductions;
      const employerCost = gross + employerContributions + employerTaxes;

      const prevWarnings = (payslip.warnings as Array<{ code: string; message: string }>) ?? [];
      const warnings = [
        ...prevWarnings.filter((w) => w.code !== "MANUAL_EDIT"),
        {
          code: "MANUAL_EDIT",
          message:
            "Bulletin modifié manuellement par le gestionnaire. Les montants peuvent différer du calcul moteur.",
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
          summary: `Modification manuelle de ${updates.length} ligne(s) du bulletin ${payslip.number}.`,
          before: { netPay: payslip.netPay, lines: updates.map((u) => ({ id: u.id, amount: u.before })) },
          after: { netPay, lines: updates.map((u) => ({ id: u.id, amount: u.amount })) },
        },
        tx,
      );
    });

    return { message: "Bulletin mis à jour." };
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
    }
  }
  return result;
}
