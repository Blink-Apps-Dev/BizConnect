/**
 * M10.2B.2 — credential validation.
 *
 * Pure functions only: no Next.js, no Supabase, no network. Route handlers and
 * the client form share the same rules, so a payload that the browser accepts
 * is exactly the payload the server accepts.
 *
 * Passwords are never trimmed, normalised or echoed anywhere. Only the email
 * address is normalised, because Supabase stores and compares it
 * case-insensitively.
 */

export const EMAIL_MAX_LENGTH = 254;
export const PASSWORD_MIN_LENGTH = 8;
/** Upper bound only to cap request size; no composition rules are imposed. */
export const PASSWORD_MAX_LENGTH = 128;
/** Largest JSON body an auth endpoint will read, in bytes. */
export const AUTH_BODY_LIMIT_BYTES = 4_096;

export type AuthField = "email" | "password";

export interface AuthFieldError {
  field: AuthField;
  message: string;
}

export type CredentialValidation =
  | { ok: true; value: { email: string; password: string } }
  | { ok: false; errors: AuthFieldError[] };

const EMAIL_PATTERN = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/;
// Control characters are never valid in an address and confuse logging.
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;

/** Trim and lower-case an untrusted value; non-strings become an empty string. */
export function normaliseEmail(value: unknown): string {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

export function isValidEmail(value: string): boolean {
  if (value.length === 0 || value.length > EMAIL_MAX_LENGTH) return false;
  if (CONTROL_CHARACTERS.test(value)) return false;
  return EMAIL_PATTERN.test(value);
}

export function isValidPassword(value: string): boolean {
  return value.length >= PASSWORD_MIN_LENGTH && value.length <= PASSWORD_MAX_LENGTH;
}

function asRecord(input: unknown): Record<string, unknown> | null {
  if (input === null || typeof input !== "object" || Array.isArray(input)) return null;
  return input as Record<string, unknown>;
}

/**
 * Validates a login or signup payload. Both endpoints accept the same shape;
 * signup and login deliberately share one policy so a password that can be
 * created can always be used to sign in.
 */
export function validateCredentials(input: unknown): CredentialValidation {
  const record = asRecord(input);
  const email = normaliseEmail(record?.email);
  const password = typeof record?.password === "string" ? record.password : "";
  const errors: AuthFieldError[] = [];

  if (!isValidEmail(email)) {
    errors.push({ field: "email", message: "Enter a valid email address." });
  }

  if (password.length < PASSWORD_MIN_LENGTH) {
    errors.push({
      field: "password",
      message: `Use at least ${PASSWORD_MIN_LENGTH} characters.`,
    });
  } else if (password.length > PASSWORD_MAX_LENGTH) {
    errors.push({
      field: "password",
      message: `Use ${PASSWORD_MAX_LENGTH} characters or fewer.`,
    });
  }

  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, value: { email, password } };
}

/**
 * A neutral starting display name derived from the email local part. It is
 * never treated as unique or as an identity; the database trigger uses the
 * same rule when metadata is absent.
 */
export function deriveDisplayName(email: string): string {
  const localPart = normaliseEmail(email).split("@")[0] ?? "";
  // Drop a plus-tag before sanitising so "jane+shop@example.com" becomes "jane".
  return localPart.split("+")[0].replace(/[^a-z0-9._-]/gi, "").slice(0, 120);
}
