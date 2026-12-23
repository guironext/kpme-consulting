import "server-only";
import { db, INTERACTIVE_TX } from "@/lib/db";
import {
  hourlySalaryCountsInGross,
  isHourlyBaseSalaryLine,
  payslipLineIsNonImposable,
  type PayrollPlanItemRef,
} from "@/lib/labels";
import { gratificationLineFormula } from "@/lib/payroll/gratification-nombre";
import {
  evaluateLineFormula,
  FormulaError,
  formulaInputsReady,
  moneyString,
  parseDecimalInput,
  resolvePayslipLineFormula,
} from "@/lib/payroll/line-formula";

export type LineForFormula = {
  code: string;
  label?: string;
  section: string;
  rubrique?: string | null;
  base: string | null;
  rate: string | null;
  quantity?: string | null;
  amount: string;
  formula?: string | null;
  note?: string | null;
  sortOrder: number;
};

/** Load default formulas for an organization, keyed by rubrique code. */
export async function loadDefaultFormulas(organizationId: string): Promise<Map<string, string>> {
  const items = await db.payrollItem.findMany({
    where: { organizationId, defaultFormula: { not: null } },
    select: { code: true, defaultFormula: true },
  });
  const map = new Map<string, string>();
  for (const item of items) {
    const f = item.defaultFormula?.trim();
    if (f) map.set(item.code.toUpperCase(), f);
  }
  return map;
}

export type FormulaSyncEntry = {
  code: string;
  formula: string | null;
  label?: string | null;
  section?: string | null;
};

function normalizeRubriqueCode(code: string): string {
  return code.trim().toUpperCase();
}

function kindFromSection(section?: string | null): "GAIN" | "DEDUCTION" {
  return section === "EARNING" ? "GAIN" : "DEDUCTION";
}

/**
 * Persist formulas on PayrollItem for every ACTIVE company of this Clerk user.
 * Codes are matched case-insensitively (numeric codes like "1000" are equivalent).
 * Missing rubriques are created so the formula is kept on all companies.
 */
export async function syncFormulasAcrossUserCompanies(
  clerkUserId: string,
  entries: FormulaSyncEntry[],
): Promise<number> {
  const cleaned = entries
    .map((e) => ({
      code: normalizeRubriqueCode(e.code),
      formula: e.formula?.trim() ? e.formula.trim() : null,
      label: e.label?.trim() || null,
      section: e.section ?? null,
    }))
    .filter((e) => e.code);
  if (cleaned.length === 0) return 0;

  const memberships = await db.membership.findMany({
    where: { clerkUserId, status: "ACTIVE" },
    select: { organizationId: true },
  });
  const orgIds = memberships.map((m) => m.organizationId);
  if (orgIds.length === 0) return 0;

  const { isRemovedHourlySalary } = await import("@/lib/payroll/hourly-base");
  let updated = 0;
  for (const orgId of orgIds) {
    for (const entry of cleaned) {
      const existing = await db.payrollItem.findFirst({
        where: {
          organizationId: orgId,
          code: { equals: entry.code, mode: "insensitive" },
        },
        select: { id: true, code: true },
      });

      if (existing) {
        await db.payrollItem.update({
          where: { id: existing.id },
          data: { defaultFormula: entry.formula },
        });
        updated += 1;
        continue;
      }

      // Create the rubrique on this company so numeric/letter codes stay aligned.
      if (!entry.formula) continue;
      if (isRemovedHourlySalary({ code: entry.code, label: entry.label || entry.code })) continue;
      await db.payrollItem.create({
        data: {
          organizationId: orgId,
          code: entry.code,
          label: entry.label || entry.code,
          kind: kindFromSection(entry.section),
          calc: "AMOUNT",
          taxable: entry.section === "EARNING",
          cnpsSubject: entry.section === "EARNING",
          defaultFormula: entry.formula,
          sortOrder: 50,
          active: true,
        },
      });
      updated += 1;
    }
  }
  return updated;
}

/**
 * Seed missing formulas on an existing payslip (BASE * RATE / 100 when needed),
 * recompute Montant, persist lines + totals, and sync rubriques for the user.
 * Returns the enriched lines (also when nothing needed writing).
 */
export async function ensurePayslipFormulas(opts: {
  organizationId: string;
  payslipId: string;
  clerkUserId: string;
  lines: Array<LineForFormula & { id: string }>;
  formulasByCode: Map<string, string>;
  /** Current payslip header totals — used only if amounts change. */
  current: {
    gross: string | number;
    employeeContributions: string | number;
    its: string | number;
    deductions: string | number;
    employerContributions: string | number;
    employerTaxes: string | number;
    netPay: string | number;
    employerCost: string | number;
  };
  payslipType?: string;
}): Promise<Array<LineForFormula & { id: string }>> {
  const prepared = applyFormulasToLines(opts.lines, opts.formulasByCode);
  const dirty = prepared.filter((p) => {
    const orig = opts.lines.find((l) => l.id === p.id);
    if (!orig) return false;
    const formulaChanged = (p.formula?.trim() || null) !== (orig.formula?.trim() || null);
    const amountChanged = Number(p.amount) !== Number(orig.amount);
    return Boolean(p.formula?.trim()) && (formulaChanged || amountChanged);
  });
  if (dirty.length === 0) return prepared;

  const planItems = await db.payrollItem.findMany({
    where: { organizationId: opts.organizationId },
    select: { code: true, label: true, kind: true, taxable: true, cnpsSubject: true, active: true },
  });
  const nextTotals = totalsFromLines(prepared, planItems, opts.payslipType);
  const amountsChanged =
    Number(nextTotals.netPay) !== Number(opts.current.netPay) ||
    Number(nextTotals.gross) !== Number(opts.current.gross);

  await db.$transaction(async (tx) => {
    for (const line of dirty) {
      await tx.payslipLine.update({
        where: { id: line.id },
        data: {
          formula: line.formula,
          amount: line.amount,
        },
      });
    }
    if (amountsChanged) {
      await tx.payslip.update({
        where: { id: opts.payslipId },
        data: {
          gross: String(nextTotals.gross),
          employeeContributions: String(nextTotals.employeeContributions),
          its: String(nextTotals.its),
          deductions: String(nextTotals.deductions),
          employerContributions: String(nextTotals.employerContributions),
          employerTaxes: String(nextTotals.employerTaxes),
          netPay: String(nextTotals.netPay),
          employerCost: String(nextTotals.employerCost),
        },
      });
    }
  }, INTERACTIVE_TX);

  await syncFormulasAcrossUserCompanies(
    opts.clerkUserId,
    prepared
      .filter((l) => Boolean(l.formula?.trim()))
      .map((l) => ({
        code: l.code,
        formula: l.formula ?? null,
        label: l.label,
        section: l.section,
      })),
  );

  return prepared;
}

/** Attach org default formulas to engine lines and re-evaluate amounts when a formula is present. */
export function applyFormulasToLines<T extends LineForFormula>(
  lines: T[],
  formulasByCode: Map<string, string>,
): T[] {
  const withFormula = lines.map((line) => {
    const code = line.code.toUpperCase();
    const fromCatalog = formulasByCode.get(code);
    const formula = /gratification/i.test(line.label ?? "")
      ? gratificationLineFormula(line.formula)
      : resolvePayslipLineFormula({
          formula: line.formula,
          base: line.base,
          rate: line.rate,
          catalogFormula: fromCatalog,
          hourly: isHourlyBaseSalaryLine({ label: line.label ?? "" }),
        });
    return { ...line, formula, code: line.code };
  });

  // Seed amounts; then re-evaluate formula lines (multi-pass for cross-refs).
  const amounts: Record<string, number> = {};
  for (const line of withFormula) {
    amounts[line.code.toUpperCase()] = Number(line.amount) || 0;
  }

  let working = withFormula;
  for (let pass = 0; pass < working.length + 1; pass++) {
    let changed = false;
    working = working.map((line) => {
      const formula = line.formula?.trim();
      if (!formula) return line;
      // Keep the stored amount when Base or Taux required by the formula is still empty.
      if (!formulaInputsReady(formula, line.base, line.rate, line.quantity)) return { ...line, formula };
      const base = parseDecimalInput(line.base) ?? 0;
      const rate = parseDecimalInput(line.rate) ?? 0;
      const nombre = parseDecimalInput(line.quantity ?? "") ?? 0;
      try {
        const next = evaluateLineFormula(formula, {
          BASE: base,
          RATE: rate,
          NOMBRE: nombre,
          ...amounts,
        });
        const asStr = moneyString(Math.round(next));
        const key = line.code.toUpperCase();
        if (asStr !== line.amount) {
          amounts[key] = Number(asStr);
          changed = true;
          return { ...line, amount: asStr, formula };
        }
        return { ...line, formula };
      } catch (error) {
        if (error instanceof FormulaError) {
          // Keep engine amount if formula cannot resolve yet / is invalid.
          return line;
        }
        throw error;
      }
    });
    if (!changed) break;
  }

  return working;
}

type TotalLine = {
  section: string;
  amount: string | number;
  code?: string;
  label?: string;
  rubrique?: string | null;
};

function lineIsNonImposable(line: TotalLine, planItems: ReadonlyArray<PayrollPlanItemRef>): boolean {
  if (!line.code || !line.label) return false;
  return payslipLineIsNonImposable(
    { code: line.code, label: line.label, section: line.section, rubrique: line.rubrique },
    planItems,
  );
}

/**
 * Recompute bulletin totals.
 * Non-imposable gains are excluded from the brut and added to the net à payer.
 * Non-imposable deductions stay out of the brut and reduce the net à payer.
 */
export function totalsFromLines(
  lines: TotalLine[],
  planItems: ReadonlyArray<PayrollPlanItemRef> = [],
  payslipType?: string | null,
) {
  const sum = (section: string, predicate: (line: TotalLine) => boolean = () => true) =>
    lines
      .filter((line) => line.section === section && predicate(line))
      .reduce((acc, line) => acc + Number(line.amount), 0);
  const nonImposable = (line: TotalLine) => lineIsNonImposable(line, planItems);
  const informational = (line: TotalLine) =>
    !hourlySalaryCountsInGross(payslipType) &&
    Boolean(line.label && isHourlyBaseSalaryLine({ label: line.label }));
  const gross = sum("EARNING", (line) => !nonImposable(line) && !informational(line));
  const nonImposablePay = sum("EARNING", (line) => nonImposable(line) && !informational(line));
  const employeeContributions = sum("EMPLOYEE_CONTRIBUTION");
  const its = sum("TAX");
  const deductions = sum("DEDUCTION");
  const employerContributions = sum("EMPLOYER_CONTRIBUTION");
  const employerTaxes = sum("EMPLOYER_TAX");
  return {
    gross,
    employeeContributions,
    its,
    deductions,
    employerContributions,
    employerTaxes,
    netPay: gross - employeeContributions - its - deductions + nonImposablePay,
    employerCost: gross + nonImposablePay + employerContributions + employerTaxes,
  };
}
