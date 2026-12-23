import "server-only";
import { randomUUID } from "node:crypto";
import {
  buildRules,
  calculate,
  type PayrollContext,
  type PayrollElement,
  type PayrollItemDef,
  type PayrollRules,
} from "@nova/payroll-engine";
import type { Prisma } from "@/generated/prisma/client";
import type { AppSession } from "@/lib/auth/session";
import { audit } from "@/lib/audit";
import { UserError } from "@/lib/errors";
import { db, INTERACTIVE_TX } from "@/lib/db";
import { periodLabel, toIsoDate } from "@/lib/format";
import {
  exceptionalLineVisibleOnPayslip,
  isBaseSalaryPayslipLine,
  isCongesRemovedCode,
  isCongesRemovedPayslipLine,
  isGratificationRemovedCode,
  isGratificationRemovedPayslipLine,
  isTransportAllowancePayslipLine,
} from "@/lib/labels";
import { checkPayslip, type ControlAlert } from "./controls";
import {
  applyFormulasToLines,
  loadDefaultFormulas,
  totalsFromLines,
} from "./formula-catalog";
import { ensurePayslipNonImposableLines, ensurePeriodNonImposableLines } from "./non-imposable-lines";

type SessionLike = Pick<AppSession, "organizationId" | "userId" | "displayName">;

/** Active rubriques, plus any inactive rubrique still referenced by a recurring element or a monthly variable. */
async function payrollItemsForCalculation(
  organizationId: string,
  activeRows: Awaited<ReturnType<typeof db.payrollItem.findMany>>,
  referencedIds: string[],
) {
  const known = new Set(activeRows.map((item) => item.id));
  const missing = [...new Set(referencedIds)].filter((id) => !known.has(id));
  if (missing.length === 0) return activeRows;
  const extra = await db.payrollItem.findMany({
    where: { organizationId, id: { in: missing } },
  });
  return [...activeRows, ...extra];
}

export function periodBounds(year: number, month: number) {
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const mm = String(month).padStart(2, "0");
  return {
    start: `${year}-${mm}-01`,
    end: `${year}-${mm}-${String(last).padStart(2, "0")}`,
  };
}

/** Loads the organization's versioned legal parameters, resolved at `asOf`. */
export async function loadRules(organizationId: string, asOf: string): Promise<PayrollRules> {
  const { ensureNationalContributionRule } = await import("@/lib/payroll/national-contribution");
  await ensureNationalContributionRule(organizationId);
  const { ensureCmuRules } = await import("@/lib/payroll/cmu");
  await ensureCmuRules(organizationId);
  const [rules, brackets, reductions] = await Promise.all([
    db.legalRule.findMany({ where: { organizationId } }),
    db.incomeTaxBracket.findMany({ where: { organizationId } }),
    db.familyTaxReduction.findMany({ where: { organizationId } }),
  ]);
  return buildRules(
    {
      rules: rules.map((r) => ({
        code: r.code,
        value: r.value.toString(),
        effectiveFrom: toIsoDate(r.effectiveFrom),
      })),
      brackets: brackets.map((b) => ({
        effectiveFrom: toIsoDate(b.effectiveFrom),
        lowerBound: b.lowerBound.toString(),
        upperBound: b.upperBound?.toString() ?? null,
        rate: b.rate.toString(),
      })),
      familyReductions: reductions.map((r) => ({
        effectiveFrom: toIsoDate(r.effectiveFrom),
        parts: r.parts.toString(),
        amount: r.amount.toString(),
      })),
    },
    asOf,
  );
}

export interface CalculationSummary {
  calculated: number;
  failed: number;
  alerts: number;
  errors: number;
  durationMs: number;
}

/**
 * Computes every payslip of a period. All rows are written in one transaction,
 * so a failure never leaves a half-calculated period.
 */
export async function calculatePeriod(
  session: SessionLike,
  periodId: string,
): Promise<CalculationSummary> {
  const startedAt = Date.now();
  const orgId = session.organizationId;
  const { ensureAsciiPayrollItemCodes } = await import("@/lib/payroll/ascii-item-codes");
  await ensureAsciiPayrollItemCodes(orgId);
  const { removeHourlyBaseSalaryItem } = await import("@/lib/payroll/hourly-base");
  await removeHourlyBaseSalaryItem(orgId);

  const period = await db.payrollPeriod.findFirst({ where: { id: periodId, organizationId: orgId } });
  if (!period) throw new UserError("Période introuvable.");
  if (period.status === "CLOSED") throw new UserError("La période est clôturée : recalcul impossible.");

  const { start, end } = periodBounds(period.year, period.month);
  const startDate = new Date(`${start}T00:00:00.000Z`);
  const endDate = new Date(`${end}T00:00:00.000Z`);

  const { alignItsAbatementAcrossOrganizations } = await import("@/lib/payroll/its-abatement");
  const { applySharedCmuAmountsToOrganization } = await import("@/lib/payroll/cmu");
  await applySharedCmuAmountsToOrganization(orgId);
  await alignItsAbatementAcrossOrganizations();

  const excluded = await db.payrollPeriodExclusion.findMany({
    where: { organizationId: orgId, periodId },
    select: { employeeId: true },
  });
  const excludedIds = new Set(excluded.map((row) => row.employeeId));

  const [rules, organization, activeItemRows, contracts, activeEmployees, recurring, variables, previous] =
    await Promise.all([
      loadRules(orgId, end),
      db.organization.findUniqueOrThrow({ where: { id: orgId } }),
      db.payrollItem.findMany({ where: { organizationId: orgId, active: true } }),
      db.contract.findMany({
        where: {
          organizationId: orgId,
          startDate: { lte: endDate },
          OR: [{ endDate: null }, { endDate: { gte: startDate } }],
          employee: {
            hireDate: { lte: endDate },
            OR: [{ exitDate: null }, { exitDate: { gte: startDate } }],
          },
        },
        include: {
          employee: { include: { dependents: true, department: true, position: true, establishment: true } },
          amendments: { where: { effectiveDate: { lte: endDate } }, orderBy: { effectiveDate: "desc" } },
          position: true,
          category: true,
        },
      }),
      db.employee.findMany({
        where: {
          organizationId: orgId,
          status: "ACTIVE",
          hireDate: { lte: endDate },
          OR: [{ exitDate: null }, { exitDate: { gte: startDate } }],
        },
        select: { id: true, firstName: true, lastName: true, matricule: true },
      }),
      db.recurringElement.findMany({
        where: {
          organizationId: orgId,
          startDate: { lte: endDate },
          OR: [{ endDate: null }, { endDate: { gte: startDate } }],
        },
      }),
      db.payrollVariable.findMany({ where: { organizationId: orgId, periodId } }),
      db.payslip.findMany({
        where: {
          organizationId: orgId,
          sequence: 0,
          period: {
            year: period.month === 1 ? period.year - 1 : period.year,
            month: period.month === 1 ? 12 : period.month - 1,
          },
        },
        select: { employeeId: true, netPay: true },
      }),
    ]);

  const itemRows = await payrollItemsForCalculation(orgId, activeItemRows, [
    ...recurring.map((row) => row.itemId),
    ...variables.map((row) => row.itemId),
  ]);

  const items: PayrollItemDef[] = itemRows.map((i) => ({
    code: i.code,
    label: i.label,
    kind: i.kind,
    calc: i.calc,
    taxable: i.taxable,
    cnpsSubject: i.cnpsSubject,
    exemptCeiling: i.exemptCeiling?.toString() ?? null,
    inKind: i.inKind,
    defaultRate: i.defaultRate?.toString() ?? null,
    overtimeCoefficient: i.overtimeCoefficient?.toString() ?? null,
    sortOrder: i.sortOrder,
  }));
  const itemById = new Map(itemRows.map((i) => [i.id, i]));
  const previousNet = new Map(previous.map((p) => [p.employeeId, Number(p.netPay)]));
  const formulasByCode = await loadDefaultFormulas(orgId);

  // One contract per employee: the most recent one that overlaps the period.
  const contractByEmployee = new Map<string, (typeof contracts)[number]>();
  for (const contract of contracts) {
    if (excludedIds.has(contract.employeeId)) continue;
    const current = contractByEmployee.get(contract.employeeId);
    if (!current || contract.startDate > current.startDate) {
      contractByEmployee.set(contract.employeeId, contract);
    }
  }

  const alerts: ControlAlert[] = [];
  const payslipRows: Prisma.PayslipCreateManyInput[] = [];
  const lineRows: Prisma.PayslipLineCreateManyInput[] = [];
  let failed = 0;

  for (const employee of activeEmployees) {
    if (excludedIds.has(employee.id)) continue;
    if (!contractByEmployee.has(employee.id)) {
      alerts.push({
        code: "NO_CONTRACT",
        severity: "ERROR",
        employeeId: employee.id,
        message: `${employee.lastName} ${employee.firstName} (${employee.matricule}) : aucun contrat actif sur la période.`,
      });
    }
  }

  for (const contract of contractByEmployee.values()) {
    const employee = contract.employee;
    const label = `${employee.lastName} ${employee.firstName} (${employee.matricule})`;

    // Effective salary: latest amendment in force at the end of the period.
    const amendment = contract.amendments[0];
    const baseSalary = (amendment?.baseSalary ?? contract.baseSalary).toString();

    // Recurring elements first, then the month's variables override by item.
    const byItem = new Map<string, PayrollElement>();
    for (const r of recurring.filter((x) => x.employeeId === employee.id)) {
      const item = itemById.get(r.itemId);
      if (!item) continue;
      byItem.set(item.code, {
        itemCode: item.code,
        amount: r.amount?.toString() ?? null,
        quantity: r.quantity?.toString() ?? null,
        rate: r.rate?.toString() ?? null,
      });
    }
    for (const v of variables.filter((x) => x.employeeId === employee.id)) {
      const item = itemById.get(v.itemId);
      if (!item) continue;
      byItem.set(item.code, {
        itemCode: item.code,
        amount: v.amount?.toString() ?? null,
        quantity: v.quantity?.toString() ?? null,
        rate: v.rate?.toString() ?? null,
      });
    }
    const elements = [...byItem.values()].filter((element) => {
      const item = items.find((row) => row.code === element.itemCode);
      return !item || exceptionalLineVisibleOnPayslip(item, "NORMAL");
    });

    const contractEnd = [contract.endDate, employee.exitDate]
      .filter((d): d is Date => Boolean(d))
      .sort((a, b) => a.getTime() - b.getTime())[0];

    const accidentRate = contract.workAccidentRate ?? organization.workAccidentRate;
    const context: PayrollContext = {
      period: { year: period.year, month: period.month },
      employee: {
        taxParts: employee.taxParts.toString(),
        seniorityDate: toIsoDate(employee.seniorityDate ?? employee.hireDate),
        cmuBeneficiaries: employee.dependents.filter((d) => d.cmuCovered).length,
      },
      contract: {
        baseSalary,
        startDate: toIsoDate(contract.startDate),
        endDate: contractEnd ? toIsoDate(contractEnd) : null,
        monthlyHours: contract.monthlyHours?.toString() ?? null,
        workAccidentRate: accidentRate?.toString() ?? null,
      },
      items,
      elements,
    };

    try {
      const result = calculate(context, rules);
      const id = randomUUID();
      const usedCodes = new Set(elements.map((e) => e.itemCode));
      const enrichedLines = applyFormulasToLines(
        result.lines.map((line) => ({
          code: line.code,
          label: line.label,
          section: line.section,
          base: line.base?.toString() ?? null,
          rate: line.rate?.toString() ?? null,
          amount: line.amount.toString(),
          formula: null as string | null,
          note: line.note ?? null,
          sortOrder: line.sortOrder,
        })),
        formulasByCode,
      );
      const lineTotals = totalsFromLines(enrichedLines, itemRows);

      payslipRows.push({
        id,
        organizationId: orgId,
        periodId,
        employeeId: employee.id,
        contractId: contract.id,
        type: "NORMAL",
        sequence: 0,
        number: `${period.year}${String(period.month).padStart(2, "0")}-${employee.matricule}`,
        employeeSnapshot: {
          matricule: employee.matricule,
          firstName: employee.firstName,
          lastName: employee.lastName,
          cnpsNumber: employee.cnpsNumber,
          hireDate: toIsoDate(employee.hireDate),
          position: contract.position?.title ?? employee.position?.title ?? null,
          category: contract.category
            ? `${contract.category.code}${contract.category.step}`
            : null,
          department: employee.department?.name ?? null,
          establishment: employee.establishment?.name ?? null,
          contractType: contract.type,
          taxParts: employee.taxParts.toString(),
          bankName: employee.bankName,
          ibanLast4: employee.ibanLast4,
          email: employee.email,
          phone: employee.phone,
          address: employee.address,
        },
        calcInput: JSON.parse(
          JSON.stringify({ ...context, items: items.filter((i) => usedCodes.has(i.code)) }),
        ),
        rulesAsOf: new Date(`${end}T00:00:00.000Z`),
        gross: String(lineTotals.gross),
        cnpsBase: result.totals.cnpsBase.toString(),
        taxableGross: result.totals.taxableGross.toString(),
        itsBase: result.totals.itsBase.toString(),
        employeeContributions: String(lineTotals.employeeContributions),
        its: String(lineTotals.its),
        deductions: String(lineTotals.deductions),
        netTaxable: result.totals.netTaxable.toString(),
        netPay: String(lineTotals.netPay),
        employerContributions: String(lineTotals.employerContributions),
        employerTaxes: String(lineTotals.employerTaxes),
        employerCost: String(lineTotals.employerCost),
        warnings: result.warnings.map((w) => ({ code: w.code, message: w.message })),
      });
      for (const line of enrichedLines) {
        lineRows.push({
          organizationId: orgId,
          payslipId: id,
          code: line.code,
          label: line.label,
          section: line.section as Prisma.PayslipLineCreateManyInput["section"],
          base: line.base,
          rate: line.rate,
          amount: line.amount,
          formula: line.formula,
          note: line.note ?? null,
          sortOrder: line.sortOrder,
        });
      }

      alerts.push(
        ...checkPayslip({
          employeeId: employee.id,
          label,
          netPay: result.totals.netPay.toNumber(),
          gross: result.totals.gross.toNumber(),
          previousNetPay: previousNet.get(employee.id) ?? null,
        }),
      );
    } catch (error) {
      failed += 1;
      alerts.push({
        code: "CALC_ERROR",
        severity: "ERROR",
        employeeId: employee.id,
        message: `${label} : ${error instanceof Error ? error.message : "erreur de calcul"}`,
      });
    }
  }

  await db.$transaction(
    async (tx) => {
      // Keep CONGES / GRATIFICATION / EMPLOYER bulletins; only refresh normal payroll slips.
      await tx.payslip.deleteMany({
        where: { periodId, organizationId: orgId, sequence: 0, type: "NORMAL" },
      });
      await tx.payrollAlert.deleteMany({ where: { periodId, organizationId: orgId } });
      if (payslipRows.length) await tx.payslip.createMany({ data: payslipRows });
      if (lineRows.length) await tx.payslipLine.createMany({ data: lineRows });
      if (alerts.length) {
        await tx.payrollAlert.createMany({
          data: alerts.map((a) => ({
            organizationId: orgId,
            periodId,
            employeeId: a.employeeId,
            code: a.code,
            severity: a.severity,
            message: a.message,
          })),
        });
      }
      await tx.payrollPeriod.update({
        where: { id: periodId },
        data: { status: "CALCULATED", calculatedAt: new Date(), validatedAt: null, validatedBy: null },
      });
      await audit(
        session,
        {
          action: "period.calculate",
          entity: "PayrollPeriod",
          entityId: periodId,
          summary: `Calcul de la paie ${periodLabel(period.year, period.month)} : ${payslipRows.length} bulletin(s), ${failed} erreur(s).`,
        },
        tx,
      );
    },
    { timeout: 120_000, maxWait: 10_000 },
  );

  await ensurePeriodNonImposableLines(orgId, periodId);
  const periodSlips = await db.payslip.findMany({ where: { organizationId: orgId, periodId }, select: { id: true } });
  const { removePayslipHourlyBaseSalaryLine } = await import("@/lib/payroll/hourly-base");
  for (const slip of periodSlips) await removePayslipHourlyBaseSalaryLine(orgId, slip.id);
  const { ensurePayslipRecurringLines } = await import("@/lib/payroll/recurring-lines");
  for (const slip of periodSlips) await ensurePayslipRecurringLines(orgId, slip.id);
  const { ensurePayslipExceptionalLines } = await import("@/lib/payroll/exceptional-lines");
  for (const slip of periodSlips) await ensurePayslipExceptionalLines(orgId, slip.id);
  const { ensurePeriodNationalContribution } = await import("@/lib/payroll/national-contribution");
  await ensurePeriodNationalContribution(orgId, periodId);
  const { ensurePayslipItsAbatement } = await import("@/lib/payroll/its-abatement");
  await alignItsAbatementAcrossOrganizations();
  const calculatedSlips = await db.payslip.findMany({ where: { organizationId: orgId, periodId }, select: { id: true } });
  for (const slip of calculatedSlips) await ensurePayslipItsAbatement(orgId, slip.id);
  const { ensurePayslipCmu } = await import("@/lib/payroll/cmu");
  for (const slip of calculatedSlips) await ensurePayslipCmu(orgId, slip.id);
  const { recomputePayslipTotals } = await import("@/lib/payroll/payslip-totals");
  const periodPayslips = await db.payslip.findMany({ where: { organizationId: orgId, periodId }, select: { id: true } });
  for (const payslip of periodPayslips) await recomputePayslipTotals(orgId, payslip.id);

  return {
    calculated: payslipRows.length,
    failed,
    alerts: alerts.length,
    errors: alerts.filter((a) => a.severity === "ERROR").length,
    durationMs: Date.now() - startedAt,
  };
}

export type IssuablePayslipType = "NORMAL" | "CONGES" | "GRATIFICATION" | "EMPLOYER";

const PAYSLIP_NUMBER_SUFFIX: Record<IssuablePayslipType, string> = {
  NORMAL: "",
  CONGES: "-C",
  GRATIFICATION: "-G",
  EMPLOYER: "-E",
};

/**
 * Creates or replaces the sequence-0 bulletin of a given type for one employee
 * on a period, without wiping the other employees' (or other types') payslips.
 */
export async function calculateEmployeePayslip(
  session: SessionLike,
  periodId: string,
  employeeId: string,
  payslipType: IssuablePayslipType = "NORMAL",
): Promise<{ payslipId: string }> {
  const orgId = session.organizationId;
  const { ensureAsciiPayrollItemCodes } = await import("@/lib/payroll/ascii-item-codes");
  await ensureAsciiPayrollItemCodes(orgId);
  const { removeHourlyBaseSalaryItem } = await import("@/lib/payroll/hourly-base");
  await removeHourlyBaseSalaryItem(orgId);
  const period = await db.payrollPeriod.findFirst({ where: { id: periodId, organizationId: orgId } });
  if (!period) throw new UserError("Période introuvable.");
  if (period.status === "CLOSED") {
    throw new UserError("La période est clôturée : création de bulletin impossible.");
  }
  if (period.status === "VALIDATED" && payslipType === "NORMAL") {
    throw new UserError(
      "La période est validée : dévalidez-la pour recalculer le bulletin normal, ou créez un bulletin de congés, de gratification ou Employer.",
    );
  }

  const { start, end } = periodBounds(period.year, period.month);
  const startDate = new Date(`${start}T00:00:00.000Z`);
  const endDate = new Date(`${end}T00:00:00.000Z`);

  const owned = await db.employee.findFirst({
    where: { id: employeeId, organizationId: orgId },
    select: { id: true },
  });
  if (!owned) {
    throw new UserError("Ce salarié n'appartient pas à la société active.");
  }
  await db.payrollPeriodExclusion.deleteMany({
    where: { organizationId: orgId, periodId, employeeId },
  });

  const { alignItsAbatementAcrossOrganizations } = await import("@/lib/payroll/its-abatement");
  const { applySharedCmuAmountsToOrganization } = await import("@/lib/payroll/cmu");
  await applySharedCmuAmountsToOrganization(orgId);
  await alignItsAbatementAcrossOrganizations();

  const [rules, organization, activeItemRows, contract, recurring, variables, previous] = await Promise.all([
    loadRules(orgId, end),
    db.organization.findUniqueOrThrow({ where: { id: orgId } }),
    db.payrollItem.findMany({ where: { organizationId: orgId, active: true } }),
    db.contract.findFirst({
      where: {
        organizationId: orgId,
        employeeId,
        startDate: { lte: endDate },
        OR: [{ endDate: null }, { endDate: { gte: startDate } }],
        employee: {
          organizationId: orgId,
          hireDate: { lte: endDate },
          OR: [{ exitDate: null }, { exitDate: { gte: startDate } }],
        },
      },
      include: {
        employee: { include: { dependents: true, department: true, position: true, establishment: true } },
        amendments: { where: { effectiveDate: { lte: endDate } }, orderBy: { effectiveDate: "desc" } },
        position: true,
        category: true,
      },
      orderBy: { startDate: "desc" },
    }),
    db.recurringElement.findMany({
      where: {
        organizationId: orgId,
        employeeId,
        startDate: { lte: endDate },
        OR: [{ endDate: null }, { endDate: { gte: startDate } }],
      },
    }),
    db.payrollVariable.findMany({ where: { organizationId: orgId, periodId, employeeId } }),
    db.payslip.findFirst({
      where: {
        organizationId: orgId,
        employeeId,
        sequence: 0,
        period: {
          year: period.month === 1 ? period.year - 1 : period.year,
          month: period.month === 1 ? 12 : period.month - 1,
        },
      },
      select: { netPay: true },
    }),
  ]);

  if (!contract) {
    throw new UserError("Aucun contrat actif pour ce salarié sur la période.");
  }

  const itemRows = await payrollItemsForCalculation(orgId, activeItemRows, [
    ...recurring.map((row) => row.itemId),
    ...variables.map((row) => row.itemId),
  ]);

  const items: PayrollItemDef[] = itemRows.map((i) => ({
    code: i.code,
    label: i.label,
    kind: i.kind,
    calc: i.calc,
    taxable: i.taxable,
    cnpsSubject: i.cnpsSubject,
    exemptCeiling: i.exemptCeiling?.toString() ?? null,
    inKind: i.inKind,
    defaultRate: i.defaultRate?.toString() ?? null,
    overtimeCoefficient: i.overtimeCoefficient?.toString() ?? null,
    sortOrder: i.sortOrder,
  }));
  const itemById = new Map(itemRows.map((i) => [i.id, i]));
  const employee = contract.employee;
  const label = `${employee.lastName} ${employee.firstName} (${employee.matricule})`;
  const amendment = contract.amendments[0];
  const baseSalary = (amendment?.baseSalary ?? contract.baseSalary).toString();

  const byItem = new Map<string, PayrollElement>();
  for (const r of recurring) {
    const item = itemById.get(r.itemId);
    if (!item) continue;
    byItem.set(item.code, {
      itemCode: item.code,
      amount: r.amount?.toString() ?? null,
      quantity: r.quantity?.toString() ?? null,
      rate: r.rate?.toString() ?? null,
    });
  }
  for (const v of variables) {
    const item = itemById.get(v.itemId);
    if (!item) continue;
    byItem.set(item.code, {
      itemCode: item.code,
      amount: v.amount?.toString() ?? null,
      quantity: v.quantity?.toString() ?? null,
      rate: v.rate?.toString() ?? null,
    });
  }
  const elements = [...byItem.values()].filter((element) => {
    const item = items.find((row) => row.code === element.itemCode);
    if (payslipType === "GRATIFICATION" && item && isTransportAllowancePayslipLine(item)) return false;
    if (payslipType === "GRATIFICATION" && isGratificationRemovedCode(element.itemCode)) return false;
    if (payslipType === "CONGES" && isCongesRemovedCode(element.itemCode)) return false;
    return !item || exceptionalLineVisibleOnPayslip(item, payslipType);
  });

  const contractEnd = [contract.endDate, employee.exitDate]
    .filter((d): d is Date => Boolean(d))
    .sort((a, b) => a.getTime() - b.getTime())[0];
  const accidentRate = contract.workAccidentRate ?? organization.workAccidentRate;
  const context: PayrollContext = {
    period: { year: period.year, month: period.month },
    employee: {
      taxParts: employee.taxParts.toString(),
      seniorityDate: toIsoDate(employee.seniorityDate ?? employee.hireDate),
      cmuBeneficiaries: employee.dependents.filter((d) => d.cmuCovered).length,
    },
    contract: {
      baseSalary,
      startDate: toIsoDate(contract.startDate),
      endDate: contractEnd ? toIsoDate(contractEnd) : null,
      monthlyHours: contract.monthlyHours?.toString() ?? null,
      workAccidentRate: accidentRate?.toString() ?? null,
    },
    items,
    elements,
  };

  let result;
  try {
    result = calculate(context, rules);
  } catch (error) {
    throw new UserError(
      `${label} : ${error instanceof Error ? error.message : "erreur de calcul"}`,
    );
  }

  const payslipId = randomUUID();
  const usedCodes = new Set(elements.map((e) => e.itemCode));
  const formulasByCode = await loadDefaultFormulas(orgId);
  const calculatedLines = applyFormulasToLines(
    result.lines.map((line) => ({
      code: line.code,
      label: line.label,
      section: line.section,
      base: line.base?.toString() ?? null,
      rate: line.rate?.toString() ?? null,
      amount: line.amount.toString(),
      formula: null as string | null,
      note: line.note ?? null,
      sortOrder: line.sortOrder,
    })),
    formulasByCode,
  );
  const salaryItem =
    itemRows.find((item) => item.code === "1000") ??
    itemRows.find((item) => isBaseSalaryPayslipLine(item)) ?? {
      code: "1000",
      label: "Salaire catégoriel",
    };
  const { employerBulletinLines } = await import("@/lib/payroll/employer-bulletin");
  const enrichedLines =
    payslipType === "EMPLOYER"
      ? employerBulletinLines(
          calculatedLines,
          context.contract.monthlyHours == null ? null : String(context.contract.monthlyHours),
          { code: salaryItem.code, label: salaryItem.label },
        )
      : payslipType === "GRATIFICATION"
        ? calculatedLines.filter((line) => !isGratificationRemovedPayslipLine(line))
        : payslipType === "CONGES"
          ? calculatedLines.filter((line) => !isCongesRemovedPayslipLine(line))
          : calculatedLines;
  const lineTotals = totalsFromLines(enrichedLines, itemRows, payslipType);

  const alerts = checkPayslip({
    employeeId: employee.id,
    label,
    netPay: lineTotals.netPay,
    gross: lineTotals.gross,
    previousNetPay: previous ? Number(previous.netPay) : null,
  });

  const typeLabel =
    payslipType === "CONGES"
      ? "congés"
      : payslipType === "GRATIFICATION"
        ? "gratification"
        : payslipType === "EMPLOYER"
          ? "Employer"
          : "normal";
  const number = `${period.year}${String(period.month).padStart(2, "0")}-${employee.matricule}${PAYSLIP_NUMBER_SUFFIX[payslipType]}`;

  await db.$transaction(async (tx) => {
    await tx.payslip.deleteMany({
      where: { periodId, organizationId: orgId, employeeId, type: payslipType, sequence: 0 },
    });
    if (payslipType === "NORMAL") {
      await tx.payrollAlert.deleteMany({
        where: { periodId, organizationId: orgId, employeeId },
      });
    }
    await tx.payslip.create({
      data: {
        id: payslipId,
        organizationId: orgId,
        periodId,
        employeeId: employee.id,
        contractId: contract.id,
        type: payslipType,
        sequence: 0,
        number,
        employeeSnapshot: {
          matricule: employee.matricule,
          firstName: employee.firstName,
          lastName: employee.lastName,
          cnpsNumber: employee.cnpsNumber,
          hireDate: toIsoDate(employee.hireDate),
          position: contract.position?.title ?? employee.position?.title ?? null,
          category: contract.category ? `${contract.category.code}${contract.category.step}` : null,
          department: employee.department?.name ?? null,
          establishment: employee.establishment?.name ?? null,
          contractType: contract.type,
          taxParts: employee.taxParts.toString(),
          bankName: employee.bankName,
          ibanLast4: employee.ibanLast4,
          email: employee.email,
          phone: employee.phone,
          address: employee.address,
          payslipType,
        },
        calcInput: JSON.parse(
          JSON.stringify({ ...context, items: items.filter((i) => usedCodes.has(i.code)) }),
        ),
        rulesAsOf: new Date(`${end}T00:00:00.000Z`),
        gross: String(lineTotals.gross),
        cnpsBase: result.totals.cnpsBase.toString(),
        taxableGross: result.totals.taxableGross.toString(),
        itsBase: result.totals.itsBase.toString(),
        employeeContributions: String(lineTotals.employeeContributions),
        its: String(lineTotals.its),
        deductions: String(lineTotals.deductions),
        netTaxable: result.totals.netTaxable.toString(),
        netPay: String(lineTotals.netPay),
        employerContributions: String(lineTotals.employerContributions),
        employerTaxes: String(lineTotals.employerTaxes),
        employerCost: String(lineTotals.employerCost),
        warnings: [
          ...result.warnings.map((w) => ({ code: w.code, message: w.message })),
          ...(payslipType !== "NORMAL"
            ? [
                {
                  code: "SPECIAL_BULLETIN",
                  message: `Bulletin de ${typeLabel} : ajustez les montants si nécessaire (édition manuelle).`,
                },
              ]
            : []),
        ],
      },
    });
    if (enrichedLines.length) {
      await tx.payslipLine.createMany({
        data: enrichedLines.map((line) => ({
          organizationId: orgId,
          payslipId,
          code: line.code,
          label: line.label,
          section: line.section as
            | "EARNING"
            | "EMPLOYEE_CONTRIBUTION"
            | "TAX"
            | "DEDUCTION"
            | "EMPLOYER_CONTRIBUTION"
            | "EMPLOYER_TAX",
          base: line.base,
          rate: line.rate,
          amount: line.amount,
          formula: line.formula,
          note: line.note ?? null,
          sortOrder: line.sortOrder,
        })),
      });
    }
    if (payslipType === "NORMAL" && alerts.length) {
      await tx.payrollAlert.createMany({
        data: alerts.map((a) => ({
          organizationId: orgId,
          periodId,
          employeeId: a.employeeId,
          code: a.code,
          severity: a.severity,
          message: a.message,
        })),
      });
    }
    if (period.status === "OPEN") {
      await tx.payrollPeriod.update({
        where: { id: periodId },
        data: {
          status: "CALCULATED",
          calculatedAt: new Date(),
        },
      });
    } else if (payslipType === "NORMAL" && period.status === "CALCULATED") {
      await tx.payrollPeriod.update({
        where: { id: periodId },
        data: { calculatedAt: new Date() },
      });
    }
    await audit(
      session,
      {
        action: "payslip.calculate",
        entity: "Payslip",
        entityId: payslipId,
        summary: `Bulletin ${typeLabel} ${periodLabel(period.year, period.month)} pour ${label}.`,
      },
      tx,
    );
  }, INTERACTIVE_TX);

  await ensurePayslipNonImposableLines(orgId, payslipId);
  const { removePayslipHourlyBaseSalaryLine } = await import("@/lib/payroll/hourly-base");
  await removePayslipHourlyBaseSalaryLine(orgId, payslipId);
  const { ensurePayslipRecurringLines } = await import("@/lib/payroll/recurring-lines");
  await ensurePayslipRecurringLines(orgId, payslipId);
  const { ensurePayslipExceptionalLines } = await import("@/lib/payroll/exceptional-lines");
  await ensurePayslipExceptionalLines(orgId, payslipId);
  const { ensurePayslipNationalContribution } = await import("@/lib/payroll/national-contribution");
  await ensurePayslipNationalContribution(orgId, payslipId);
  const { ensurePayslipItsAbatement } = await import("@/lib/payroll/its-abatement");
  await ensurePayslipItsAbatement(orgId, payslipId);
  const { ensurePayslipCmu } = await import("@/lib/payroll/cmu");
  await ensurePayslipCmu(orgId, payslipId);
  const { recomputePayslipTotals } = await import("@/lib/payroll/payslip-totals");
  await recomputePayslipTotals(orgId, payslipId);

  return { payslipId };
}
