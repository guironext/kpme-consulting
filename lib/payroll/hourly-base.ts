import "server-only";
import { db, INTERACTIVE_TX, withDbRetry } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { isBaseSalaryPayslipLine, isHourlyBaseSalaryLine } from "@/lib/labels";
import { withClosedPayslipWriteTx } from "@/lib/payroll/closed-writes";

const removalGlobal = globalThis as unknown as {
  hourlyBaseRemoval?: Promise<void> | null;
};

const REMOVED_CODE = "1007";
const REMOVED_MESSAGE =
  "La rubrique 1007 « Salaire base horaire » a été retirée du plan de paie.";

export function isRemovedHourlySalary(line: { code: string; label: string }): boolean {
  return line.code.trim() === REMOVED_CODE && isHourlyBaseSalaryLine(line);
}

/** A gestionnaire cannot put rubrique 1007 « Salaire base horaire » back on a plan. */
export function assertHourlyBaseSalaryNotRestored(item: { code: string; label: string }): void {
  if (isRemovedHourlySalary(item)) throw new UserError(REMOVED_MESSAGE);
}

async function companySalaryItem(
  organizationId: string,
): Promise<{ code: string; label: string }> {
  const items = await db.payrollItem.findMany({
    where: { organizationId },
    select: { code: true, label: true },
    orderBy: { sortOrder: "asc" },
  });
  const preferred =
    items.find((item) => item.code === "1000" && isBaseSalaryPayslipLine(item)) ??
    items.find((item) => isBaseSalaryPayslipLine(item));
  return preferred ?? { code: "1000", label: "Salaire catégoriel" };
}

/**
 * Drop rubrique 1007 « Salaire base horaire » from one company plan.
 * A different rubrique that happens to use code 1007 is left in place.
 */
export async function removeHourlyBaseSalaryItem(organizationId: string): Promise<boolean> {
  return withDbRetry(async () => {
    const items = await db.payrollItem.findMany({
      where: { organizationId, code: REMOVED_CODE },
      select: { id: true, code: true, label: true },
    });
    const removed = items.filter((item) => isRemovedHourlySalary(item));
    if (removed.length === 0) return false;

    const ids = removed.map((item) => item.id);
    await db.$transaction(async (tx) => {
      await tx.recurringElement.deleteMany({ where: { organizationId, itemId: { in: ids } } });
      await tx.payrollVariable.deleteMany({ where: { organizationId, itemId: { in: ids } } });
      await tx.payrollItem.deleteMany({ where: { organizationId, id: { in: ids } } });
    }, INTERACTIVE_TX);
    return true;
  });
}

/**
 * Remove line 1007 « Salaire base horaire » from one bulletin.
 * On a Bulletin Employer that line was the paid salary, so it becomes the company salary rubrique.
 */
export async function removePayslipHourlyBaseSalaryLine(
  organizationId: string,
  payslipId: string,
): Promise<boolean> {
  return withDbRetry(async () => {
    const payslip = await db.payslip.findFirst({
      where: { id: payslipId, organizationId },
      select: {
        id: true,
        type: true,
        period: { select: { status: true } },
        lines: { select: { id: true, code: true, label: true, section: true } },
      },
    });
    if (!payslip) return false;

    const hourly = payslip.lines.filter((line) => isRemovedHourlySalary(line));
    if (hourly.length === 0) return false;

    const salaryItem = payslip.type === "EMPLOYER" ? await companySalaryItem(organizationId) : null;
    const hasSalary = payslip.lines.some(
      (line) => line.section === "EARNING" && isBaseSalaryPayslipLine(line),
    );

    await withClosedPayslipWriteTx(payslip.period.status === "CLOSED", async (tx) => {
      if (payslip.type === "EMPLOYER" && salaryItem && !hasSalary) {
        const [keep, ...extras] = hourly;
        await tx.payslipLine.update({
          where: { id: keep.id },
          data: { code: salaryItem.code, label: salaryItem.label },
        });
        if (extras.length > 0) {
          await tx.payslipLine.deleteMany({
            where: { organizationId, payslipId, id: { in: extras.map((line) => line.id) } },
          });
        }
        return;
      }
      await tx.payslipLine.deleteMany({
        where: { organizationId, payslipId, id: { in: hourly.map((line) => line.id) } },
      });
    });
    return true;
  });
}

/** Remove line 1007 and the plan rubrique from one company, without reading every bulletin. */
export async function removeHourlyBaseSalaryForOrganization(organizationId: string): Promise<void> {
  const lines = await db.payslipLine.findMany({
    where: { organizationId, code: REMOVED_CODE },
    select: { payslipId: true, code: true, label: true },
  });
  const payslipIds = new Set(
    lines.filter((line) => isRemovedHourlySalary(line)).map((line) => line.payslipId),
  );
  for (const payslipId of payslipIds) {
    await removePayslipHourlyBaseSalaryLine(organizationId, payslipId);
  }
  await removeHourlyBaseSalaryItem(organizationId);
}

async function removeHourlyBaseSalaryEverywhere(): Promise<void> {
  const lines = await db.payslipLine.findMany({
    where: { code: REMOVED_CODE },
    select: { payslipId: true, organizationId: true, code: true, label: true },
  });
  const payslips = new Set<string>();
  for (const line of lines) {
    if (!isRemovedHourlySalary(line)) continue;
    const key = `${line.organizationId}:${line.payslipId}`;
    if (payslips.has(key)) continue;
    payslips.add(key);
    await removePayslipHourlyBaseSalaryLine(line.organizationId, line.payslipId);
  }

  const items = await db.payrollItem.findMany({
    where: { code: REMOVED_CODE },
    select: { organizationId: true, code: true, label: true },
  });
  const organizations = new Set(
    items.filter((item) => isRemovedHourlySalary(item)).map((item) => item.organizationId),
  );
  for (const organizationId of organizations) {
    await removeHourlyBaseSalaryItem(organizationId);
  }
}

/** Remove rubrique 1007 and its bulletin lines from every company. */
export async function removeHourlyBaseSalaryForAllOrganizations(): Promise<void> {
  if (!removalGlobal.hourlyBaseRemoval) {
    removalGlobal.hourlyBaseRemoval = removeHourlyBaseSalaryEverywhere().finally(() => {
      removalGlobal.hourlyBaseRemoval = null;
    });
  }
  await removalGlobal.hourlyBaseRemoval;
}
