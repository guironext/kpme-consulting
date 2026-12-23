/** Days of presence in the bulletin period, counted from the leave return date. */
export function gratificationNombreFromLeaveReturn(
  leaveReturnDate: string | null | undefined,
  periodStart: string,
  periodEnd: string,
): number | null {
  if (!leaveReturnDate) return null;
  const returned = leaveReturnDate.slice(0, 10);
  const start = returned > periodStart ? returned : periodStart;
  if (start > periodEnd) return 0;
  const startMs = Date.parse(`${start}T00:00:00.000Z`);
  const endMs = Date.parse(`${periodEnd}T00:00:00.000Z`);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return null;
  return Math.round((endMs - startMs) / 86_400_000) + 1;
}

export const GRATIFICATION_FORMULA = "BASE * RATE * NOMBRE";

/** Gratification uses Base × Taux × Nombre. The percentage default does not apply. */
export function gratificationLineFormula(formula?: string | null): string {
  const compact = (formula ?? "").replace(/\s+/g, "").toUpperCase();
  if (!compact || compact === "BASE*RATE/100" || compact === "BASE*RATE") return GRATIFICATION_FORMULA;
  return formula!.trim();
}
