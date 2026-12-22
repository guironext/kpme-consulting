import "server-only";
import { db } from "@/lib/db";
import {
  exceptionalLineVisibleOnPayslip,
  isCongesReplacedPayslipLine,
  isExceptionalPayrollItem,
  isLeaveAllowancePayslipLine,
  payrollItemLabelKey,
} from "@/lib/labels";
import { recomputePayslipTotals } from "@/lib/payroll/payslip-totals";

async function withClosedPayslipWrites<T>(needed: boolean, fn: () => Promise<T>): Promise<T> {
  if (!needed) return fn();
  await db.$executeRawUnsafe(`ALTER TABLE "Payslip" DISABLE TRIGGER "Payslip_closed_lock"`);
  await db.$executeRawUnsafe(`ALTER TABLE "PayslipLine" DISABLE TRIGGER "PayslipLine_closed_lock"`);
  try {
    return await fn();
  } finally {
    await db.$executeRawUnsafe(`ALTER TABLE "PayslipLine" ENABLE TRIGGER "PayslipLine_closed_lock"`);
    await db.$executeRawUnsafe(`ALTER TABLE "Payslip" ENABLE TRIGGER "Payslip_closed_lock"`);
  }
}

/**
 * Bulletin de congés shows the Exceptionnelle lines, including a zero amount.
 * Other bulletin types drop the lines that do not belong on them.
 */
export async function ensurePayslipExceptionalLines(
  organizationId: string,
  payslipId: string,
): Promise<boolean> {
  const payslip = await db.payslip.findFirst({
    where: { id: payslipId, organizationId },
    include: {
      period: { select: { status: true } },
      lines: { select: { id: true, code: true, label: true, amount: true, sortOrder: true, manual: true, rubrique: true } },
    },
  });
  if (!payslip) return false;

  const planItems = await db.payrollItem.findMany({
    where: { organizationId, active: true },
    select: { code: true, label: true, kind: true, sortOrder: true, defaultFormula: true },
    orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
  });

  const hiddenIds = payslip.lines
    .filter((line) => !line.manual && !line.rubrique && !exceptionalLineVisibleOnPayslip(line, payslip.type))
    .map((line) => line.id);

  const usedLabels = new Set(payslip.lines.map((line) => payrollItemLabelKey(line.label)));
  const usedCodes = new Set(payslip.lines.map((line) => line.code.trim()));
  const missing =
    payslip.type === "CONGES"
      ? planItems.filter((item) => {
          if (!isExceptionalPayrollItem(item)) return false;
          if (usedCodes.has(item.code)) return false;
          const key = payrollItemLabelKey(item.label);
          return !key || !usedLabels.has(key);
        })
      : [];

  const replaced =
    payslip.type === "CONGES"
      ? payslip.lines.filter((line) => !line.manual && !line.rubrique && isCongesReplacedPayslipLine(line))
      : [];

  if (hiddenIds.length === 0 && missing.length === 0 && replaced.length === 0) return false;

  await withClosedPayslipWrites(payslip.period.status === "CLOSED", async () => {
    if (hiddenIds.length > 0) {
      await db.payslipLine.deleteMany({
        where: { payslipId, organizationId, id: { in: hiddenIds } },
      });
    }
    if (missing.length > 0) {
      let sortOrder = payslip.lines.reduce((max, line) => Math.max(max, line.sortOrder), 0);
      await db.payslipLine.createMany({
        data: missing.map((item) => {
          sortOrder += 1;
          return {
            organizationId,
            payslipId,
            code: item.code,
            label: item.label,
            section: item.kind === "DEDUCTION" ? "DEDUCTION" : "EARNING",
            base: null,
            rate: null,
            amount: "0",
            formula: item.defaultFormula?.trim() || null,
            note: null,
            sortOrder,
          };
        }),
      });
    }
    if (replaced.length > 0) {
      const moved = replaced.reduce((sum, line) => sum + Number(line.amount), 0);
      const lines = await db.payslipLine.findMany({
        where: { payslipId, organizationId },
        select: { id: true, label: true, amount: true },
      });
      const allocation = lines.find((line) => isLeaveAllowancePayslipLine(line));
      if (allocation && moved !== 0) {
        const nextAmount = Number(allocation.amount) + moved;
        await db.payslipLine.update({
          where: { id: allocation.id },
          data: { amount: String(nextAmount), base: String(nextAmount), rate: null },
        });
      }
      await db.payslipLine.deleteMany({
        where: { payslipId, organizationId, id: { in: replaced.map((line) => line.id) } },
      });
    }
  });

  await recomputePayslipTotals(organizationId, payslipId);
  return true;
}
