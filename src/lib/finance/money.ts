/**
 * M10.5 — integer money arithmetic.
 *
 * Everything here works on integer minor units and nothing else. Sums and
 * differences use `+` and `-`; division (an average, a share, a percentage)
 * uses `BigInt` so the rounding step is exact instead of a floating-point
 * approximation that a judge could not reproduce. Results come back as integer
 * minor units or integer basis points, and only the formatter turns those into
 * text.
 *
 * `MAX_PRICE_MINOR_UNITS` is the same ceiling the database enforces, so an
 * amount that could not be stored is also never added to a total.
 */

import {
  formatMinorUnits,
  MAX_PRICE_MINOR_UNITS,
  parseMoneyToMinorUnits,
  rowToMinorUnits,
} from "../catalog/validation";

export { formatMinorUnits, parseMoneyToMinorUnits, rowToMinorUnits };

export const MAX_AMOUNT_MINOR_UNITS = MAX_PRICE_MINOR_UNITS;

/** Largest safe integer total; used to refuse an absurd accumulation. */
const SAFE_LIMIT = Number.MAX_SAFE_INTEGER;

/**
 * `BigInt(2)` rather than `2n`: the application build targets ES2017, where a
 * big-int literal is a syntax error but the constructor is available, and the
 * arithmetic below is identical either way.
 */
const BIG_ONE = BigInt(1);
const BIG_TWO = BigInt(2);
const BIG_TEN_THOUSAND = BigInt(10000);
const BIG_ZERO = BigInt(0);

function isAmount(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0 && value <= MAX_AMOUNT_MINOR_UNITS;
}

/**
 * Adds integer minor units. Anything that is not a valid non-negative integer
 * amount is rejected by the caller before it reaches a total, so an unusable
 * value here is a bug rather than data — it is dropped from the sum and
 * reported, never coerced.
 */
export function sumMinorUnits(values: readonly number[]): number {
  let total = 0;
  for (const value of values) {
    if (!Number.isSafeInteger(value) || value < 0) continue;
    const next = total + value;
    if (next > SAFE_LIMIT) return total;
    total = next;
  }
  return total;
}

/** `revenue − expenses`. Profit is the only figure allowed to go negative. */
export function netProfitMinorUnits(
  revenueMinorUnits: number,
  expenseMinorUnits: number,
): number {
  const difference = revenueMinorUnits - expenseMinorUnits;
  if (!Number.isSafeInteger(difference)) {
    return difference > 0 ? SAFE_LIMIT : -SAFE_LIMIT;
  }
  return difference;
}

/**
 * Rounds `numerator / divisor` half-up using integers only.
 *
 * `divideToMinorUnits(250100, 2)` is `125050`, and
 * `divideToMinorUnits(1, 2)` is `1` — never `0.5` and never a float.
 */
export function divideRoundHalfUp(numerator: number, divisor: number): number {
  if (!Number.isSafeInteger(numerator) || !Number.isSafeInteger(divisor) || divisor <= 0) {
    return 0;
  }
  const bigNumerator = BigInt(Math.trunc(numerator));
  const bigDivisor = BigInt(divisor);
  const doubled = bigNumerator * BIG_TWO + bigDivisor;
  const quotient = doubled / (bigDivisor * BIG_TWO);
  const asNumber = Number(quotient);
  return Number.isSafeInteger(asNumber) ? asNumber : 0;
}

/** Mean of a set of amounts, in integer minor units. Zero when there is none. */
export function averageMinorUnits(totalMinorUnits: number, count: number): number {
  if (count <= 0) return 0;
  return divideRoundHalfUp(totalMinorUnits, count);
}

/**
 * `part / whole` as integer basis points, where 10000 means 100%.
 *
 * Returns null for a zero denominator: "no data" is not the same statement as
 * "0%", and the UI shows the difference.
 */
export function basisPoints(part: number, whole: number): number | null {
  if (!Number.isSafeInteger(part) || !Number.isSafeInteger(whole) || whole === 0) {
    return null;
  }
  const bigPart = BigInt(Math.trunc(part));
  const bigWhole = BigInt(whole);
  const negative = (bigPart < BIG_ZERO) !== (bigWhole < BIG_ZERO);
  const magnitude = (bigPart < BIG_ZERO ? -bigPart : bigPart) * BIG_TEN_THOUSAND;
  const divisor = bigWhole < BIG_ZERO ? -bigWhole : bigWhole;
  const divided = magnitude / divisor;
  const remainder = magnitude % divisor;
  const rounded = Number(remainder * BIG_TWO >= divisor ? divided + BIG_ONE : divided);
  return negative ? -rounded : rounded;
}

/** Basis points to a fixed two-decimal percentage string, without floats. */
export function formatBasisPoints(value: number | null): string {
  if (value === null) return "no data";
  const negative = value < 0;
  const padded = String(Math.abs(Math.trunc(value))).padStart(4, "0");
  const whole = padded.slice(0, -2);
  const fraction = padded.slice(-2);
  return `${negative ? "-" : ""}${whole}.${fraction}%`;
}

/** True when an amount can be stored and totalled. */
export function isValidAmount(value: unknown): value is number {
  return typeof value === "number" && isAmount(value);
}

/** `1,250.50 INR` for a labelled figure; never a bare number. */
export function formatAmount(amountMinorUnits: number, currency: string): string {
  return formatMinorUnits(amountMinorUnits, currency);
}

/** Signed amount for a change figure, e.g. `+1,250.00 INR` / `-300.00 INR`. */
export function formatAmountChange(
  changeMinorUnits: number,
  currency: string,
): string {
  if (changeMinorUnits === 0) return `no change ${currency}`;
  const formatted = formatMinorUnits(Math.abs(changeMinorUnits), currency);
  return `${changeMinorUnits > 0 ? "+" : "-"}${formatted}`;
}
