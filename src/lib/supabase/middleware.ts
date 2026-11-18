/**
 * M10.2B.1/M10.2B.3 — middleware session refresh and route protection.
 *
 * Middleware is the only place in a Next.js App Router app that can both read
 * the incoming session cookies and write refreshed ones back to the browser, so
 * it owns two things:
 *
 *   1. refreshing an existing session and persisting the rotated cookies;
 *   2. enforcing the route-access policy from `src/lib/auth/guard.ts`, using a
 *      signature-verified session (`getClaims()`), never a decoded cookie.
 *
 * In `AUTH_MODE=local` (the default) this is a pure pass-through: no network
 * call, no cookie write, no redirect, and the shipped demo renders exactly as
 * before.
 *
 * Nothing here is logged and nothing from a provider error is returned to the
 * browser: an auth failure payload can contain tokens.
 */
import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

import { decideRouteAccess, isApiPath } from "../auth/guard";
import {
  classifyAuthFailure,
  classifyClaimsSession,
  type SessionStatus,
} from "../auth/session";
import { inspectSupabaseConfig } from "./config";
import {
  applySessionCookies,
  syncSessionCookies,
  type CookieWriteStore,
  type SessionCookieChanges,
} from "./cookies";

/** Matcher used by `src/middleware.ts`; see `./routing`. */
export { MIDDLEWARE_MATCHER } from "./routing";

/**
 * Refreshes any existing session and returns the response middleware must send.
 *
 * The decision is made from the verified session, so a request that arrives
 * without a valid session can never reach private content through this layer.
 */
export async function updateSession(request: NextRequest): Promise<NextResponse> {
  const { configured, config, authMode } = inspectSupabaseConfig(process.env);

  // Local demo, or an incomplete Supabase environment: behave exactly like the
  // M10.2B.1 pass-through. Nothing is gated without a usable auth provider.
  if (!configured || !config) {
    return NextResponse.next({ request });
  }

  let response = NextResponse.next({ request });
  const pending: SessionCookieChanges = { cookies: [] };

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
        pending.cookies = cookiesToSet;
        if (headers) pending.headers = headers;

        response = syncSessionCookies({
          requestCookies,
          createResponse: () => NextResponse.next({ request }),
          cookiesToSet,
          headers,
        });
      },
    },
  });

  const session = await readSessionStatus(supabase);
  const decision = decideRouteAccess({
    authMode,
    method: request.method,
    pathname: request.nextUrl.pathname,
    search: request.nextUrl.search,
    session,
  });

  switch (decision.action) {
    case "allow":
      return response;

    case "redirect": {
      const redirect = NextResponse.redirect(new URL(decision.location, request.url));
      redirect.headers.set("cache-control", "no-store, max-age=0");
      // A refresh that happened while gating must survive the redirect.
      return applySessionCookies(redirect, pending);
    }

    default:
      return applySessionCookies(denialResponse(decision, request.nextUrl.pathname), pending);
  }
}

async function readSessionStatus(client: SupabaseClient): Promise<SessionStatus> {
  try {
    const result = await client.auth.getClaims();
    return classifyClaimsSession(result);
  } catch (error) {
    // Missing session or unreachable Auth server. Only the classification is
    // used; the error itself is never logged or returned.
    return classifyAuthFailure(error);
  }
}

/**
 * Builds the refusal response.
 *
 * API requests always receive JSON. A page request receives JSON for 401
 * (an unusual, non-navigational method) and a dependency-free HTML notice for
 * 503, so an authentication outage never looks like a sign-out or a broken
 * render. No request data is interpolated into the HTML.
 */
function denialResponse(
  decision: { status: 401 | 503; code: string; message: string },
  pathname: string,
): NextResponse {
  const api = isApiPath(pathname);
  const headers: Record<string, string> = {
    "cache-control": "no-store, max-age=0",
    pragma: "no-cache",
  };

  if (decision.status === 503) headers["retry-after"] = "30";

  if (api || decision.status === 401) {
    return new NextResponse(
      JSON.stringify({ error: { code: decision.code, message: decision.message } }),
      {
        status: decision.status,
        headers: { ...headers, "content-type": "application/json; charset=utf-8" },
      },
    );
  }

  return new NextResponse(UNAVAILABLE_PAGE, {
    status: 503,
    headers: { ...headers, "content-type": "text/html; charset=utf-8" },
  });
}

const UNAVAILABLE_PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Session check unavailable — BizConnect</title>
<style>
  body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#F8FAFC;color:#0F172A;font-family:system-ui,-apple-system,"Segoe UI",sans-serif}
  main{max-width:32rem;padding:2rem;background:#fff;border:1px solid #E2E8F0;border-radius:1rem;box-shadow:0 10px 30px rgba(15,23,42,.06)}
  h1{margin:0 0 .5rem;font-size:1.25rem}
  p{margin:0 0 1rem;color:#475569;font-size:.95rem;line-height:1.5}
  a{display:inline-block;padding:.6rem 1rem;border-radius:.6rem;background:#4F46E5;color:#fff;text-decoration:none;font-weight:600;font-size:.9rem}
</style>
</head>
<body>
<main>
  <h1>We could not verify your session</h1>
  <p>BizConnect cannot reach the authentication service right now. You have not been signed out and nothing was changed.</p>
  <p>Please try again in a moment.</p>
  <a href="">Try again</a>
</main>
</body>
</html>`;
