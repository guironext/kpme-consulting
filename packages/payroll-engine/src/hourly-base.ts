import { D, dec, roundFcfa, type Dec, type DecimalInput } from "./money";

export const DEFAULT_MONTHLY_HOURS = "173.33";
export const HOURLY_BASE_FORMULA = "BASE * RATE";
export const HOURLY_BASE_LABEL = "Salaire base horaire";
export const HOURLY_BASE_CODE = "1007";

function labelKey(label: string): string {
  return label
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function isHourlyBaseSalaryLabel(label: string): boolean {
  const key = labelKey(label);
  return key.includes("salaire base horaire") || key.includes("salaire de base horaire");
}

/** Rate with 6 decimals whose product with hours rounds back to the paid amount. */
export function hourlyBaseParts(
  amount: DecimalInput,
  hours: DecimalInput,
): { hours: Dec; rate: Dec; amount: Dec } {
  const paid = roundFcfa(amount);
  const monthlyHours = dec(hours);
  if (monthlyHours.isZero()) {
    return { hours: monthlyHours, rate: new D(0), amount: paid };
  }
  let rate = paid.div(monthlyHours).toDecimalPlaces(6);
  const step = new D("0.000001");
  for (let i = 0; i < 50; i += 1) {
    const product = roundFcfa(monthlyHours.mul(rate));
    if (product.equals(paid)) break;
    rate = product.lessThan(paid) ? rate.plus(step) : rate.minus(step);
    if (rate.isNegative()) {
      rate = new D(0);
      break;
    }
  }
  return { hours: monthlyHours, rate, amount: paid };
}

export function resolveHourlyBaseItem(
  items: Array<{ code: string; label: string }>,
): { code: string; label: string } {
  const match = items.find((item) => isHourlyBaseSalaryLabel(item.label));
  if (match) return { code: match.code, label: match.label };
  const used = new Set(items.map((item) => item.code));
  let code = HOURLY_BASE_CODE;
  let next = Number(HOURLY_BASE_CODE);
  while (used.has(code)) {
    next += 1;
    code = String(next);
  }
  return { code, label: HOURLY_BASE_LABEL };
}
