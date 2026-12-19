import "server-only";
import { EXCEPTIONAL_PAYROLL_ITEMS } from "@nova/payroll-engine";
import { db } from "@/lib/db";
import { isExceptionalPayrollItem, isGratificationPayrollItem, payrollItemLabelKey } from "@/lib/labels";

function isLeaveAllowance(label: string): boolean {
  const key = payrollItemLabelKey(label);
  return key.includes("allocation") && key.includes("conge");
}

function firstFreeCode(items: Array<{ code: string }>, preferred: string, fallback: string): string {
  if (!items.some((item) => item.code === preferred)) return preferred;
  if (!items.some((item) => item.code === fallback)) return fallback;
  const used = new Set(items.map((item) => item.code));
  for (let n = Number(fallback) + 1; n < Number(fallback) + 80; n += 1) {
    const code = String(n);
    if (!used.has(code)) return code;
  }
  return fallback;
}

/** Add Allocation de congé and Gratification when the company plan does not already have them. */
export async function ensureExceptionalPayrollItems(organizationId: string): Promise<void> {
  const items = await db.payrollItem.findMany({
    where: { organizationId },
    select: { code: true, label: true },
  });

  const missing = EXCEPTIONAL_PAYROLL_ITEMS.filter((def) => {
    if (def.code === "1005") return !items.some((item) => isLeaveAllowance(item.label));
    if (def.code === "1006") return !items.some((item) => isGratificationPayrollItem(item));
    return !items.some((item) => isExceptionalPayrollItem(item) && item.label === def.label);
  }).map((def) => ({
    ...def,
    code: firstFreeCode(items, def.code, def.code === "1005" ? "1105" : "1106"),
  }));

  // firstFreeCode checks the original list; reserve codes chosen in this pass.
  const reserved = [...items];
  for (const item of missing) {
    if (reserved.some((row) => row.code === item.code)) {
      item.code = firstFreeCode(reserved, item.code, "1205");
    }
    reserved.push({ code: item.code, label: item.label });
  }

  if (missing.length === 0) return;

  await db.payrollItem.createMany({
    skipDuplicates: true,
    data: missing.map((item) => ({
      organizationId,
      code: item.code,
      label: item.label,
      description: item.description,
      kind: item.kind,
      calc: item.calc,
      taxable: item.taxable,
      cnpsSubject: item.cnpsSubject,
      inKind: false,
      sortOrder: item.sortOrder ?? 40,
    })),
  });
}
