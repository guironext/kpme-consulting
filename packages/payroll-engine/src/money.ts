import Decimal from "decimal.js";

/**
 * Isolated Decimal constructor: the engine never touches the global Decimal
 * configuration, and never uses JavaScript floats for money.
 */
export const D = Decimal.clone({
  precision: 40,
  rounding: Decimal.ROUND_HALF_UP,
});

export type Dec = Decimal;
export type DecimalInput = Decimal.Value;

export type RoundingMode = "HALF_UP" | "DOWN" | "UP";

const MODES: Record<RoundingMode, Decimal.Rounding> = {
  HALF_UP: Decimal.ROUND_HALF_UP,
  DOWN: Decimal.ROUND_DOWN,
  UP: Decimal.ROUND_UP,
};

/** Rounds an amount to a whole FCFA (the XOF has no minor unit). */
export function roundFcfa(value: DecimalInput, mode: RoundingMode = "HALF_UP"): Dec {
  return new D(value).toDecimalPlaces(0, MODES[mode]);
}

export function dec(value: DecimalInput | null | undefined, fallback: DecimalInput = 0): Dec {
  if (value === null || value === undefined || value === "") return new D(fallback);
  return new D(value);
}

export function min(a: Dec, b: Dec): Dec {
  return a.lessThan(b) ? a : b;
}

export function max(a: Dec, b: Dec): Dec {
  return a.greaterThan(b) ? a : b;
}
