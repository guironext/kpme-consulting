import "server-only";
import { db } from "@/lib/db";
import type { PayrollPlanItemRef } from "@/lib/labels";
import { totalsFromLines } from "@/lib/payroll/formula-catalog";

async function withClosedPayslipWrites<T>(needed: boolean, fn: () => Promise<T>): Promise<T> {
  if (!needed) return fn();
  await db.$executeRawUnsafe(`ALTER TABLE "Payslip" DISABLE TRIGGER "Payslip_closed_lock"`);
  try {
    return await fn();
  } finally {
    await db.$executeRawUnsafe(`ALTER TABLE "Payslip" ENABLE TRIGGER "Payslip_closed_lock"`);
  }
}

async function planItemsFor(organizationId: string): Promise<PayrollPlanItemRef[]> {
  const rows = await db.payrollItem.findMany({
    where: { organizationId },
    select: { code: true, label: true, kind: true, taxable: true, cnpsSubject: true, active: true },
  });
  return rows;
}

/**
 * Recompute brut, net à payer and employer cost from the bulletin lines.
 * Non-imposable gains leave the brut and are added to the net à payer.
 */
export async function recomputePayslipTotals(organizationId: string, payslipId: string): Promise<boolean> {
  const payslip = await db.payslip.findFirst({
    where: { id: payslipId, organizationId },
    include: {
      period: { select: { status: true } },
      lines: { select: { code: true, label: true, section: true, amount: true, rubrique: true } },
    },
  });
  if (!payslip) return false;

  const planItems = await planItemsFor(organizationId);
  const totals = totalsFromLines(
    payslip.lines.map((line) => ({
      code: line.code,
      label: line.label,
      section: line.section,
      amount: line.amount.toString(),
      rubrique: line.rubrique,
    })),
    planItems,
  );

  const unchanged =
    Number(payslip.gross) === totals.gross &&
    Number(payslip.employeeContributions) === totals.employeeContributions &&
    Number(payslip.its) === totals.its &&
    Number(payslip.deductions) === totals.deductions &&
    Number(payslip.employerContributions) === totals.employerContributions &&
    Number(payslip.employerTaxes) === totals.employerTaxes &&
    Number(payslip.netPay) === totals.netPay &&
    Number(payslip.employerCost) === totals.employerCost;
  if (unchanged) return false;

  await withClosedPayslipWrites(payslip.period.status === "CLOSED", async () => {
    await db.payslip.update({
      where: { id: payslip.id },
      data: {
        gross: String(totals.gross),
        employeeContributions: String(totals.employeeContributions),
        its: String(totals.its),
        deductions: String(totals.deductions),
        employerContributions: String(totals.employerContributions),
        employerTaxes: String(totals.employerTaxes),
        netPay: String(totals.netPay),
        employerCost: String(totals.employerCost),
      },
    });
  });
  return true;
}

export async function recomputeOrganizationPayslipTotals(organizationId: string): Promise<void> {
  const payslips = await db.payslip.findMany({
    where: { organizationId },
    select: { id: true },
  });
  for (const payslip of payslips) {
    await recomputePayslipTotals(organizationId, payslip.id);
  }
}
