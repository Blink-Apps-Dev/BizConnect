/**
 * M10.2C.2 — product and service validation, including decimal-safe money.
 *
 * Money never becomes a floating-point number. The API accepts a decimal string
 * such as "1250.50" and converts it to an integer count of minor units with
 * string arithmetic; the database stores that integer in a bigint column. The
 * conversion is the only place a decimal point is interpreted, and it does not
 * multiply or divide a fractional value.
 *
 * Column limits come from `public.business_products`:
 *   name             char_length(btrim(name)) between 2 and 120
 *   description      char_length(description) <= 500
 *   price_minor_units between 0 and 100000000000
 *   currency         ^[A-Z]{3}$
 */

import { BUSINESS_CURRENCIES, normaliseBusinessText } from "../businesses/validation";

export const PRODUCT_NAME_MIN_LENGTH = 2;
export const PRODUCT_NAME_MAX_LENGTH = 120;
export const PRODUCT_DESCRIPTION_MAX_LENGTH = 500;
/** Largest JSON body the catalogue endpoints will read, in bytes. */
export const PRODUCT_BODY_LIMIT_BYTES = 4_096;
/** 100000000000 minor units = 1,000,000,000.00. Mirrors the database check. */
export const MAX_PRICE_MINOR_UNITS = 100_000_000_000;

export const ITEM_TYPES = ["product", "service"] as const;
export type ItemType = (typeof ITEM_TYPES)[number];

/** The currencies the form offers; the database accepts any uppercase 3 letters. */
export const PRODUCT_CURRENCIES = BUSINESS_CURRENCIES;

export const CREATE_PRODUCT_FIELDS = [
  "name",
  "description",
  "itemType",
  "price",
  "currency",
  "isAvailable",
] as const;

export const UPDATE_PRODUCT_FIELDS = [...CREATE_PRODUCT_FIELDS, "archived"] as const;

export interface ProductFieldError {
  field: string;
  message: string;
}

export interface ProductInput {
  name: string;
  description: string;
  itemType: ItemType;
  /** Integer minor units. The browser sends a decimal string; the server stores this. */
  priceMinorUnits: number;
  currency: string;
  isAvailable: boolean;
  archived: boolean;
}

export type ProductValidation =
  | { ok: true; value: ProductInput }
  | {
      ok: false;
      code: "invalid_input" | "unsupported_field";
      message: string;
      errors: ProductFieldError[];
    };

export type MoneyParse =
  | { ok: true; minorUnits: number }
  | { ok: false; error: string };

const MONEY_PATTERN = /^\d{1,10}(\.\d{1,2})?$/;
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

function asRecord(input: unknown): Record<string, unknown> | null {
  if (input === null || typeof input !== "object" || Array.isArray(input)) return null;
  return input as Record<string, unknown>;
}

/**
 * Converts a decimal money string to integer minor units without floating point.
 *
 * "1250"    -> 125000
 * "1250.5"  -> 125050
 * "0.99"    -> 99
 * ""        -> 0        (a free item)
 *
 * A negative amount, a third decimal place, an exponent or a grouped value with
 * commas is rejected rather than rounded: silently changing a price is worse
 * than refusing it.
 */
export function parseMoneyToMinorUnits(value: unknown): MoneyParse {
  if (typeof value !== "string") {
    return { ok: false, error: "Enter the price as a number." };
  }

  const text = value.trim();
  if (text.length === 0) return { ok: true, minorUnits: 0 };

  if (!MONEY_PATTERN.test(text)) {
    return {
      ok: false,
      error: "Use digits with at most two decimal places, for example 1250.50.",
    };
  }

  const [whole, fraction = ""] = text.split(".");
  const digits = `${whole}${fraction.padEnd(2, "0")}`.replace(/^0+(?=\d)/, "");
  const minorUnits = Number(digits);

  if (!Number.isSafeInteger(minorUnits) || minorUnits < 0) {
    return { ok: false, error: "That price is not a valid amount." };
  }
  if (minorUnits > MAX_PRICE_MINOR_UNITS) {
    return { ok: false, error: "That price is larger than this build supports." };
  }

  return { ok: true, minorUnits };
}

/** Integer minor units back to a plain decimal string for form display. */
export function toMoneyInputValue(minorUnits: number): string {
  const safe = Number.isSafeInteger(minorUnits) && minorUnits > 0 ? minorUnits : 0;
  const padded = String(safe).padStart(3, "0");
  return `${padded.slice(0, -2)}.${padded.slice(-2)}`;
}

/**
 * Reads an integer minor-unit column out of a database row.
 *
 * PostgREST may serialise a bigint as a JSON number or as a string, so both are
 * accepted. Anything that is not a safe non-negative integer is reported as
 * unusable rather than coerced through `parseFloat`: a financial figure that
 * quietly changed scale is worse than a missing one.
 */
export function rowToMinorUnits(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isSafeInteger(value) && value >= 0 ? value : null;
  }
  if (typeof value === "string" && /^\d{1,15}$/.test(value)) {
    const parsed = Number(value);
    return Number.isSafeInteger(parsed) ? parsed : null;
  }
  return null;
}

/**
 * Formats integer minor units for display using string grouping only, so
 * "125050" and "INR" become "1,250.50 INR" with no rounding step.
 */
export function formatMinorUnits(minorUnits: number, currency: string): string {
  const safe = Number.isFinite(minorUnits) ? Math.trunc(minorUnits) : 0;
  const negative = safe < 0;
  const padded = String(Math.abs(safe)).padStart(3, "0");
  const whole = padded.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const fraction = padded.slice(-2);
  const code = currency.trim().toUpperCase() || "INR";
  return `${negative ? "-" : ""}${whole}.${fraction} ${code}`;
}

/** Mirrors the database check on every money column: three uppercase letters. */
export const CURRENCY_PATTERN = /^[A-Z]{3}$/;

function validateName(value: unknown): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof value !== "string") {
    return { ok: false, error: "Enter a name for this item." };
  }
  const normalised = normaliseBusinessText(value);
  if (normalised.length === 0) {
    return { ok: false, error: "Enter a name for this item." };
  }
  if (normalised.length < PRODUCT_NAME_MIN_LENGTH) {
    return { ok: false, error: `Use at least ${PRODUCT_NAME_MIN_LENGTH} characters.` };
  }
  if (normalised.length > PRODUCT_NAME_MAX_LENGTH) {
    return { ok: false, error: `Use ${PRODUCT_NAME_MAX_LENGTH} characters or fewer.` };
  }
  if (CONTROL_CHARACTERS.test(normalised)) {
    return { ok: false, error: "Remove any unusual characters from the name." };
  }
  return { ok: true, value: normalised };
}

function validateDescription(
  value: unknown,
): { ok: true; value: string } | { ok: false; error: string } {
  if (value === undefined || value === null) return { ok: true, value: "" };
  if (typeof value !== "string") {
    return { ok: false, error: "Describe the item in plain text." };
  }
  const normalised = value.trim();
  if (normalised.length > PRODUCT_DESCRIPTION_MAX_LENGTH) {
    return { ok: false, error: `Use ${PRODUCT_DESCRIPTION_MAX_LENGTH} characters or fewer.` };
  }
  if (CONTROL_CHARACTERS.test(normalised)) {
    return { ok: false, error: "Remove any unusual characters." };
  }
  return { ok: true, value: normalised };
}

/**
 * Validates a product/service payload.
 *
 * `archived` is accepted only when `allowArchive` is set (the update endpoint);
 * the create endpoint rejects it so a new item cannot arrive already archived.
 */
export function validateProductInput(
  input: unknown,
  options: { allowArchive?: boolean } = {},
): ProductValidation {
  const record = asRecord(input);
  if (!record) {
    return {
      ok: false,
      code: "invalid_input",
      message: "Send a JSON object with the item details.",
      errors: [],
    };
  }

  const allowed = options.allowArchive ? UPDATE_PRODUCT_FIELDS : CREATE_PRODUCT_FIELDS;
  const unknownKeys = Object.keys(record).filter(
    (key) => !(allowed as readonly string[]).includes(key),
  );
  if (unknownKeys.length > 0) {
    return {
      ok: false,
      code: "unsupported_field",
      message: "Only the item name, description, type, price, currency and availability can be sent.",
      errors: [],
    };
  }

  const errors: ProductFieldError[] = [];

  const name = validateName(record.name);
  if (!name.ok) errors.push({ field: "name", message: name.error });

  const description = validateDescription(record.description);
  if (!description.ok) errors.push({ field: "description", message: description.error });

  const rawType = typeof record.itemType === "string" ? record.itemType.trim().toLowerCase() : "";
  const itemType = rawType.length === 0 ? "product" : rawType;
  if (!(ITEM_TYPES as readonly string[]).includes(itemType)) {
    errors.push({ field: "itemType", message: "Choose product or service." });
  }

  const money = parseMoneyToMinorUnits(record.price ?? "");
  if (!money.ok) errors.push({ field: "price", message: money.error });

  const rawCurrency =
    typeof record.currency === "string" ? record.currency.trim().toUpperCase() : "";
  if (rawCurrency.length === 0) {
    errors.push({ field: "currency", message: "Choose a currency." });
  } else if (!CURRENCY_PATTERN.test(rawCurrency)) {
    errors.push({ field: "currency", message: "Choose a three-letter currency code." });
  }

  if (record.isAvailable !== undefined && typeof record.isAvailable !== "boolean") {
    errors.push({ field: "isAvailable", message: "Availability must be on or off." });
  }

  if (record.archived !== undefined && typeof record.archived !== "boolean") {
    errors.push({ field: "archived", message: "Archive must be on or off." });
  }

  if (!name.ok || !description.ok || !money.ok || errors.length > 0) {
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
      name: name.value,
      description: description.value,
      itemType: itemType as ItemType,
      priceMinorUnits: money.minorUnits,
      currency: rawCurrency,
      isAvailable: record.isAvailable === undefined ? true : (record.isAvailable as boolean),
      archived: record.archived === true,
    },
  };
}

/** True when a product id is worth sending to the database. */
export function isProductId(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}
