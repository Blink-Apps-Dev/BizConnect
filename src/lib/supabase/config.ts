/**
 * M10.2B.1 — Supabase environment configuration.
 *
 * Everything here is pure: it reads a plain environment map and returns
 * plain data. That keeps the rules testable without Next.js, without a
 * network and without ever touching a real credential.
 *
 * Only public, browser-safe values belong in this module. The publishable
 * key is validated defensively: a service-role key or a secret key is
 * rejected rather than accepted, so a misconfigured environment fails loudly
 * instead of silently granting elevated access to a server client.
 */

export type AuthMode = "local" | "supabase";
export type EnvLike = Record<string, string | undefined>;

export const AUTH_MODE_ENV = "AUTH_MODE";
export const SUPABASE_URL_ENV = "NEXT_PUBLIC_SUPABASE_URL";
export const SUPABASE_PUBLISHABLE_KEY_ENV = "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY";

export const LOCAL_AUTH_MODE: AuthMode = "local";
export const SUPABASE_AUTH_MODE: AuthMode = "supabase";
export const DEFAULT_AUTH_MODE: AuthMode = LOCAL_AUTH_MODE;

export type ConfigIssueReason = "missing" | "invalid" | "unsafe";

export interface ConfigIssue {
  variable: string;
  reason: ConfigIssueReason;
}

export interface SupabaseConfig {
  authMode: AuthMode;
  url: string;
  publishableKey: string;
}

export interface SupabaseConfigResult {
  authMode: AuthMode;
  /** True only when `AUTH_MODE=supabase` and both variables are valid. */
  configured: boolean;
  config: SupabaseConfig | null;
  issues: ConfigIssue[];
}

/**
 * Raised when server code needs a Supabase client but the environment is not
 * usable. The message lists variable *names* only — never values.
 */
export class SupabaseConfigError extends Error {
  readonly variables: string[];
  readonly issues: ConfigIssue[];

  constructor(issues: ConfigIssue[]) {
    const variables = uniqueSorted(issues.map((issue) => issue.variable));
    super(
      variables.length > 0
        ? `Supabase is not configured. Set ${variables.join(", ")} (see .env.example).`
        : "Supabase is not configured.",
    );
    this.name = "SupabaseConfigError";
    this.variables = variables;
    this.issues = issues;
  }
}

function uniqueSorted(values: string[]): string[] {
  return Array.from(new Set(values)).sort();
}

function readEnv(env: EnvLike, key: string): string {
  const raw = env[key];
  return typeof raw === "string" ? raw.trim() : "";
}

/**
 * `AUTH_MODE` is intentionally forgiving: anything that is not an explicit
 * `supabase` keeps the shipped local demo running unchanged.
 */
export function parseAuthMode(value: string | undefined): AuthMode {
  return typeof value === "string" && value.trim().toLowerCase() === SUPABASE_AUTH_MODE
    ? SUPABASE_AUTH_MODE
    : LOCAL_AUTH_MODE;
}

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

/** Decodes base64url without Node's Buffer so this module stays edge-safe. */
function decodeBase64Url(segment: string): string {
  const normalized = segment.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return new TextDecoder().decode(bytes);
}

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  const parts = token.split(".");
  if (parts.length !== 3 || !parts[1]) return null;

  try {
    const parsed: unknown = JSON.parse(decodeBase64Url(parts[1]));
    return parsed !== null && typeof parsed === "object"
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/**
 * Rejects keys that must never reach a client bundle or a middleware
 * process: Supabase secret keys, personal access tokens and JWTs carrying
 * the `service_role` claim.
 */
export function isUnsafeSupabaseKey(key: string): boolean {
  const trimmed = key.trim();
  if (trimmed.length === 0) return false;
  if (trimmed.startsWith("sb_secret_")) return true;
  if (/^sbp_/i.test(trimmed)) return true;
  if (/service_role/i.test(trimmed)) return true;

  const payload = decodeJwtPayload(trimmed);
  return payload !== null && payload.role === "service_role";
}

export function inspectSupabaseConfig(env: EnvLike): SupabaseConfigResult {
  const authMode = parseAuthMode(env[AUTH_MODE_ENV]);

  if (authMode !== SUPABASE_AUTH_MODE) {
    return { authMode, configured: false, config: null, issues: [] };
  }

  const url = readEnv(env, SUPABASE_URL_ENV);
  const publishableKey = readEnv(env, SUPABASE_PUBLISHABLE_KEY_ENV);
  const issues: ConfigIssue[] = [];

  if (url.length === 0) {
    issues.push({ variable: SUPABASE_URL_ENV, reason: "missing" });
  } else if (!isValidHttpUrl(url)) {
    issues.push({ variable: SUPABASE_URL_ENV, reason: "invalid" });
  }

  if (publishableKey.length === 0) {
    issues.push({ variable: SUPABASE_PUBLISHABLE_KEY_ENV, reason: "missing" });
  } else if (isUnsafeSupabaseKey(publishableKey)) {
    issues.push({ variable: SUPABASE_PUBLISHABLE_KEY_ENV, reason: "unsafe" });
  }

  if (issues.length > 0) {
    return { authMode, configured: false, config: null, issues };
  }

  return {
    authMode,
    configured: true,
    config: { authMode, url, publishableKey },
    issues,
  };
}

/** True when the environment asks for real Supabase auth and is usable. */
export function isSupabaseAuthEnabled(env: EnvLike): boolean {
  return inspectSupabaseConfig(env).configured;
}

/**
 * Server-only accessor. Throws `SupabaseConfigError` when the environment is
 * incomplete or unsafe, so missing configuration is never silently ignored
 * and never produces a half-configured authenticated client.
 */
export function requireSupabaseConfig(env: EnvLike): SupabaseConfig {
  const result = inspectSupabaseConfig(env);
  if (result.authMode !== SUPABASE_AUTH_MODE) {
    throw new SupabaseConfigError([
      { variable: AUTH_MODE_ENV, reason: "invalid" },
    ]);
  }
  if (!result.config) {
    throw new SupabaseConfigError(result.issues);
  }
  return result.config;
}
