import "server-only";
import { db } from "@/lib/db";
import { ensureAsciiPayrollItemCodes } from "@/lib/payroll/ascii-item-codes";
import { ensureNationalContributionRule, ensurePayslipNationalContribution } from "@/lib/payroll/national-contribution";
import { ensureExceptionalPayrollItems } from "@/lib/payroll/exceptional-items";
import { ensurePayslipExceptionalLines } from "@/lib/payroll/exceptional-lines";
import { ensurePayslipNonImposableLines } from "@/lib/payroll/non-imposable-lines";
import { recomputeOrganizationPayslipTotals } from "@/lib/payroll/payslip-totals";
import {
  alignItsAbatementAcrossOrganizations,
  applySharedItsAbatementToOrganization,
  ensurePayslipItsAbatement,
} from "@/lib/payroll/its-abatement";
import { applySharedCmuAmountsToOrganization, ensureCmuRules, ensurePayslipCmu } from "@/lib/payroll/cmu";
import { ensureHourlyBaseSalaryItem, ensurePayslipHourlyBaseLine } from "@/lib/payroll/hourly-base";
import { ensurePayslipRecurringLines } from "@/lib/payroll/recurring-lines";

const rolledOut = new Set<string>();
const totalsAligned = new Set<string>();
let allOrganizationsRollout: Promise<void> | null = null;
let rolloutRetryAt = 0;

async function ensurePaidLeaveType(organizationId: string): Promise<void> {
  const existing = await db.leaveType.findFirst({
    where: { organizationId, code: "CP" },
    select: { id: true, accrualPerMonth: true },
  });
  if (!existing) {
    await db.leaveType.create({
      data: {
        organizationId,
        code: "CP",
        label: "Congé payé",
        paid: true,
        accrualPerMonth: "2.2",
      },
    });
    return;
  }
  if (Number(existing.accrualPerMonth) <= 0) {
    await db.leaveType.update({
      where: { id: existing.id },
      data: { accrualPerMonth: "2.2" },
    });
  }
}

/**
 * Apply the shared payroll updates to one company: ASCII plan, statutory
 * rubriques, CN rate, paid-leave accrual, and every existing bulletin,
 * including non-imposable lines, which print only when the amount is greater than 0,
 * and the employee's recurring elements on every normal bulletin.
 */
export async function ensurePayrollRollout(organizationId: string): Promise<void> {
  if (!rolledOut.has(organizationId)) {
    await ensureAsciiPayrollItemCodes(organizationId);
    await ensureHourlyBaseSalaryItem(organizationId);
    await ensureExceptionalPayrollItems(organizationId);
    await ensureNationalContributionRule(organizationId);
    await ensureCmuRules(organizationId);
    await applySharedCmuAmountsToOrganization(organizationId);
    await applySharedItsAbatementToOrganization(organizationId);
    await ensurePaidLeaveType(organizationId);

    const payslips = await db.payslip.findMany({
      where: { organizationId },
      select: { id: true, type: true },
    });
    for (const payslip of payslips) {
      await ensurePayslipHourlyBaseLine(organizationId, payslip.id);
      if (payslip.type === "NORMAL") await ensurePayslipRecurringLines(organizationId, payslip.id);
      await ensurePayslipNonImposableLines(organizationId, payslip.id);
      await ensurePayslipExceptionalLines(organizationId, payslip.id);
      await ensurePayslipNationalContribution(organizationId, payslip.id);
      await ensurePayslipItsAbatement(organizationId, payslip.id);
      await ensurePayslipCmu(organizationId, payslip.id);
    }
    rolledOut.add(organizationId);
  }
  // Realign brut and net once: non-imposable gains belong on the net à payer.
  if (!totalsAligned.has(organizationId)) {
    await recomputeOrganizationPayslipTotals(organizationId);
    totalsAligned.add(organizationId);
  }
}

/** Apply the same updates to every company, including those with no signed-in account. */
export async function ensurePayrollRolloutForAllOrganizations(): Promise<void> {
  if (!allOrganizationsRollout) {
    // A dropped Neon connection used to relaunch the full scan on every request
    // and exhaust the pool. Wait before trying the same scan again.
    if (Date.now() < rolloutRetryAt) return;
    allOrganizationsRollout = (async () => {
      const organizations = await db.organization.findMany({ select: { id: true } });
      for (const organization of organizations) {
        await ensureCmuRules(organization.id);
      }
      await alignItsAbatementAcrossOrganizations();
      for (const organization of organizations) {
        await ensurePayrollRollout(organization.id);
      }
    })().catch((error) => {
      allOrganizationsRollout = null;
      rolloutRetryAt = Date.now() + 60_000;
      throw error;
    });
  }
  await allOrganizationsRollout;
  const organizations = await db.organization.findMany({ select: { id: true } });
  for (const organization of organizations) {
    if (!rolledOut.has(organization.id)) await ensurePayrollRollout(organization.id);
  }
}
