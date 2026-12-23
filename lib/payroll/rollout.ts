import "server-only";
import { db, withDbRetry } from "@/lib/db";
import { ensureAsciiPayrollItemCodes } from "@/lib/payroll/ascii-item-codes";
import { ensureNationalContributionRule, ensurePayslipNationalContribution } from "@/lib/payroll/national-contribution";
import { ensureExceptionalPayrollItems } from "@/lib/payroll/exceptional-items";
import {
  ensureCongesBulletinLines,
  ensureCongesBulletinsForAllOrganizations,
  ensureGratificationBulletinLines,
  ensureGratificationBulletinsForAllOrganizations,
  ensureGratificationFormulas,
  ensureGratificationFormulasForAllOrganizations,
  ensurePayslipExceptionalLines,
  removeCongesGratificationForAllOrganizations,
  removeCongesGratificationLines,
} from "@/lib/payroll/exceptional-lines";
import { ensurePayslipNonImposableLines } from "@/lib/payroll/non-imposable-lines";
import { recomputeOrganizationPayslipTotals } from "@/lib/payroll/payslip-totals";
import {
  alignItsAbatementAcrossOrganizations,
  applySharedItsAbatementToOrganization,
  ensurePayslipItsAbatement,
} from "@/lib/payroll/its-abatement";
import { applySharedCmuAmountsToOrganization, ensureCmuRules, ensurePayslipCmu } from "@/lib/payroll/cmu";
import {
  removeHourlyBaseSalaryForAllOrganizations,
  removeHourlyBaseSalaryForOrganization,
} from "@/lib/payroll/hourly-base";
import { ensurePayslipRecurringLines } from "@/lib/payroll/recurring-lines";

const rolloutGlobal = globalThis as unknown as {
  payrollRolledOut?: Set<string>;
  payrollTotalsAligned?: Set<string>;
  payrollAllOrganizationsRollout?: Promise<void> | null;
  payrollRolloutRetryAt?: number;
};

function rolledOut(): Set<string> {
  rolloutGlobal.payrollRolledOut ??= new Set<string>();
  return rolloutGlobal.payrollRolledOut;
}

function totalsAligned(): Set<string> {
  rolloutGlobal.payrollTotalsAligned ??= new Set<string>();
  return rolloutGlobal.payrollTotalsAligned;
}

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
  if (!rolledOut().has(organizationId)) {
    await ensureAsciiPayrollItemCodes(organizationId);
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
      if (payslip.type === "NORMAL" || payslip.type === "EMPLOYER") {
        await ensurePayslipRecurringLines(organizationId, payslip.id);
      }
      await ensurePayslipNonImposableLines(organizationId, payslip.id);
      await ensurePayslipExceptionalLines(organizationId, payslip.id);
      await ensurePayslipNationalContribution(organizationId, payslip.id);
      await ensurePayslipItsAbatement(organizationId, payslip.id);
      await ensurePayslipCmu(organizationId, payslip.id);
      // Leave a gap so a bulletin reload can open its own transaction.
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    rolledOut().add(organizationId);
  }
  // Keep removing 1007 even when this process already finished the first rollout.
  await removeHourlyBaseSalaryForOrganization(organizationId);
  await removeCongesGratificationLines(organizationId);
  await ensureCongesBulletinLines(organizationId);
  await ensureGratificationBulletinLines(organizationId);
  await ensureGratificationFormulas(organizationId);
  // Realign brut and net once: non-imposable gains belong on the net à payer.
  if (!totalsAligned().has(organizationId)) {
    await recomputeOrganizationPayslipTotals(organizationId);
    totalsAligned().add(organizationId);
  }
}

/** Apply the same updates to every company, including those with no signed-in account. */
export async function ensurePayrollRolloutForAllOrganizations(): Promise<void> {
  if (!rolloutGlobal.payrollAllOrganizationsRollout) {
    // A dropped Neon connection used to relaunch the full scan on every request
    // and exhaust the pool. Wait before trying the same scan again.
    if (Date.now() < (rolloutGlobal.payrollRolloutRetryAt ?? 0)) {
      await removeHourlyBaseSalaryForAllOrganizations();
      await removeCongesGratificationForAllOrganizations();
      await ensureCongesBulletinsForAllOrganizations();
      await ensureGratificationBulletinsForAllOrganizations();
      await ensureGratificationFormulasForAllOrganizations();
      return;
    }
    rolloutGlobal.payrollAllOrganizationsRollout = withDbRetry(async () => {
      const organizations = await db.organization.findMany({ select: { id: true } });
      for (const organization of organizations) {
        await ensureCmuRules(organization.id);
      }
      await alignItsAbatementAcrossOrganizations();
      for (const organization of organizations) {
        await ensurePayrollRollout(organization.id);
      }
    }).catch((error) => {
      rolloutGlobal.payrollAllOrganizationsRollout = null;
      rolloutGlobal.payrollRolloutRetryAt = Date.now() + 60_000;
      throw error;
    });
  }
  await rolloutGlobal.payrollAllOrganizationsRollout;
  // Already-rolled-out companies still drop 1007, keep Gratification off bulletins de congés,
  // and keep bulletins de gratification without the lines that do not belong on them.
  await removeHourlyBaseSalaryForAllOrganizations();
  await removeCongesGratificationForAllOrganizations();
  await ensureCongesBulletinsForAllOrganizations();
  await ensureGratificationBulletinsForAllOrganizations();
  await ensureGratificationFormulasForAllOrganizations();
  const organizations = await db.organization.findMany({ select: { id: true } });
  for (const organization of organizations) {
    if (!rolledOut().has(organization.id)) await ensurePayrollRollout(organization.id);
  }
}
