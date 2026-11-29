/**
 * M10.2C.2 — small helpers shared by the business screens.
 *
 * Kept out of the view files so the profile card, the catalogue panel and the
 * portfolio screen all read API errors the same way instead of inventing their
 * own messages.
 */

/** The input treatment used across the business screens. */
export const INPUT_CLASS =
  "w-full rounded-xl border bg-surface px-3 py-2.5 text-sm text-foreground-primary placeholder:text-foreground-muted transition-all focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent disabled:bg-surface-raised disabled:text-foreground-muted";

export interface FieldError {
  field: string;
  message: string;
}

export function formatDate(value: string | null | undefined): string | null {
  if (typeof value !== "string" || value.trim().length === 0) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

/** Reads `{ error: { fields: [{ field, message }] } }` without trusting it. */
export function readFieldErrors(payload: unknown): FieldError[] {
  if (payload === null || typeof payload !== "object") return [];
  const error = (payload as { error?: unknown }).error;
  if (error === null || typeof error !== "object") return [];
  const fields = (error as { fields?: unknown }).fields;
  if (!Array.isArray(fields)) return [];
  return fields.filter(
    (field): field is FieldError =>
      field !== null &&
      typeof field === "object" &&
      typeof (field as { field?: unknown }).field === "string" &&
      typeof (field as { message?: unknown }).message === "string",
  );
}

export function readErrorMessage(payload: unknown, fallback: string): string {
  if (payload === null || typeof payload !== "object") return fallback;
  const error = (payload as { error?: unknown }).error;
  if (error === null || typeof error !== "object") return fallback;
  const message = (error as { message?: unknown }).message;
  return typeof message === "string" && message.length > 0 ? message : fallback;
}

export function readErrorCode(payload: unknown): string | null {
  if (payload === null || typeof payload !== "object") return null;
  const error = (payload as { error?: unknown }).error;
  if (error === null || typeof error !== "object") return null;
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" ? code : null;
}

export function canManageBusiness(role: string): boolean {
  return role === "owner" || role === "admin";
}
