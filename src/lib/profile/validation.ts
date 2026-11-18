/**
 * M10.2B.4 — personal-profile validation.
 *
 * Pure functions only: no Next.js, no Supabase, no network. The server route and
 * the settings form share these rules, so a value the browser accepts is exactly
 * the value the server accepts.
 *
 * The editable-field allow-list is deliberate. `user_profiles` also has
 * `avatar_url`, `handle` and `locale`, but this milestone exposes only the
 * display name: avatars need a secure storage design, and `handle` needs its own
 * uniqueness and availability flow. Unknown keys are rejected rather than
 * silently dropped, so a mass-assignment attempt is visible instead of ignored.
 */

export const DISPLAY_NAME_MAX_LENGTH = 120;
/** Largest JSON body the profile endpoint will read, in bytes. */
export const PROFILE_BODY_LIMIT_BYTES = 1_024;
/** The only fields a client may change. Mirrors the database update grant. */
export const EDITABLE_PROFILE_FIELDS = ["displayName"] as const;

export interface ProfileFieldError {
  field: string;
  message: string;
}

export type DisplayNameValidation =
  | { ok: true; value: string }
  | { ok: false; errors: ProfileFieldError[] };

export type ProfileUpdateValidation =
  | { ok: true; value: { displayName: string } }
  | {
      ok: false;
      code: "invalid_input" | "unsupported_field";
      message: string;
      errors: ProfileFieldError[];
    };

const CONTROL_CHARACTERS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

function asRecord(input: unknown): Record<string, unknown> | null {
  if (input === null || typeof input !== "object" || Array.isArray(input)) return null;
  return input as Record<string, unknown>;
}

/**
 * Trims the value and collapses runs of whitespace (including newlines and
 * tabs) into single spaces, so a display name is always one clean line.
 */
export function normaliseDisplayName(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").replace(/\u00a0/g, " ").trim();
}

export function validateDisplayName(value: unknown): DisplayNameValidation {
  const normalised = normaliseDisplayName(value);
  const errors: ProfileFieldError[] = [];

  if (typeof value !== "string") {
    errors.push({ field: "displayName", message: "Enter a display name." });
  } else if (normalised.length === 0) {
    errors.push({ field: "displayName", message: "Display name cannot be empty." });
  } else if (normalised.length > DISPLAY_NAME_MAX_LENGTH) {
    errors.push({
      field: "displayName",
      message: `Use ${DISPLAY_NAME_MAX_LENGTH} characters or fewer.`,
    });
  } else if (CONTROL_CHARACTERS.test(normalised)) {
    errors.push({
      field: "displayName",
      message: "Remove any unusual characters from your display name.",
    });
  }

  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, value: normalised };
}

/**
 * Validates a profile update payload.
 *
 * Identity fields (`userId`, `user_id`, `email`, `id`), role flags and any other
 * key are rejected. The server never reads a user id from this body: the target
 * row always comes from the verified session.
 */
export function validateProfileUpdate(input: unknown): ProfileUpdateValidation {
  const record = asRecord(input);
  if (!record) {
    return {
      ok: false,
      code: "invalid_input",
      message: "Send a JSON object with a displayName field.",
      errors: [],
    };
  }

  const unknownKeys = Object.keys(record).filter(
    (key) => !(EDITABLE_PROFILE_FIELDS as readonly string[]).includes(key),
  );
  if (unknownKeys.length > 0) {
    return {
      ok: false,
      code: "unsupported_field",
      message: "Only your display name can be changed here.",
      errors: [],
    };
  }

  if (!Object.prototype.hasOwnProperty.call(record, "displayName")) {
    return {
      ok: false,
      code: "invalid_input",
      message: "Enter a display name.",
      errors: [{ field: "displayName", message: "Enter a display name." }],
    };
  }

  const name = validateDisplayName(record.displayName);
  if (!name.ok) {
    return {
      ok: false,
      code: "invalid_input",
      message: "Check the highlighted field.",
      errors: name.errors,
    };
  }

  return { ok: true, value: { displayName: name.value } };
}
