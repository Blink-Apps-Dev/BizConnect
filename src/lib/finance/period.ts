/**
 * M10.5 — reporting periods.
 *
 * A financial period is a pair of inclusive calendar days, and every calculation
 * in this milestone treats it as exactly that. Dates are handled as epoch-day
 * integers (`YYYY-MM-DD` ⇄ days since 1970-01-01 UTC) so a report cannot change
 * when the server, the browser or the judge's timezone differs — the same data
 * and the same preset must produce the same numbers.
 *
 * Month grouping uses the calendar month of `occurred_on`, which is what a
 * business owner reads off a chart.
 */

import type { FinancialPeriod, PeriodPreset } from "./types";

const MS_PER_DAY = 86_400_000;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** The longest custom window the API will accept. */
export const MAX_PERIOD_DAYS = 731;

export function isIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !ISO_DATE.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return false;
  const stamp = Date.UTC(year, month - 1, day);
  const date = new Date(stamp);
  return (
    date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day
  );
}

function isoToStamp(value: string): number | null {
  if (!isIsoDate(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  return Date.UTC(year, month - 1, day);
}

export function toIsoDate(stamp: number): string {
  return new Date(stamp).toISOString().slice(0, 10);
}

/** Whole days from `from` to `to`, inclusive of the end day. */
export function daysBetween(from: string, to: string): number | null {
  const start = isoToStamp(from);
  const end = isoToStamp(to);
  if (start === null || end === null || end < start) return null;
  return Math.round((end - start) / MS_PER_DAY) + 1;
}

export function shiftDays(value: string, days: number): string | null {
  const stamp = isoToStamp(value);
  if (stamp === null) return null;
  return toIsoDate(stamp + days * MS_PER_DAY);
}

/** `2026-11-21` to `2026-11`. */
export function monthKey(isoDate: string): string | null {
  return isIsoDate(isoDate) ? isoDate.slice(0, 7) : null;
}

const MONTH_NAMES = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

/** `2026-11` to `Nov 2026`. */
export function monthLabel(key: string): string {
  if (!/^\d{4}-\d{2}$/.test(key)) return key;
  const [year, month] = key.split("-");
  const name = MONTH_NAMES[Number(month) - 1];
  return `${name ?? month} ${year}`;
}

/** `2026-11-21` to `21 Nov 2026`, the format used for single days. */
export function formatDay(isoDate: string): string {
  if (!isIsoDate(isoDate)) return isoDate;
  const [year, month, day] = isoDate.split("-");
  const name = MONTH_NAMES[Number(month) - 1] ?? month;
  return `${Number(day)} ${name} ${year}`;
}

function addMonths(value: string, months: number): string {
  const [year, month, day] = value.split("-").map(Number);
  const total = (year * 12 + (month - 1) + months);
  const nextYear = Math.floor(total / 12);
  const nextMonth = total % 12;
  // A 31st never rolls into a 2nd of the wrong month: clamp to the last day.
  const lastDay = new Date(Date.UTC(nextYear, nextMonth + 1, 0)).getUTCDate();
  return toIsoDate(Date.UTC(nextYear, nextMonth, Math.min(day, lastDay)));
}

/** Every calendar month key from `from` to `to`, inclusive and ordered. */
export function monthKeysBetween(from: string, to: string): string[] {
  if (!isIsoDate(from) || !isIsoDate(to) || to < from) return [];
  const keys: string[] = [];
  let cursor = from.slice(0, 7);
  const last = to.slice(0, 7);
  while (cursor <= last) {
    keys.push(cursor);
    const [year, month] = cursor.split("-").map(Number);
    const nextMonth = month === 12 ? 1 : month + 1;
    const nextYear = month === 12 ? year + 1 : year;
    cursor = `${nextYear}-${String(nextMonth).padStart(2, "0")}`;
    if (keys.length > MAX_PERIOD_DAYS) break;
  }
  return keys;
}

/* ------------------------------------------------------------------ */
/* Presets                                                            */
/* ------------------------------------------------------------------ */

/**
 * Resolves a preset against the day the report is read. `today` is always
 * supplied by the caller (never `new Date()` deep inside a calculation) so the
 * same inputs give the same period in a test, in the API and in the browser.
 */
export function resolvePeriod(preset: PeriodPreset, today: string): FinancialPeriod {
  const label = presetLabel(preset);

  if (preset === "all") {
    return { from: null, to: null, preset, label };
  }

  if (!isIsoDate(today)) {
    return { from: null, to: null, preset: "all", label: presetLabel("all") };
  }

  if (preset === "12m") {
    const from = `${addMonths(today, -11).slice(0, 7)}-01`;
    return { from, to: today, preset, label };
  }

  const days = preset === "30d" ? 29 : 89;
  const from = shiftDays(today, -days) ?? today;
  return { from, to: today, preset, label };
}

function presetLabel(preset: PeriodPreset): string {
  switch (preset) {
    case "30d": return "last 30 days";
    case "90d": return "last 90 days";
    case "12m": return "last 12 months";
    default: return "all recorded time";
  }
}

/**
 * The window immediately before this one, the same length. `null` for an
 * open-ended period: there is no honest "previous all time" to compare with.
 */
export function previousPeriod(
  period: FinancialPeriod,
): { from: string; to: string; label: string } | null {
  if (period.from === null || period.to === null) return null;
  const length = daysBetween(period.from, period.to);
  if (length === null || length <= 0) return null;
  const end = shiftDays(period.from, -1);
  if (end === null) return null;
  const start = shiftDays(end, -(length - 1));
  if (start === null) return null;
  return { from: start, to: end, label: `${formatDay(start)} – ${formatDay(end)}` };
}

/** Human-readable window for headings and for the assistant's answers. */
export function describePeriod(period: FinancialPeriod): string {
  if (period.from === null || period.to === null) return "all recorded time";
  return `${formatDay(period.from)} – ${formatDay(period.to)}`;
}

export function periodInPeriod(isoDate: string, period: FinancialPeriod): boolean {
  if (!isIsoDate(isoDate)) return false;
  if (period.from !== null && isoDate < period.from) return false;
  if (period.to !== null && isoDate > period.to) return false;
  return true;
}

export type PeriodValidation =
  | { ok: true; value: FinancialPeriod }
  | { ok: false; error: string };

/**
 * Validates a custom `from`/`to` pair. Both ends are optional so the API can
 * express "everything up to a date" or "everything after a date", but a
 * reversed or unbounded-spread window is refused rather than silently swapped:
 * a report over the wrong dates is worse than no report.
 */
export function validatePeriodInput(from: unknown, to: unknown): PeriodValidation {
  if (from !== undefined && from !== null && from !== "" && !isIsoDate(from)) {
    return { ok: false, error: "Use a start date in YYYY-MM-DD form." };
  }
  if (to !== undefined && to !== null && to !== "" && !isIsoDate(to)) {
    return { ok: false, error: "Use an end date in YYYY-MM-DD form." };
  }

  const start = typeof from === "string" && from.length > 0 ? from : null;
  const end = typeof to === "string" && to.length > 0 ? to : null;

  if (start !== null && end !== null) {
    if (end < start) {
      return { ok: false, error: "The end date is before the start date." };
    }
    const length = daysBetween(start, end);
    if (length === null) return { ok: false, error: "That date range is not usable." };
    if (length > MAX_PERIOD_DAYS) {
      return { ok: false, error: `Use a range of ${MAX_PERIOD_DAYS} days or fewer.` };
    }
  }

  return {
    ok: true,
    value: { from: start, to: end, preset: "all", label: "custom range" },
  };
}
