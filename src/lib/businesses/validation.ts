/**
 * M10.2C.1 — business creation validation.
 *
 * Pure functions only: no Next.js, no Supabase, no network. The server route and
 * the creation form share these rules, so a value the browser accepts is exactly
 * the value the server accepts (and the SQL function re-checks it again).
 *
 * Field limits come from the committed schema:
 *   businesses.name            char_length(btrim(name)) between 2 and 120
 *   business_profiles.category char_length(category) <= 120
 *   business_profiles.tagline  char_length(tagline) <= 280
 *
 * The category list is a UI affordance, not a security boundary. The database
 * stores any non-empty category of at most 120 characters so adding a category
 * later is a product decision, not a migration.
 */

export const BUSINESS_NAME_MIN_LENGTH = 2;
export const BUSINESS_NAME_MAX_LENGTH = 120;
export const BUSINESS_DESCRIPTION_MAX_LENGTH = 280;
export const BUSINESS_CATEGORY_MAX_LENGTH = 120;
/** Largest JSON body the business endpoint will read, in bytes. */
export const BUSINESS_BODY_LIMIT_BYTES = 2_048;

export const BUSINESS_CATEGORIES = [
  "Retail & E-commerce",
  "Food & Beverage",
  "Professional Services",
  "Health & Wellness",
  "Creative & Design",
  "Technology & Software",
  "Education & Training",
  "Home Services",
  "Other",
] as const;

export type BusinessCategory = (typeof BUSINESS_CATEGORIES)[number];

/** The only fields a client may send. Anything else is rejected. */
export const CREATE_BUSINESS_FIELDS = ["name", "category", "description"] as const;

export interface BusinessFieldError {
  field: string;
  message: string;
}

export interface BusinessInput {
  name: string;
  category: string;
  description: string;
}

export type FieldValidation = { ok: true; value: string } | { ok: false; error: string };

export type BusinessInputValidation =
  | { ok: true; value: BusinessInput }
  | {
      ok: false;
      code: "invalid_input" | "unsupported_field";
      message: string;
      errors: BusinessFieldError[];
    };

const CONTROL_CHARACTERS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

function asRecord(input: unknown): Record<string, unknown> | null {
  if (input === null || typeof input !== "object" || Array.isArray(input)) return null;
  return input as Record<string, unknown>;
}

/** Trims and collapses whitespace so a stored name is always one clean line. */
export function normaliseBusinessText(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").replace(/\u00a0/g, " ").trim();
}

export function validateBusinessName(value: unknown): FieldValidation {
  if (typeof value !== "string") {
    return { ok: false, error: "Enter a business name." };
  }

  const normalised = normaliseBusinessText(value);

  if (normalised.length === 0) {
    return { ok: false, error: "Enter a business name." };
  }
  if (normalised.length < BUSINESS_NAME_MIN_LENGTH) {
    return {
      ok: false,
      error: `Use at least ${BUSINESS_NAME_MIN_LENGTH} characters.`,
    };
  }
  if (normalised.length > BUSINESS_NAME_MAX_LENGTH) {
    return {
      ok: false,
      error: `Use ${BUSINESS_NAME_MAX_LENGTH} characters or fewer.`,
    };
  }
  if (CONTROL_CHARACTERS.test(normalised)) {
    return { ok: false, error: "Remove any unusual characters from the name." };
  }

  return { ok: true, value: normalised };
}

/**
 * The category must be one the form offers. Unknown values are rejected rather
 * than silently stored, so the list in `BUSINESS_CATEGORIES` is the real set a
 * demo can produce.
 */
export function validateBusinessCategory(value: unknown): FieldValidation {
  if (typeof value !== "string") {
    return { ok: false, error: "Choose a category." };
  }

  const normalised = normaliseBusinessText(value);
  if (normalised.length === 0) {
    return { ok: false, error: "Choose a category." };
  }
  if (normalised.length > BUSINESS_CATEGORY_MAX_LENGTH) {
    return { ok: false, error: "That category is too long." };
  }
  if (!(BUSINESS_CATEGORIES as readonly string[]).includes(normalised)) {
    return { ok: false, error: "Choose one of the listed categories." };
  }
  if (CONTROL_CHARACTERS.test(normalised)) {
    return { ok: false, error: "Remove any unusual characters." };
  }

  return { ok: true, value: normalised };
}

/** The description is optional; it is stored as `business_profiles.tagline`. */
export function validateBusinessDescription(value: unknown): FieldValidation {
  if (value === undefined || value === null) return { ok: true, value: "" };
  if (typeof value !== "string") {
    return { ok: false, error: "Describe the business in plain text." };
  }

  const normalised = normaliseBusinessText(value);
  if (normalised.length > BUSINESS_DESCRIPTION_MAX_LENGTH) {
    return {
      ok: false,
      error: `Use ${BUSINESS_DESCRIPTION_MAX_LENGTH} characters or fewer.`,
    };
  }
  if (CONTROL_CHARACTERS.test(normalised)) {
    return { ok: false, error: "Remove any unusual characters." };
  }

  return { ok: true, value: normalised };
}

/**
 * Validates a creation payload.
 *
 * Owner, user id, business id, plan and role keys are all rejected: the create
 * function derives ownership from the verified session, and the plan limit from
 * the database. A caller cannot ask for a different owner or a higher limit.
 */
export function validateBusinessInput(input: unknown): BusinessInputValidation {
  const record = asRecord(input);
  if (!record) {
    return {
      ok: false,
      code: "invalid_input",
      message: "Send a JSON object with a business name.",
      errors: [],
    };
  }

  const unknownKeys = Object.keys(record).filter(
    (key) => !(CREATE_BUSINESS_FIELDS as readonly string[]).includes(key),
  );
  if (unknownKeys.length > 0) {
    return {
      ok: false,
      code: "unsupported_field",
      message: "Only the business name, category and description can be sent.",
      errors: [],
    };
  }

  const errors: BusinessFieldError[] = [];

  const name = validateBusinessName(record.name);
  if (!name.ok) errors.push({ field: "name", message: name.error });

  const category = validateBusinessCategory(record.category);
  if (!category.ok) errors.push({ field: "category", message: category.error });

  const description = validateBusinessDescription(record.description);
  if (!description.ok) {
    errors.push({ field: "description", message: description.error });
  }

  if (!name.ok || !category.ok || !description.ok) {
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
      category: category.value,
      description: description.value,
    },
  };
}
