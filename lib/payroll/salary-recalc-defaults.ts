import { DEFAULT_MONTHLY_HOURS, hourlyBaseParts } from "@nova/payroll-engine";

/** French display for Recalculer le salaire: 173,33 rather than 173.330000. */
export function formatSalaryRecalcInput(raw: string): string {
  const n = Number(String(raw).replace(",", ".").trim());
  if (!Number.isFinite(n)) return String(raw).replace(".", ",");
  return n.toFixed(6).replace(/\.?0+$/, "").replace(".", ",");
}

function parseAmount(raw: string | null | undefined): number | null {
  if (raw == null || !String(raw).trim()) return null;
  const n = Number(String(raw).replace(",", ".").trim());
  return Number.isFinite(n) ? n : null;
}

/**
 * Defaults for Recalculer le salaire.
 * Taux is 173,33 when the line has no rate yet.
 * A monthly salary stored as Base with an empty Taux is shown as the hourly Base,
 * so Base × 173,33 keeps the current salary.
 */
export function salaryRecalcDefaults(line: {
  base: string | null;
  rate: string | null;
  amount: string;
}): { base: string; rate: string } {
  const storedRate = line.rate?.trim() ? line.rate : null;
  const rate = formatSalaryRecalcInput(storedRate ?? DEFAULT_MONTHLY_HOURS);
  const hours = storedRate ?? DEFAULT_MONTHLY_HOURS;
  const amount = parseAmount(line.amount);
  const base = parseAmount(line.base);
  const monthlyStored =
    storedRate === null &&
    amount !== null &&
    (base === null || Math.abs(base - amount) < 0.5);

  if (monthlyStored && amount !== null) {
    const hourly = hourlyBaseParts(amount, hours);
    const twoDecimals = hourly.rate.toDecimalPlaces(2);
    const hoursNumber = Number(String(hours).replace(",", "."));
    const displayRate =
      Number.isFinite(hoursNumber) && Math.round(Number(twoDecimals) * hoursNumber) === Math.round(amount)
        ? twoDecimals.toString()
        : hourly.rate.toString();
    return {
      base: formatSalaryRecalcInput(displayRate),
      rate,
    };
  }

  return {
    base: formatSalaryRecalcInput(line.base?.trim() || line.amount),
    rate,
  };
}
