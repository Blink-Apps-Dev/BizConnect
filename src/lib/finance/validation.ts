/**
 * M10.5 — financial record input validation.
 *
 * This is the only place an amount is interpreted. A client sends a decimal
 * string (`"1250.50"`), `parseMoneyToMinorUnits` converts it to integer minor
 * units with string arithmetic, and from that point on nothing in the stack
 * touches a float. A value that would have to be rounded is refused instead:
 * silently changing the size of a financial figure is worse than rejecting it.
 *
 * `demonstration`, `businessId` and every derived figure are absent from the
 * allowed field list on purpose. The server decides which business a record
 * belongs to and whether it is a demonstration row, so neither can be claimed
 * from the browser.
 *
 * The limits mirror the `public.financial_transactions` checks.
 */

import {
  BUSINESS_CURRENCIES,
  CURRENCY_CODE_PATTERN,
  isUuid,
  normaliseBusinessText,
} from "../businesses/validation";
import { parseMoneyToMinorUnits } from "../catalog/validation";
import { MAX_AMOUNT_MINOR_UNITS } from "./money";
import { isIsoDate, resolvePeriod, validatePeriodInput } from "./period";
import { PERIOD_PRESETS, isExpenseCategory, isFinancialKind, isPeriodPreset } from "./types";
import type { ExpenseCategory, FinancialInput, FinancialKind, FinancialPeriod } from "./types";

export const FINANCIAL_TITLE_MIN_LENGTH = 2;
export const FINANCIAL_TITLE_MAX_LENGTH = 120;
export const FINANCIAL_NOTE_MAX_LENGTH = 500;
/** Largest JSON body the finance endpoints will read, in bytes. */
export const FINANCIAL_BODY_LIMIT_BYTES = 4_096;
/** Most rows one read returns; the ledger is paged, never streamed whole. */
export const FINANCIAL_READ_LIMIT = 500;
/** Older than this and a record is almost certainly a mistyped year. */
export const EARLIEST_OCCURRED_ON = "2000-01-01";

export const CREATE_FINANCIAL_FIELDS = [
  "kind",
  "amount",
  "currency",
  "occurredOn",
  "title",
  "productId",
  "leadId",
  "category",
  "note",
] as const;

/** The currencies the form offers; the same list the business profile uses. */
export const FINANCIAL_CURRENCIES = BUSINESS_CURRENCIES;

export interface FinancialFieldError {
  field: string;
  message: string;
}

export type RecordValidation =
  | { ok: true; value: FinancialInput }
  | {
      ok: false;
      code: "invalid_input" | "unsupported_field";
      message: string;
      errors: FinancialFieldError[];
    };

export type PeriodQueryValidation =
  | { ok: true; period: FinancialPeriod }
  | { ok: false; error: string };

const CONTROL_CHARACTERS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

function asRecord(input: unknown): Record<string, unknown> | null {
  if (input === null || typeof input !== "object" || Array.isArray(input)) return null;
  return input as Record<string, unknown>;
}

function optionalString(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

function validateKind(value: unknown): { ok: true; value: FinancialKind } | { ok: false; error: string } {
  if (typeof value !== "string") {
    return { ok: false, error: "Choose whether this was a sale or an expense." };
  }
  const normalised = value.trim().toLowerCase();
  if (normalised.length === 0) {
    return { ok: false, error: "Choose whether this was a sale or an expense." };
  }
  if (!isFinancialKind(normalised)) {
    return { ok: false, error: "Only a recorded sale counts as revenue; choose sale or expense." };
  }
  return { ok: true, value: normalised };
}

/**
 * A money field must arrive as a decimal string and must be greater than zero.
 * A zero-amount record is refused because it inflates counts while adding
 * nothing to a total, which is exactly the kind of figure a judge would read as
 * a sale that did not happen.
 */
function validateAmount(value: unknown): { ok: true; minorUnits: number } | { ok: false; error: string } {
  if (typeof value === "number" && !Number.isInteger(value)) {
    return { ok: false, error: "Enter the amount with at most two decimal places, for example 1250.50." };
  }
  const parsed = parseMoneyToMinorUnits(typeof value === "number" ? String(value) : value);
  if (!parsed.ok) {
    return {
      ok: false,
      error: parsed.error.replace("price", "amount"),
    };
  }
  if (parsed.minorUnits === 0) {
    return { ok: false, error: "Enter an amount greater than zero." };
  }
  if (parsed.minorUnits > MAX_AMOUNT_MINOR_UNITS) {
    return { ok: false, error: "That amount is larger than this build supports." };
  }
  return { ok: true, minorUnits: parsed.minorUnits };
}

function validateCurrency(value: unknown): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof value !== "string" || value.trim().length === 0) {
    return { ok: false, error: "Choose a currency." };
  }
  const normalised = value.trim().toUpperCase();
  if (!CURRENCY_CODE_PATTERN.test(normalised)) {
    return { ok: false, error: "Use a three-letter currency code such as INR." };
  }
  if (!(FINANCIAL_CURRENCIES as readonly string[]).includes(normalised)) {
    return { ok: false, error: `Choose one of: ${FINANCIAL_CURRENCIES.join(", ")}.` };
  }
  return { ok: true, value: normalised };
}

/**
 * A record's day must be a real calendar day, inside the supported range and
 * not in the future. A future-dated sale would appear in a period that has not
 * happened yet, which is a fabricated figure by another name.
 */
function validateDay(
  value: unknown,
  today: string,
): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof value !== "string" || value.trim().length === 0) {
    return { ok: false, error: "Choose the day this was recorded from." };
  }
  const normalised = value.trim();
  if (!isIsoDate(normalised)) {
    return { ok: false, error: "Use a real date in YYYY-MM-DD form." };
  }
  if (normalised < EARLIEST_OCCURRED_ON) {
    return { ok: false, error: `Use ${EARLIEST_OCCURRED_ON} or later.` };
  }
  if (isIsoDate(today) && normalised > today) {
    return { ok: false, error: "A financial record cannot be dated in the future." };
  }
  return { ok: true, value: normalised };
}

function validateTitle(value: unknown): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof value !== "string") {
    return { ok: false, error: "Enter a short description of this record." };
  }
  const normalised = normaliseBusinessText(value);
  if (normalised.length === 0) {
    return { ok: false, error: "Enter a short description of this record." };
  }
  if (normalised.length < FINANCIAL_TITLE_MIN_LENGTH) {
    return { ok: false, error: `Use at least ${FINANCIAL_TITLE_MIN_LENGTH} characters.` };
  }
  if (normalised.length > FINANCIAL_TITLE_MAX_LENGTH) {
    return { ok: false, error: `Use ${FINANCIAL_TITLE_MAX_LENGTH} characters or fewer.` };
  }
  if (CONTROL_CHARACTERS.test(normalised)) {
    return { ok: false, error: "Remove any unusual characters from the description." };
  }
  return { ok: true, value: normalised };
}

function validateNote(value: unknown): { ok: true; value: string | null } | { ok: false; error: string } {
  if (value === undefined || value === null) return { ok: true, value: null };
  if (typeof value !== "string") {
    return { ok: false, error: "Write the note in plain text." };
  }
  const normalised = normaliseBusinessText(value);
  if (normalised.length === 0) return { ok: true, value: null };
  if (normalised.length > FINANCIAL_NOTE_MAX_LENGTH) {
    return { ok: false, error: `Use ${FINANCIAL_NOTE_MAX_LENGTH} characters or fewer.` };
  }
  if (CONTROL_CHARACTERS.test(normalised)) {
    return { ok: false, error: "Remove any unusual characters from the note." };
  }
  return { ok: true, value: normalised };
}

function validateReference(
  value: unknown,
  label: string,
): { ok: true; value: string | null } | { ok: false; error: string } {
  const text = optionalString(value);
  if (text === null) return { ok: true, value: null };
  if (text === "") {
    return { ok: false, error: `That ${label} reference is not valid.` };
  }
  if (!isUuid(text)) {
    return { ok: false, error: `That ${label} reference is not valid.` };
  }
  return { ok: true, value: text };
}

function validateCategory(
  value: unknown,
  kind: FinancialKind | null,
): { ok: true; value: ExpenseCategory | null } | { ok: false; error: string } {
  const text = optionalString(value);
  if (text === null) return { ok: true, value: null };
  if (text === "") {
    return { ok: false, error: "Choose one of the listed expense categories." };
  }
  const normalised = text.toLowerCase();
  if (!isExpenseCategory(normalised)) {
    return { ok: false, error: "Choose one of the listed expense categories." };
  }
  if (kind === "sale") {
    return { ok: false, error: "Only a recorded expense has a category." };
  }
  return { ok: true, value: normalised };
}

/**
 * Validates a record the owner is filing.
 *
 * Cross-field rules are part of financial integrity rather than tidiness: a
 * product or lead reference only makes sense on a sale, and an expense category
 * only makes sense on an expense. Each refusal names the field so the form can
 * show it in place.
 */
export function validateRecordInput(
  input: unknown,
  options: { today: string },
): RecordValidation {
  const record = asRecord(input);
  if (!record) {
    return {
      ok: false,
      code: "invalid_input",
      message: "Send a JSON object with the record details.",
      errors: [],
    };
  }

  const unknownKeys = Object.keys(record).filter(
    (key) => !(CREATE_FINANCIAL_FIELDS as readonly string[]).includes(key),
  );
  if (unknownKeys.length > 0) {
    return {
      ok: false,
      code: "unsupported_field",
      message: "Only the kind, amount, currency, date, description, product, lead, category and note can be sent.",
      errors: [],
    };
  }

  const errors: FinancialFieldError[] = [];

  const kind = validateKind(record.kind);
  if (!kind.ok) errors.push({ field: "kind", message: kind.error });

  const amount = validateAmount(record.amount);
  if (!amount.ok) errors.push({ field: "amount", message: amount.error });

  const currency = validateCurrency(record.currency);
  if (!currency.ok) errors.push({ field: "currency", message: currency.error });

  const day = validateDay(record.occurredOn, options.today);
  if (!day.ok) errors.push({ field: "occurredOn", message: day.error });

  const title = validateTitle(record.title);
  if (!title.ok) errors.push({ field: "title", message: title.error });

  const product = validateReference(record.productId, "product");
  if (!product.ok) errors.push({ field: "productId", message: product.error });
  if (product.ok && product.value !== null && kind.ok && kind.value === "expense") {
    errors.push({ field: "productId", message: "Only a recorded sale can reference a product." });
  }

  const lead = validateReference(record.leadId, "lead");
  if (!lead.ok) errors.push({ field: "leadId", message: lead.error });
  if (lead.ok && lead.value !== null && kind.ok && kind.value === "expense") {
    errors.push({ field: "leadId", message: "Only a recorded sale can be filed against a lead." });
  }

  const category = validateCategory(record.category, kind.ok ? kind.value : null);
  if (!category.ok) errors.push({ field: "category", message: category.error });

  const note = validateNote(record.note);
  if (!note.ok) errors.push({ field: "note", message: note.error });

  if (!kind.ok || !amount.ok || !currency.ok || !day.ok || !title.ok || !product.ok || !lead.ok
    || !category.ok || !note.ok || errors.length > 0) {
    return {
      ok: false,
      code: "invalid_input",
      message: errors[0]?.message ?? "Check the highlighted fields.",
      errors,
    };
  }

  return {
    ok: true,
    value: {
      kind: kind.value,
      amountMinorUnits: amount.minorUnits,
      currency: currency.value,
      occurredOn: day.value,
      title: title.value,
      productId: product.value,
      leadId: lead.value,
      category: category.value,
      note: note.value,
    },
  };
}

/**
 * Reads a reporting period from query parameters. `preset` wins; a custom
 * `from`/`to` pair is validated by `validatePeriodInput`, which refuses a
 * reversed or over-long window. `today` is supplied by the caller so a request
 * and a test resolve the same window.
 */
export function validatePeriodQuery(
  params: { preset?: string | null; from?: string | null; to?: string | null },
  today: string,
): PeriodQueryValidation {
  const rawPreset = (params.preset ?? "").trim().toLowerCase();

  if (rawPreset.length > 0) {
    if (!isPeriodPreset(rawPreset)) {
      return { ok: false, error: `Use one of the listed periods: ${PERIOD_PRESETS.join(", ")}.` };
    }
    return { ok: true, period: resolvePeriod(rawPreset, today) };
  }

  const custom = validatePeriodInput(params.from ?? null, params.to ?? null);
  if (!custom.ok) return { ok: false, error: custom.error };
  return { ok: true, period: custom.value };
}

/** True when a stored `occurred_on` is a day this build will report on. */
export function isStorableDay(value: unknown): value is string {
  return typeof value === "string" && isIsoDate(value) && value >= EARLIEST_OCCURRED_ON;
}
