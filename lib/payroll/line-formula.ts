/**
 * Safe arithmetic formulas for payslip lines.
 * Allowed: numbers, + - * / ( ), and identifiers BASE, RATE, or other line codes.
 */

/** Letter codes (SALAIRE_BASE) or numeric rubrique codes (1000). */
const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$|^\d+$/;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Default when a line has both Base and Taux (engine rates are percentages, e.g. 6.3). */
export const RATE_OF_BASE_FORMULA = "BASE * RATE / 100";

/**
 * Prefer an explicit / catalog formula; otherwise use BASE * RATE / 100 when both are set.
 */
export function resolveLineFormula(
  formula: string | null | undefined,
  base: string | null | undefined,
  rate: string | null | undefined,
  catalogFormula?: string | null,
): string | null {
  const explicit = (formula?.trim() || catalogFormula?.trim() || "") || "";
  if (explicit) return explicit;
  const hasBase = parseDecimalInput(base ?? "") !== null;
  const hasRate = parseDecimalInput(rate ?? "") !== null;
  if (hasBase && hasRate) return RATE_OF_BASE_FORMULA;
  return null;
}

const HOURLY_PRODUCT_FORMULA = "BASE * RATE";

function compactFormula(formula: string): string {
  return formula.replace(/\s+/g, "").toUpperCase();
}

/**
 * Hourly base salary is hours × rate. The percentage default must not divide that product by 100.
 */
export function resolvePayslipLineFormula(opts: {
  formula?: string | null;
  base?: string | null;
  rate?: string | null;
  catalogFormula?: string | null;
  hourly?: boolean;
}): string | null {
  if (opts.hourly) {
    const explicit = (opts.formula?.trim() || opts.catalogFormula?.trim() || "").trim();
    if (!explicit || compactFormula(explicit) === "BASE*RATE/100") return HOURLY_PRODUCT_FORMULA;
    return explicit;
  }
  return resolveLineFormula(opts.formula, opts.base, opts.rate, opts.catalogFormula);
}

/** A formula that names BASE, RATE or NOMBRE can run only when that value is filled in. */
export function formulaInputsReady(
  formula: string,
  base: string | null | undefined,
  rate: string | null | undefined,
  nombre?: string | null,
): boolean {
  const src = formula.trim();
  if (!src) return false;
  if (/(^|[^A-Za-z0-9_])BASE([^A-Za-z0-9_]|$)/i.test(src) && parseDecimalInput(base ?? "") === null) {
    return false;
  }
  if (/(^|[^A-Za-z0-9_])RATE([^A-Za-z0-9_]|$)/i.test(src) && parseDecimalInput(rate ?? "") === null) {
    return false;
  }
  if (/(^|[^A-Za-z0-9_])NOMBRE([^A-Za-z0-9_]|$)/i.test(src) && parseDecimalInput(nombre ?? "") === null) {
    return false;
  }
  return true;
}

export type FormulaVars = Record<string, number>;

export class FormulaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FormulaError";
  }
}

/** Evaluate a payslip line formula against BASE / RATE / NOMBRE / other line amounts. */
export function evaluateLineFormula(formula: string, vars: FormulaVars): number {
  const src = formula.trim();
  if (!src) throw new FormulaError("Formule vide.");

  // Replace identifiers with numeric literals (longest-first to avoid partials).
  // Numeric codes (e.g. 1000) are equivalent to letter codes as line references.
  const names = Object.keys(vars).sort((a, b) => b.length - a.length);
  let expr = src;
  for (const name of names) {
    if (!IDENT.test(name)) continue;
    const value = vars[name]!;
    if (!Number.isFinite(value)) throw new FormulaError(`Variable « ${name} » invalide.`);
    const pattern = new RegExp(`(?<![A-Za-z0-9_])${escapeRegExp(name)}(?![A-Za-z0-9_])`, "gi");
    expr = expr.replace(pattern, `(${value})`);
  }

  // Reject any remaining letter identifier (unknown variable).
  const leftover = expr.match(/[A-Za-z_][A-Za-z0-9_]*/);
  if (leftover) {
    throw new FormulaError(
      `Variable inconnue « ${leftover[0]} ». Utilisez BASE, RATE, NOMBRE ou un code de ligne (ex. 1000).`,
    );
  }

  if (!/^[\d+\-*/().\s]+$/.test(expr)) {
    throw new FormulaError("La formule ne peut contenir que des nombres, +, −, ×, ÷ et des parenthèses.");
  }

  let result: number;
  try {
    // eslint-disable-next-line no-new-func -- sanitized arithmetic-only expression
    result = Function(`"use strict"; return (${expr});`)() as number;
  } catch {
    throw new FormulaError("Formule invalide.");
  }

  if (typeof result !== "number" || !Number.isFinite(result)) {
    throw new FormulaError("Le résultat de la formule n'est pas un nombre.");
  }
  return Math.round(result * 100) / 100;
}

/** Parse a French/EN decimal string to number, or null if empty. */
export function parseDecimalInput(raw: string | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  const s = raw.replace(/[\s\u00a0\u202f]/g, "").replace(",", ".").trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Round money to 2 decimals as string for Prisma Decimal. */
export function moneyString(n: number): string {
  return (Math.round(n * 100) / 100).toFixed(2);
}
