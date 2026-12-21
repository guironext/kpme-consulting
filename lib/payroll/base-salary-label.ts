import "server-only";
import { db } from "@/lib/db";
import { isBaseSalaryPayslipLine } from "@/lib/labels";

export const NORMAL_BASE_SALARY_LABEL = "Salaire catégoriel";
const OTHER_BASE_SALARY_LABEL = "Salaire de base";

/** Normal bulletins print the contract salary as « Salaire catégoriel ». */
export function bulletinLineLabel(label: string, payslipType: string): string {
  if (!isBaseSalaryPayslipLine({ label })) return label;
  return payslipType === "NORMAL" ? NORMAL_BASE_SALARY_LABEL : OTHER_BASE_SALARY_LABEL;
}

async function withClosedPayslipWrites<T>(needed: boolean, fn: () => Promise<T>): Promise<T> {
  if (!needed) return fn();
  await db.$executeRawUnsafe(`ALTER TABLE "PayslipLine" DISABLE TRIGGER "PayslipLine_closed_lock"`);
  try {
    return await fn();
  } finally {
    await db.$executeRawUnsafe(`ALTER TABLE "PayslipLine" ENABLE TRIGGER "PayslipLine_closed_lock"`);
  }
}

/** Rename the base-salary line on one normal bulletin, including a closed period. */
export async function ensurePayslipBaseSalaryLabel(organizationId: string, payslipId: string): Promise<boolean> {
  const payslip = await db.payslip.findFirst({
    where: { id: payslipId, organizationId },
    select: {
      id: true,
      type: true,
      period: { select: { status: true } },
      lines: { select: { id: true, label: true } },
    },
  });
  if (!payslip || payslip.type !== "NORMAL") return false;

  const stale = payslip.lines.filter(
    (line) => isBaseSalaryPayslipLine(line) && line.label !== NORMAL_BASE_SALARY_LABEL,
  );
  if (stale.length === 0) return false;

  await withClosedPayslipWrites(payslip.period.status === "CLOSED", async () => {
    await db.payslipLine.updateMany({
      where: { organizationId, payslipId, id: { in: stale.map((line) => line.id) } },
      data: { label: NORMAL_BASE_SALARY_LABEL },
    });
  });
  return true;
}
