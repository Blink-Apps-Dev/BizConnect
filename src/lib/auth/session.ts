/**
 * M10.2B.3 — session classification.
 *
 * The application has to tell three situations apart:
 *
 *   authenticated — a signature-verified identity exists;
 *   anonymous     — the provider gave a clear "no valid session" answer;
 *   unavailable   — the provider could not be reached, or answered with
 *                   something that is not an authentication verdict.
 *
 * Collapsing the last two is the classic bug this module exists to prevent: an
 * Auth outage would otherwise look like a signed-out visitor, silently
 * redirecting a legitimate user to the login page or clearing their app state.
 *
 * Everything here is pure and structural. No Supabase type, no Next.js type,
 * no network and no logging: an auth error payload can carry tokens, so only
 * its name/code/status/message are inspected and never returned to a caller.
 */

export type SessionStatus = "authenticated" | "anonymous" | "unavailable";

export interface AuthFailureLike {
  name?: string;
  message?: string;
  status?: number;
  code?: string | null;
}

/** Error names that mean "this request has no usable session". */
const ANONYMOUS_ERROR_NAMES = new Set([
  "AuthSessionMissingError",
  "AuthInvalidJwtError",
  "AuthInvalidCredentialsError",
  "AuthRefreshTokenNotFoundError",
  "AuthTokenExpiredError",
]);

/** Provider codes that carry the same meaning. */
const ANONYMOUS_ERROR_CODES = new Set([
  "session_not_found",
  "session_expired",
  "refresh_token_not_found",
  "invalid_jwt",
  "bad_jwt",
  "jwt_expired",
  "user_not_found",
  "invalid_credentials",
  "no_authorization",
  "not_authenticated",
]);

/**
 * Last-resort textual check. Only used because some provider versions report a
 * missing session as a plain message without a stable code; the patterns are
 * narrow so an unrelated failure is not mistaken for a signed-out visitor.
 */
const ANONYMOUS_MESSAGE_PATTERN =
  /(auth session missing|session (?:not found|missing|expired)|refresh token not found|invalid jwt|bad jwt|jwt expired|token (?:has )?expired|user not found|not authenticated|no authorization)/i;

function toFailure(error: unknown): AuthFailureLike | null {
  if (error === null || error === undefined) return null;
  if (typeof error === "string") return { message: error };
  if (typeof error !== "object") return null;

  const record = error as Record<string, unknown>;
  const failure: AuthFailureLike = {};

  if (typeof record.name === "string") failure.name = record.name;
  if (typeof record.message === "string") failure.message = record.message;
  if (typeof record.status === "number") failure.status = record.status;
  if (typeof record.code === "string") failure.code = record.code;

  return failure;
}

/**
 * Classifies a provider failure.
 *
 * A `null` error means the call itself did not fail; because every caller
 * treats "no error, no user" as anonymous, that maps to `anonymous` here too.
 * Anything unrecognised is `unavailable`, which fails closed for private
 * content while never claiming the visitor is signed out.
 */
export function classifyAuthFailure(error: unknown): SessionStatus {
  if (error === null || error === undefined) return "anonymous";

  const failure = toFailure(error);
  if (!failure) return "unavailable";

  if (failure.status === 401 || failure.status === 403) return "anonymous";
  if (failure.name && ANONYMOUS_ERROR_NAMES.has(failure.name)) return "anonymous";

  const code = failure.code?.toLowerCase().trim();
  if (code && ANONYMOUS_ERROR_CODES.has(code)) return "anonymous";

  if (failure.message && ANONYMOUS_MESSAGE_PATTERN.test(failure.message)) {
    return "anonymous";
  }

  return "unavailable";
}

export interface ClaimsResultLike {
  data?: { claims?: unknown } | null;
  error?: unknown;
}

/** The verified subject of a claims payload, or null when there is none. */
export function claimsSubject(claims: unknown): string | null {
  if (claims === null || typeof claims !== "object" || Array.isArray(claims)) return null;
  const sub = (claims as Record<string, unknown>).sub;
  return typeof sub === "string" && sub.trim().length > 0 ? sub : null;
}

/**
 * Classifies the result of `auth.getClaims()`, which verifies the JWT
 * signature against the project's published keys. An error wins over a
 * partially decoded payload, so a failed verification can never be read as an
 * authenticated session.
 */
export function classifyClaimsSession(result: ClaimsResultLike | null | undefined): SessionStatus {
  if (!result) return "unavailable";
  if (result.error) return classifyAuthFailure(result.error);
  return claimsSubject(result.data?.claims) ? "authenticated" : "anonymous";
}
