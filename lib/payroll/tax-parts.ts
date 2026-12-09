/**
 * Suggested number of tax parts (quotient familial) – INDICATIVE helper used
 * to flag inconsistencies, never to compute a payslip (the stored value wins).
 * Rule of thumb: 1 for a single person, 2 for a married one, +0.5 per
 * dependent child, capped at 5. Must be validated with a payroll expert.
 */
export function suggestTaxParts(
  maritalStatus: "SINGLE" | "MARRIED" | "DIVORCED" | "WIDOWED",
  children: number,
): number {
  const base = maritalStatus === "MARRIED" ? 2 : 1;
  return Math.min(5, base + 0.5 * Math.max(0, children));
}
