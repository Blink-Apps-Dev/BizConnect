/**
 * M10.2B.2 — authentication operations.
 *
 * The functions here depend on a small structural `AuthClient` interface rather
 * than on `SupabaseClient`, so the complete signup/login/logout/profile flow
 * can be exercised with a fake client and no network. `client-adapter.ts` is
 * the only place that touches the real Supabase client.
 *
 * Every result is a small discriminated union. Raw provider errors are never
 * returned to callers: their message, status and code are inspected only to
 * choose a safe outcome. Callers therefore cannot accidentally serialise a
 * provider payload that happens to contain tokens.
 */

import { classifyAuthFailure } from "./session";

export interface ProfileRow {
  user_id: string;
  display_name: string | null;
  handle: string | null;
  locale: string | null;
  /** Set by the database; used for the read-only "member since" line. */
  created_at?: string | null;
  updated_at?: string | null;
}

export interface AuthUser {
  id: string;
  email?: string | null;
  email_confirmed_at?: string | null;
  identities?: unknown[] | null;
  user_metadata?: Record<string, unknown> | null;
}

export interface AuthErrorLike {
  name?: string;
  message?: string;
  status?: number;
  code?: string | null;
}

export interface AuthResult<T> {
  data: T;
  error: AuthErrorLike | null;
}

export interface AuthUserSummary {
  id: string;
  email: string | null;
  displayName: string | null;
}

export interface SignUpInput {
  email: string;
  password: string;
}

export interface AuthClient {
  signUp(input: {
    email: string;
    password: string;
    options?: { data?: Record<string, unknown> };
  }): Promise<AuthResult<{ user: AuthUser | null; session: unknown | null }>>;
  signInWithPassword(input: {
    email: string;
    password: string;
  }): Promise<AuthResult<{ user: AuthUser | null; session: unknown | null }>>;
  signOut(): Promise<{ error: AuthErrorLike | null }>;
  getUser(): Promise<AuthResult<{ user: AuthUser | null }>>;
  getProfile(userId: string): Promise<{ data: ProfileRow | null; error: AuthErrorLike | null }>;
  /** Idempotent, server-authorized backfill for a missing profile row. */
  ensureProfile(): Promise<{ error: AuthErrorLike | null }>;
}

export type SignUpOutcome =
  | { kind: "signed_in"; user: AuthUserSummary }
  | { kind: "confirmation_required" }
  | { kind: "rate_limited" }
  | { kind: "unavailable" };

export type SignInOutcome =
  | { kind: "signed_in"; user: AuthUserSummary }
  | { kind: "invalid_credentials" }
  | { kind: "rate_limited" }
  | { kind: "unavailable" };

export type SignOutOutcome = { kind: "signed_out" } | { kind: "unavailable" };

/**
 * Result of resolving the current identity. The three cases are kept apart so a
 * caller can answer 200, 401 and 503 respectively: a provider outage must never
 * be reported as a signed-out visitor.
 */
export type VerifiedUserOutcome =
  | { kind: "authenticated"; user: AuthUserSummary; profile: ProfileRow | null }
  | { kind: "unauthenticated" }
  | { kind: "unavailable" };

function isRateLimited(error: AuthErrorLike | null): boolean {
  if (!error) return false;
  return (
    error.status === 429 ||
    error.code === "over_email_send_rate_limit" ||
    error.code === "over_request_rate_limit" ||
    error.code === "rate_limit_exceeded"
  );
}

function isExistingAccount(error: AuthErrorLike | null): boolean {
  if (!error) return false;
  return (
    error.code === "user_already_exists" ||
    error.code === "email_exists" ||
    /already (registered|exists)/i.test(error.message ?? "")
  );
}

export function userSummary(user: AuthUser): AuthUserSummary {
  const email = typeof user.email === "string" && user.email.trim().length > 0
    ? user.email.trim()
    : null;
  const metadataName = user.user_metadata?.display_name;
  const displayName = typeof metadataName === "string" && metadataName.trim().length > 0
    ? metadataName.trim()
    : null;

  return { id: user.id, email, displayName };
}

/**
 * Creates an account.
 *
 * A returning email is reported exactly like a new account that needs email
 * confirmation, so the endpoint cannot be used to enumerate registered
 * addresses. When the project has confirmations disabled, Supabase answers a
 * duplicate with `user_already_exists`; that is mapped to the same generic
 * outcome for the same reason.
 */
export async function signUpWithPassword(
  client: AuthClient,
  input: SignUpInput,
): Promise<SignUpOutcome> {
  let result: Awaited<ReturnType<AuthClient["signUp"]>>;
  try {
    result = await client.signUp({
      email: input.email,
      password: input.password,
      options: { data: { display_name: input.email.split("@")[0] ?? "" } },
    });
  } catch {
    return { kind: "unavailable" };
  }

  if (result.error) {
    if (isRateLimited(result.error)) return { kind: "rate_limited" };
    if (isExistingAccount(result.error)) return { kind: "confirmation_required" };
    return { kind: "unavailable" };
  }

  // No session means the project requires email confirmation (or the address
  // already exists and Supabase returned an obfuscated user with no session).
  if (result.data.session && result.data.user) {
    // Best-effort backfill; the auth.users trigger is the primary mechanism.
    try {
      await client.ensureProfile();
    } catch {
      /* handled on the next /api/me request */
    }
    return { kind: "signed_in", user: userSummary(result.data.user) };
  }

  return { kind: "confirmation_required" };
}

/**
 * Signs in with email and password. Every credential failure collapses to one
 * generic outcome, so a caller cannot learn whether an address exists.
 */
export async function signInWithPassword(
  client: AuthClient,
  input: SignUpInput,
): Promise<SignInOutcome> {
  let result: Awaited<ReturnType<AuthClient["signInWithPassword"]>>;
  try {
    result = await client.signInWithPassword({
      email: input.email,
      password: input.password,
    });
  } catch {
    return { kind: "unavailable" };
  }

  if (result.error) {
    if (isRateLimited(result.error)) return { kind: "rate_limited" };
    return { kind: "invalid_credentials" };
  }

  if (!result.data.user) return { kind: "invalid_credentials" };
  return { kind: "signed_in", user: userSummary(result.data.user) };
}

export async function signOutSession(client: AuthClient): Promise<SignOutOutcome> {
  try {
    const { error } = await client.signOut();
    if (error) return { kind: "unavailable" };
    return { kind: "signed_out" };
  } catch {
    return { kind: "unavailable" };
  }
}

/**
 * Reads the profile for a verified user, backfilling it through the
 * idempotent database function when it is missing (for example a user created
 * before the trigger existed, or a failed first insert).
 */
export async function loadOrCreateProfile(
  client: AuthClient,
  userId: string,
): Promise<ProfileRow | null> {
  try {
    const first = await client.getProfile(userId);
    if (first.error) return null;
    if (first.data) return first.data;
  } catch {
    return null;
  }

  try {
    const created = await client.ensureProfile();
    if (created.error) return null;
    const second = await client.getProfile(userId);
    return second.error ? null : second.data;
  } catch {
    return null;
  }
}

/**
 * Resolves the signed-in user from the server-verified Auth identity. The
 * client-supplied cookie is never trusted on its own: `getUser()` validates
 * the token against Supabase Auth on every call.
 *
 * A clear "no session" answer becomes `unauthenticated`; anything the provider
 * could not answer (network failure, 5xx, rate limit) becomes `unavailable` so
 * the caller can keep the visitor's session state instead of signing them out.
 */
export async function getVerifiedUser(client: AuthClient): Promise<VerifiedUserOutcome> {
  let result: Awaited<ReturnType<AuthClient["getUser"]>>;
  try {
    result = await client.getUser();
  } catch (error) {
    return fromAuthFailure(error);
  }

  if (result.error) return fromAuthFailure(result.error);
  if (!result.data.user) return { kind: "unauthenticated" };

  const user = userSummary(result.data.user);
  // A profile read failure must not invalidate an otherwise verified session;
  // the neutral summary is still accurate.
  const profile = await loadOrCreateProfile(client, result.data.user.id);

  return {
    kind: "authenticated",
    user: {
      ...user,
      displayName: profile?.display_name || user.displayName,
    },
    profile,
  };
}

function fromAuthFailure(error: unknown): VerifiedUserOutcome {
  return classifyAuthFailure(error) === "anonymous"
    ? { kind: "unauthenticated" }
    : { kind: "unavailable" };
}
