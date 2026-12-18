import "server-only";
import { db } from "@/lib/db";

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeCode(code: string): string {
  return code.trim().toUpperCase();
}

/** Replace a rubrique code token inside a formula (word-boundary aware). */
export function rewriteFormulaCode(formula: string, fromCode: string, toCode: string): string {
  const from = normalizeCode(fromCode);
  const to = normalizeCode(toCode);
  if (!from || from === to) return formula;
  const pattern = new RegExp(`(?<![A-Za-z0-9_])${escapeRegExp(from)}(?![A-Za-z0-9_])`, "gi");
  return formula.replace(pattern, to);
}

export type SyncPayrollItemToPayslipsInput = {
  organizationId: string;
  /** Current / previous rubrique code on payslip lines. */
  fromCode: string;
  /** New code when renaming; omit or same as fromCode to keep code. */
  toCode?: string;
  label?: string;
  /** When updateFormula is true, overwrite line formulas for this rubrique (null clears). */
  formula?: string | null;
  updateFormula?: boolean;
  /** Also rewrite closed periods (one-shot ASCII code migration). */
  includeClosed?: boolean;
};

/**
 * Propagate plan-de-paie rubrique changes onto payslip lines for non-closed periods
 * so bulletin codes/labels/formulas stay aligned with Paramètres.
 */
export async function syncPayrollItemToOpenPayslips(
  input: SyncPayrollItemToPayslipsInput,
): Promise<{ lineCount: number }> {
  const fromCode = normalizeCode(input.fromCode);
  const toCode = normalizeCode(input.toCode ?? input.fromCode);
  if (!fromCode) return { lineCount: 0 };

  const periods = await db.payrollPeriod.findMany({
    where: input.includeClosed
      ? { organizationId: input.organizationId }
      : { organizationId: input.organizationId, status: { not: "CLOSED" } },
    select: { id: true },
  });
  if (periods.length === 0) return { lineCount: 0 };

  const payslips = await db.payslip.findMany({
    where: {
      organizationId: input.organizationId,
      periodId: { in: periods.map((p) => p.id) },
    },
    select: { id: true },
  });
  if (payslips.length === 0) return { lineCount: 0 };
  const payslipIds = payslips.map((p) => p.id);

  const codeChanged = fromCode !== toCode;
  const label = input.label?.trim();
  const touchFormula = Boolean(input.updateFormula);
  const nextFormula = touchFormula
    ? input.formula?.trim()
      ? input.formula.trim()
      : null
    : undefined;

  const data: { code?: string; label?: string; formula?: string | null } = {};
  if (codeChanged) data.code = toCode;
  if (label) data.label = label;
  if (touchFormula) data.formula = nextFormula ?? null;

  let lineCount = 0;
  if (Object.keys(data).length > 0) {
    const updated = await db.payslipLine.updateMany({
      where: {
        organizationId: input.organizationId,
        payslipId: { in: payslipIds },
        code: { equals: fromCode, mode: "insensitive" },
      },
      data,
    });
    lineCount += updated.count;
  }

  // When renaming, rewrite formula references on sibling lines in the same bulletins.
  if (codeChanged) {
    const siblings = await db.payslipLine.findMany({
      where: {
        organizationId: input.organizationId,
        payslipId: { in: payslipIds },
        formula: { not: null },
        NOT: { code: { equals: toCode, mode: "insensitive" } },
      },
      select: { id: true, formula: true },
    });
    for (const line of siblings) {
      if (!line.formula) continue;
      const rewritten = rewriteFormulaCode(line.formula, fromCode, toCode);
      if (rewritten === line.formula) continue;
      await db.payslipLine.update({ where: { id: line.id }, data: { formula: rewritten } });
      lineCount += 1;
    }
  }

  return { lineCount };
}
