/**
 * M10.2B.1 — cookie plumbing shared by the server client and middleware.
 *
 * These helpers work against small structural interfaces instead of concrete
 * Next.js types. Next's request/response cookie stores, a test double and a
 * read-only Server Component cookie store all satisfy them, which makes the
 * `getAll`/`setAll` contract testable without a browser or a running server.
 *
 * No value handled here is ever logged or persisted outside the cookie store
 * that the caller provides.
 */

export interface CookieRecord {
  name: string;
  value: string;
}

/**
 * The structural subset of cookie attributes Supabase sets. Declaring it here
 * keeps these helpers usable with `next/headers` cookies, `NextRequest`,
 * `NextResponse` and test doubles without importing Next.js types.
 */
export interface CookieSetOptions {
  path?: string;
  domain?: string;
  maxAge?: number;
  expires?: Date;
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: "lax" | "strict" | "none" | boolean;
  priority?: "low" | "medium" | "high";
}

export type CookieOptions = CookieSetOptions;

export interface CookieWrite extends CookieRecord {
  options?: CookieOptions;
}

/** Read side: `next/headers` cookies() and `NextRequest.cookies` both fit. */
export interface CookieReadStore {
  getAll(): CookieRecord[];
}

/** Write side: `NextResponse.cookies`, `NextRequest.cookies`, `cookies()`. */
export interface CookieWriteStore {
  set(name: string, value: string, options?: CookieOptions): unknown;
}

export interface HeaderWriter {
  set(name: string, value: string): unknown;
}

export interface CookieResponse {
  cookies: CookieWriteStore;
  headers: HeaderWriter;
}

/**
 * Reads every cookie the client sent. Supabase needs the complete set: the
 * auth cookies are chunked and their names depend on the project ref, so
 * filtering to "known" names here would break session restoration.
 */
export function readCookies(store: CookieReadStore): CookieRecord[] {
  return store.getAll().map(({ name, value }) => ({ name, value }));
}

export function writeCookies(store: CookieWriteStore, cookies: CookieWrite[]): void {
  for (const { name, value, options } of cookies) {
    store.set(name, value, options);
  }
}

export function applyResponseHeaders(
  target: HeaderWriter,
  headers: Record<string, string> | undefined,
): void {
  if (!headers) return;
  for (const [name, value] of Object.entries(headers)) {
    target.set(name, value);
  }
}

export interface SyncSessionCookiesOptions<TResponse extends CookieResponse> {
  /** The incoming request cookie store, mutated so Server Components see the refreshed session. */
  requestCookies: CookieWriteStore;
  /** Builds the outgoing response from the (already updated) request. */
  createResponse: () => TResponse;
  cookiesToSet: CookieWrite[];
  /** Cache headers supplied by @supabase/ssr alongside refreshed cookies. */
  headers?: Record<string, string>;
}

/**
 * The middleware contract from the Supabase SSR docs:
 *   1. put refreshed cookies on the *request* so the current render sees them,
 *   2. rebuild the response from that request,
 *   3. mirror the cookies onto the *response* so the browser stores them,
 *   4. carry the library's cache headers so a CDN cannot serve one user's
 *      session to another.
 */
export function syncSessionCookies<TResponse extends CookieResponse>(
  options: SyncSessionCookiesOptions<TResponse>,
): TResponse {
  for (const { name, value } of options.cookiesToSet) {
    options.requestCookies.set(name, value);
  }

  const response = options.createResponse();

  writeCookies(response.cookies, options.cookiesToSet);
  applyResponseHeaders(response.headers, options.headers);

  return response;
}

export interface SessionCookieChanges {
  cookies: CookieWrite[];
  headers?: Record<string, string>;
}

/**
 * Mirrors refreshed session cookies and the library's cache headers onto an
 * arbitrary response.
 *
 * `syncSessionCookies` builds the pass-through response; a middleware redirect
 * or refusal is created later and still has to carry the rotated cookies, or a
 * refresh that happened during a gated request would be lost.
 */
export function applySessionCookies<TResponse extends CookieResponse>(
  target: TResponse,
  changes: SessionCookieChanges,
): TResponse {
  writeCookies(target.cookies, changes.cookies);
  applyResponseHeaders(target.headers, changes.headers);
  return target;
}

export interface ServerCookieMethods {
  getAll: () => CookieRecord[];
  setAll: (cookies: CookieWrite[], headers?: Record<string, string>) => void;
}

export interface CreateServerCookieMethodsOptions {
  /** Optional sink for write failures; never receives cookie values. */
  onWriteError?: (error: unknown) => void;
}

/**
 * Server Component / Server Action / Route Handler adapter.
 *
 * Next.js throws when a Server Component tries to write cookies. Supabase
 * still needs `setAll` present — the middleware is what actually persists a
 * refresh — so write failures are absorbed here instead of crashing a render.
 * Nothing is logged beyond the fact that a write was refused.
 */
export function createServerCookieMethods(
  read: CookieReadStore,
  write: CookieWriteStore | null,
  options: CreateServerCookieMethodsOptions = {},
): ServerCookieMethods {
  return {
    getAll() {
      return readCookies(read);
    },
    setAll(cookies) {
      if (!write) return;
      for (const { name, value, options: cookieOptions } of cookies) {
        try {
          write.set(name, value, cookieOptions);
        } catch (error) {
          options.onWriteError?.(error);
        }
      }
    },
  };
}
