import "server-only";
import { db, INTERACTIVE_TX } from "@/lib/db";
import {
  payslipLineIsNonImposable,
  isNonSoumisePayrollItem,
  payrollItemLabelKey,
  type PayrollPlanItemRef,
} from "@/lib/labels";
import { loadDefaultFormulas } from "@/lib/payroll/formula-catalog";

/** Internal marker: non-imposable lines were offered once, so a removal stays removed. */
export const NON_IMPOSABLE_READY = "NON_IMPOSABLE_READY";

/** Closed bulletins stay printable: insert the missing zero lines, then lock the period again. */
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

type PlanItem = PayrollPlanItemRef & {
  sortOrder: number;
  defaultFormula: string | null;
};

type ExistingLine = {
  code: string;
  label: string;
  section: string;
  rubrique?: string | null;
};

function warningsOf(value: unknown): Array<{ code: string; message: string }> {
  return Array.isArray(value) ? (value as Array<{ code: string; message: string }>) : [];
}

/** Active non-imposable plan items, one row per label, in plan order. */
export function nonImposableItemsForBulletin(planItems: PlanItem[]): PlanItem[] {
  const seen = new Set<string>();
  const chosen: PlanItem[] = [];
  for (const item of planItems) {
    if (item.active === false) continue;
    if (!isNonSoumisePayrollItem(item)) continue;
    const key = payrollItemLabelKey(item.label) || item.code;
    if (seen.has(key)) continue;
    seen.add(key);
    chosen.push(item);
  }
  return chosen;
}

export function missingNonImposableLines(
  existing: ExistingLine[],
  planItems: PlanItem[],
): PlanItem[] {
  const usedCodes = new Set(existing.map((line) => line.code.trim()));
  const usedLabels = new Set(
    existing
      .filter((line) => payslipLineIsNonImposable(line, planItems))
      .map((line) => payrollItemLabelKey(line.label))
      .filter(Boolean),
  );
  return nonImposableItemsForBulletin(planItems).filter((item) => {
    if (usedCodes.has(item.code)) return false;
    const key = payrollItemLabelKey(item.label);
    return !key || !usedLabels.has(key);
  });
}

/**
 * Put the company's non-imposable rubriques on a bulletin the first time it is shown.
 * Amounts start at 0 when the calculation did not already produce the line, so totals stay unchanged.
 * Zero lines stay stored so a gestionnaire can raise the amount later.
 * The bulletin prints a non-imposable line only when its amount is greater than 0.
 */
export async function ensurePayslipNonImposableLines(
  organizationId: string,
  payslipId: string,
): Promise<boolean> {
  const payslip = await db.payslip.findFirst({
    where: { id: payslipId, organizationId },
    include: {
      period: { select: { status: true } },
      lines: { select: { code: true, label: true, section: true, sortOrder: true } },
    },
  });
  if (!payslip) return false;

  const [planRows, formulasByCode] = await Promise.all([
    db.payrollItem.findMany({
      where: { organizationId },
      select: {
        code: true,
        label: true,
        kind: true,
        taxable: true,
        cnpsSubject: true,
        active: true,
        sortOrder: true,
        defaultFormula: true,
      },
      orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
    }),
    loadDefaultFormulas(organizationId),
  ]);

  let changed = false;
  await withClosedPayslipWrites(payslip.period.status === "CLOSED", async () => {
    await db.$transaction(async (tx) => {
      // Serialize concurrent bulletin opens so the same rubrique is not inserted twice.
      await tx.$queryRaw`
        SELECT id FROM "Payslip"
        WHERE id = ${payslipId} AND "organizationId" = ${organizationId}
        FOR UPDATE
      `;
      const fresh = await tx.payslip.findFirst({
        where: { id: payslipId, organizationId },
        include: {
          period: { select: { status: true } },
          lines: { orderBy: { sortOrder: "asc" } },
        },
      });
      if (!fresh) return;

      const seenCodes = new Set<string>();
      const duplicateIds: string[] = [];
      for (const line of fresh.lines) {
        if (seenCodes.has(line.code)) duplicateIds.push(line.id);
        else seenCodes.add(line.code);
      }
      if (duplicateIds.length > 0) {
        await tx.payslipLine.deleteMany({
          where: { payslipId, organizationId, id: { in: duplicateIds } },
        });
        changed = true;
      }

      const freshWarnings = warningsOf(fresh.warnings);
      if (freshWarnings.some((warning) => warning.code === NON_IMPOSABLE_READY)) return;

      const remaining = fresh.lines.filter((line) => !duplicateIds.includes(line.id));
      const missing = missingNonImposableLines(remaining, planRows);
      let sortOrder = remaining.reduce((max, line) => Math.max(max, line.sortOrder), 0);
      if (missing.length > 0) {
        await tx.payslipLine.createMany({
          data: missing.map((item) => {
            sortOrder += 1;
            const formula = formulasByCode.get(item.code.toUpperCase()) ?? item.defaultFormula?.trim() ?? null;
            return {
              organizationId,
              payslipId,
              code: item.code,
              label: item.label,
              section: item.kind === "DEDUCTION" ? "DEDUCTION" : "EARNING",
              base: null,
              rate: null,
              amount: "0",
              formula: formula || null,
              note: null,
              sortOrder,
            };
          }),
        });
        changed = true;
      }

      await tx.payslip.update({
        where: { id: payslipId },
        data: {
          warnings: [...freshWarnings, { code: NON_IMPOSABLE_READY, message: "" }],
        },
      });
    }, INTERACTIVE_TX);
  });

  return changed;
}

/** Seed every editable bulletin of a period after a calculation. */
export async function ensurePeriodNonImposableLines(
  organizationId: string,
  periodId: string,
): Promise<void> {
  const payslips = await db.payslip.findMany({
    where: { organizationId, periodId },
    select: { id: true },
  });
  for (const payslip of payslips) {
    await ensurePayslipNonImposableLines(organizationId, payslip.id);
  }
}
