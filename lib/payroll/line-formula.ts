/**
 * Safe arithmetic formulas for payslip lines.
 * Allowed: numbers, + - * / ( ), and identifiers BASE, RATE, or other line codes.
 */

const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;

export type FormulaVars = Record<string, number>;

export class FormulaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FormulaError";
  }
}

/** Evaluate a payslip line formula against BASE / RATE / other line amounts. */
export function evaluateLineFormula(formula: string, vars: FormulaVars): number {
  const src = formula.trim();
  if (!src) throw new FormulaError("Formule vide.");

  // Replace identifiers with numeric literals (longest-first to avoid partials).
  const names = Object.keys(vars).sort((a, b) => b.length - a.length);
  let expr = src;
  for (const name of names) {
    if (!IDENT.test(name)) continue;
    const value = vars[name]!;
    if (!Number.isFinite(value)) throw new FormulaError(`Variable « ${name} » invalide.`);
    expr = expr.replace(new RegExp(`\\b${name}\\b`, "gi"), `(${value})`);
  }

  // Reject any remaining identifier (unknown variable).
  const leftover = expr.match(/[A-Za-z_][A-Za-z0-9_]*/);
  if (leftover) {
    throw new FormulaError(`Variable inconnue « ${leftover[0]} ». Utilisez BASE, RATE ou un code de ligne.`);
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
