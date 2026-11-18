/**
 * M10.2B.1 — middleware session-refresh foundation.
 *
 * Middleware is the only place in a Next.js App Router app that can both read
 * the incoming session cookies and write refreshed ones back to the browser.
 * This module refreshes an existing session and propagates the rotated
 * cookies; it deliberately does **not** guard routes, redirect, or create a
 * user. The local demo keeps rendering for signed-out visitors.
 */
import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

import { inspectSupabaseConfig } from "./config";
import { syncSessionCookies, type CookieWriteStore } from "./cookies";

/** Matcher used by `src/middleware.ts`; see `./routing`. */
export { MIDDLEWARE_MATCHER } from "./routing";

/**
 * Refreshes the Supabase session for the current request and returns the
 * response that must be returned from middleware.
 *
 * When `AUTH_MODE` is `local` (the default) or the environment is incomplete,
 * this is a pass-through: no network call, no cookie writes, no change in
 * behaviour for the existing application.
 */
export async function updateSession(request: NextRequest): Promise<NextResponse> {
  let response = NextResponse.next({ request });

  const { configured, config } = inspectSupabaseConfig(process.env);
  if (!configured || !config) {
    return response;
  }

  // `NextRequest.cookies.set` accepts name/value only, so the request side is
  // adapted; attributes are applied to the response cookies instead, which is
  // what the browser actually stores.
  const requestCookies: CookieWriteStore = {
    set(name, value) {
      request.cookies.set(name, value);
    },
  };

  const supabase = createServerClient(config.url, config.publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        response = syncSessionCookies({
          requestCookies,
          createResponse: () => NextResponse.next({ request }),
          cookiesToSet,
          headers,
        });
      },
    },
  });

  try {
    // getClaims() verifies the JWT signature against the project's published
    // keys, unlike getSession() which only parses the cookie. It also triggers
    // the refresh that setAll() above persists. No claims are stored, logged
    // or trusted here — authentication guards are a later milestone.
    await supabase.auth.getClaims();
  } catch {
    // Missing session or unreachable Auth server: keep serving the app as an
    // anonymous visitor. Error payloads may contain tokens, so nothing is logged.
  }

  return response;
}
