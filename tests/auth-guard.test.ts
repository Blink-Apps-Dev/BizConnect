/**
 * M10.2B.3 — session classification, route protection and the sign-in path.
 *
 * Everything here runs with no Supabase project: the middleware decision is a
 * pure function, local and configuration-failure middleware branches execute
 * without constructing a provider client, and the remaining middleware wiring
 * is asserted structurally. Session-refresh propagation is covered by the
 * M10.2B.1 suite and by the cookie helper tested below.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";

import {
  claimsSubject,
  classifyAuthFailure,
  classifyClaimsSession,
  type SessionStatus,
} from "../src/lib/auth/session";
import {
  LOGIN_PATH,
  MAX_NEXT_LENGTH,
  buildLoginLocation,
  decideRouteAccess,
  isProtectedPath,
  isPublicPath,
  isPublicEnquiryPost,
  normalisePathname,
  readNextParam,
  safeNextPath,
  type RouteAccessDecision,
} from "../src/lib/auth/guard";
import {
  handleMe,
  handleLogin,
  type AuthEndpointDeps,
} from "../src/lib/auth/endpoints";
import type { AuthClient, AuthUser } from "../src/lib/auth/service";
import {
  applySessionCookies,
  type CookieResponse,
  type CookieSetOptions,
  type HeaderWriter,
  type CookieWriteStore,
} from "../src/lib/supabase/cookies";
import { updateSession } from "../src/lib/supabase/middleware";

const REPO_ROOT = path.resolve(__dirname, "..", "..");
const ORIGIN = "https://bizconnect.test";
const PASSWORD = "correct-horse-9";
const SUPABASE_ENV = {
  AUTH_MODE: "supabase",
  NEXT_PUBLIC_SUPABASE_URL: "https://example-project.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_placeholder_for_tests",
};

function readSource(relative: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relative), "utf8");
}

function exists(relative: string): boolean {
  return fs.existsSync(path.join(REPO_ROOT, relative));
}

function decide(
  overrides: Partial<{
    authMode: "local" | "supabase";
    method: string;
    pathname: string;
    search: string;
    session: SessionStatus;
  }> = {},
): RouteAccessDecision {
  return decideRouteAccess({
    authMode: overrides.authMode ?? "supabase",
    method: overrides.method ?? "GET",
    pathname: overrides.pathname ?? "/",
    search: overrides.search ?? "",
    session: overrides.session ?? "anonymous",
  });
}

const AUTH_ENV_KEYS = [
  "AUTH_MODE",
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
] as const;

async function withAuthEnv<T>(
  values: Partial<Record<(typeof AUTH_ENV_KEYS)[number], string>>,
  run: () => Promise<T>,
): Promise<T> {
  const previous = AUTH_ENV_KEYS.map((key) => [key, process.env[key]] as const);
  for (const key of AUTH_ENV_KEYS) {
    const value = values[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  try {
    return await run();
  } finally {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

function expectRedirect(decision: RouteAccessDecision): string {
  assert.equal(decision.action, "redirect");
  return decision.action === "redirect" ? decision.location : "";
}

/* ------------------------------------------------------------------ */
/* Session classification                                              */
/* ------------------------------------------------------------------ */

describe("M10.2B.3 session classification", () => {
  it("treats a missing session as anonymous, not as an outage", () => {
    assert.equal(
      classifyAuthFailure({ name: "AuthSessionMissingError", message: "Auth session missing!" }),
      "anonymous",
    );
    assert.equal(classifyAuthFailure({ name: "AuthInvalidJwtError", message: "invalid JWT" }), "anonymous");
    assert.equal(classifyAuthFailure({ status: 401, message: "Request had invalid authentication" }), "anonymous");
    assert.equal(classifyAuthFailure({ status: 403 }), "anonymous");
  });

  it("treats provider session codes and expired tokens as anonymous", () => {
    for (const code of [
      "session_not_found",
      "session_expired",
      "refresh_token_not_found",
      "invalid_jwt",
      "bad_jwt",
      "jwt_expired",
      "user_not_found",
    ]) {
      assert.equal(classifyAuthFailure({ code }), "anonymous", code);
    }

    assert.equal(
      classifyAuthFailure({ message: "refresh token not found" }),
      "anonymous",
    );
  });

  it("treats an unreachable or confused provider as unavailable", () => {
    assert.equal(classifyAuthFailure({ name: "AuthRetryableFetchError", message: "Failed to fetch" }), "unavailable");
    assert.equal(classifyAuthFailure({ name: "TypeError", message: "fetch failed" }), "unavailable");
    assert.equal(classifyAuthFailure({ status: 500, message: "database error" }), "unavailable");
    assert.equal(classifyAuthFailure({ status: 429, message: "rate limit" }), "unavailable");
    assert.equal(classifyAuthFailure(new Error("socket hang up")), "unavailable");
    assert.equal(classifyAuthFailure({}), "unavailable");
  });

  it("treats a null error as anonymous because no user was produced", () => {
    assert.equal(classifyAuthFailure(null), "anonymous");
    assert.equal(classifyAuthFailure(undefined), "anonymous");
  });

  it("reads only a non-empty string subject from verified claims", () => {
    assert.equal(claimsSubject({ sub: "user-1" }), "user-1");
    assert.equal(claimsSubject({ sub: "   " }), null);
    assert.equal(claimsSubject({ sub: 42 }), null);
    assert.equal(claimsSubject(null), null);
    assert.equal(claimsSubject([{ sub: "user-1" }]), null);
    assert.equal(claimsSubject("user-1"), null);
  });

  it("uses the verified subject, and lets an error override a decoded payload", () => {
    assert.equal(
      classifyClaimsSession({ data: { claims: { sub: "user-1" } }, error: null }),
      "authenticated",
    );
    assert.equal(classifyClaimsSession({ data: null, error: null }), "anonymous");
    assert.equal(classifyClaimsSession({ data: { claims: null }, error: null }), "anonymous");
    assert.equal(
      classifyClaimsSession({
        data: { claims: { sub: "user-1" } },
        error: { name: "AuthRetryableFetchError", message: "fetch failed" },
      }),
      "unavailable",
    );
    assert.equal(classifyClaimsSession(null), "unavailable");
    assert.equal(classifyClaimsSession(undefined), "unavailable");
  });
});

/* ------------------------------------------------------------------ */
/* Path policy                                                         */
/* ------------------------------------------------------------------ */

describe("M10.2B.3 route classification", () => {
  it("normalises path spellings before matching", () => {
    assert.equal(normalisePathname("/"), "/");
    assert.equal(normalisePathname(""), "/");
    assert.equal(normalisePathname("/login/"), "/login");
    assert.equal(normalisePathname("login"), "/login");
    assert.equal(normalisePathname("/feed?tab=leads"), "/feed");
    assert.equal(normalisePathname("/feed#top"), "/feed");
    assert.equal(normalisePathname("/api/auth/login/"), "/api/auth/login");
  });

  it("keeps authentication entry points public", () => {
    for (const pathname of [
      "/login",
      "/login/",
      "/api/auth",
      "/api/auth/login",
      "/api/auth/signup",
      "/api/auth/logout",
      "/api/me",
    ]) {
      assert.equal(isPublicPath(pathname), true, pathname);
      assert.equal(isProtectedPath(pathname), false, pathname);
    }
  });

  it("opens only the exact enquiry submission path to anonymous POSTs", () => {
    for (const pathname of ["/api/enquiries", "/api/enquiries/", "api/enquiries?source=page"]) {
      assert.equal(isPublicPath(pathname), false, pathname);
      assert.equal(isPublicEnquiryPost(pathname, "post"), true, pathname);
      assert.deepEqual(decide({ method: "POST", pathname }), { action: "allow" });
    }

    for (const pathname of [
      "/api/enquiries/11111111-1111-1111-1111-111111111111/reply",
      "/api/enquiries/11111111-1111-1111-1111-111111111111/status",
      "/api/enquiry",
      "/api/enquiries-archive",
      "/api/account",
    ]) {
      assert.equal(isPublicEnquiryPost(pathname, "POST"), false, pathname);
      assert.equal(decide({ method: "POST", pathname }).action, "deny", pathname);
    }

    for (const method of ["GET", "HEAD", "PUT", "PATCH", "DELETE", "OPTIONS"]) {
      assert.equal(isPublicEnquiryPost("/api/enquiries", method), false, method);
      assert.equal(decide({ method, pathname: "/api/enquiries" }).action, "deny", method);
    }
  });

  it("treats application pages and future APIs as private", () => {
    for (const pathname of [
      "/",
      "/feed",
      "/inbox",
      "/marketplace/item-1",
      "/profile",
      "/api/account",
      "/api/workspace/conversations",
    ]) {
      assert.equal(isProtectedPath(pathname), true, pathname);
      assert.equal(isPublicPath(pathname), false, pathname);
    }
  });

  it("never gates anything while AUTH_MODE=local", () => {
    for (const pathname of ["/", "/feed", "/api/account"]) {
      for (const session of ["anonymous", "unavailable", "authenticated"] as SessionStatus[]) {
        assert.deepEqual(
          decide({ authMode: "local", pathname, session }),
          { action: "allow" },
          `${pathname} ${session}`,
        );
      }
    }
  });
});

/* ------------------------------------------------------------------ */
/* Access decisions                                                    */
/* ------------------------------------------------------------------ */

describe("M10.2B.3 page access", () => {
  it("sends an unauthenticated visitor to the sign-in page", () => {
    assert.equal(expectRedirect(decide({ pathname: "/" })), LOGIN_PATH);
    assert.equal(
      expectRedirect(decide({ pathname: "/feed", search: "?tab=leads" })),
      "/login?next=%2Ffeed%3Ftab%3Dleads",
    );
  });

  it("redirects HEAD as well as GET", () => {
    assert.equal(decide({ method: "HEAD", pathname: "/" }).action, "redirect");
  });

  it("refuses a non-navigational method on a protected page instead of redirecting it", () => {
    const decision = decide({ method: "POST", pathname: "/" });
    assert.equal(decision.action, "deny");
    if (decision.action !== "deny") return;
    assert.equal(decision.status, 401);
    assert.equal(decision.code, "unauthenticated");
    assert.equal(decision.api, false);
  });

  it("allows a verified visitor into a protected page", () => {
    assert.deepEqual(decide({ pathname: "/", session: "authenticated" }), { action: "allow" });
    assert.deepEqual(decide({ pathname: "/feed", session: "authenticated" }), { action: "allow" });
  });

  it("keeps public pages and APIs reachable without a session", () => {
    for (const pathname of ["/login", "/api/auth/login", "/api/auth/signup", "/api/auth/logout", "/api/me"]) {
      assert.deepEqual(decide({ pathname }), { action: "allow" }, pathname);
    }
  });

  it("answers 503, never a sign-out, when the provider is unavailable", () => {
    const page = decide({ pathname: "/", session: "unavailable" });
    assert.equal(page.action, "deny");
    if (page.action === "deny") {
      assert.equal(page.status, 503);
      assert.equal(page.code, "auth_unavailable");
      assert.equal(page.api, false);
      assert.doesNotMatch(page.message, /signed out|sign in again/i);
    }

    const api = decide({ pathname: "/api/account", session: "unavailable" });
    assert.equal(api.action, "deny");
    if (api.action === "deny") {
      assert.equal(api.status, 503);
      assert.equal(api.api, true);
    }
  });

  it("denies a protected API request with 401 and a non-sensitive body", () => {
    const decision = decide({ pathname: "/api/account" });
    assert.equal(decision.action, "deny");
    if (decision.action !== "deny") return;

    assert.equal(decision.status, 401);
    assert.equal(decision.api, true);
    assert.equal(decision.message, "Sign in to continue.");
    assert.doesNotMatch(decision.message, /token|email|password/i);
  });

  it("returns an authenticated visitor from the sign-in page to a validated target", () => {
    assert.equal(expectRedirect(decide({ pathname: "/login", session: "authenticated" })), "/");
    assert.equal(
      expectRedirect(decide({ pathname: "/login", search: "?next=%2Ffeed", session: "authenticated" })),
      "/feed",
    );
    assert.equal(
      expectRedirect(decide({ pathname: "/login", search: "?next=https%3A%2F%2Fevil.example", session: "authenticated" })),
      "/",
    );
  });
});

/* ------------------------------------------------------------------ */
/* Redirect safety                                                     */
/* ------------------------------------------------------------------ */

describe("M10.2B.3 redirect safety", () => {
  it("accepts internal page paths with a query and fragment", () => {
    for (const target of ["/", "/feed", "/feed?tab=leads", "/marketplace/item-1?x=1#top"]) {
      assert.equal(safeNextPath(target), target, target);
    }
  });

  it("collapses every unsafe destination to the root", () => {
    const unsafe: unknown[] = [
      "https://evil.example/steal",
      "//evil.example",
      "///evil.example",
      "\\evil.example",
      "/\\evil.example",
      "\\\\evil.example",
      "javascript:alert(1)",
      "data:text/html,hi",
      "/login",
      "/login?next=/feed",
      "/api/auth/logout",
      "/api/me",
      "/api/account",
      "",
      "   ",
      null,
      undefined,
      42,
      ["/feed"],
      { next: "/feed" },
      "/feed\nLocation: https://evil.example",
      `/${"a".repeat(MAX_NEXT_LENGTH)}`,
    ];

    for (const target of unsafe) {
      assert.equal(safeNextPath(target), "/", String(target));
    }
  });

  it("collapses a path that normalises to a protocol-relative URL", () => {
    assert.equal(safeNextPath("/..//evil.example"), "/");
  });

  it("builds an encoded sign-in location and omits a default target", () => {
    assert.equal(buildLoginLocation("/"), "/login");
    assert.equal(buildLoginLocation("/login"), "/login");
    assert.equal(buildLoginLocation("https://evil.example"), "/login");
    assert.equal(buildLoginLocation("/feed?tab=leads"), "/login?next=%2Ffeed%3Ftab%3Dleads");
  });

  it("reads the next parameter without throwing", () => {
    assert.equal(readNextParam("?next=%2Ffeed"), "/feed");
    assert.equal(readNextParam("next=%2Ffeed"), "/feed");
    assert.equal(readNextParam(""), null);
    assert.equal(readNextParam(undefined), null);
    assert.equal(readNextParam("?other=1"), null);
  });

  it("cannot loop: an anonymous visitor sent to /login stays there", () => {
    const first = decide({ pathname: "/feed" });
    const location = expectRedirect(first);
    assert.equal(location, "/login?next=%2Ffeed");

    // Re-deciding the sign-in page itself never redirects again.
    assert.deepEqual(decide({ pathname: "/login", search: "?next=%2Ffeed" }), { action: "allow" });
  });

  it("cannot loop: an authenticated visitor is never sent back to /login", () => {
    const locations = [
      expectRedirect(decide({ pathname: "/login", session: "authenticated" })),
      expectRedirect(decide({ pathname: "/login", search: "?next=%2Flogin", session: "authenticated" })),
      expectRedirect(decide({ pathname: "/login", search: "?next=%2Flogin%3Fnext%3D%2Flogin", session: "authenticated" })),
    ];

    for (const location of locations) {
      assert.notEqual(normalisePathname(location), LOGIN_PATH, location);
      // The destination is itself a public page decision for an authenticated user.
      assert.deepEqual(decide({ pathname: location, session: "authenticated" }), { action: "allow" });
    }
  });
});

/* ------------------------------------------------------------------ */
/* API protection                                                      */
/* ------------------------------------------------------------------ */

type GetUserResponse = Awaited<ReturnType<AuthClient["getUser"]>>;

class FakeClient implements AuthClient {
  getUserResponse: GetUserResponse = { data: { user: null }, error: null };
  throwOnGetUser = false;

  async signUp() {
    return { data: { user: null, session: null }, error: null };
  }
  async signInWithPassword() {
    return { data: { user: null, session: null }, error: null };
  }
  async signOut() {
    return { error: null };
  }
  async getUser(): Promise<GetUserResponse> {
    if (this.throwOnGetUser) throw new Error("fetch failed");
    return this.getUserResponse;
  }
  async getProfile() {
    return { data: null, error: null };
  }
  async ensureProfile() {
    return { error: null };
  }
}

function depsFor(client: FakeClient, env: Record<string, string | undefined> = SUPABASE_ENV): AuthEndpointDeps {
  return { env, createClient: async () => client };
}

function meRequest(): Request {
  return new Request(`${ORIGIN}/api/me`, {
    method: "GET",
    headers: { host: "bizconnect.test", accept: "application/json" },
  });
}

const verifiedUser: AuthUser = { id: "user-1", email: "user@example.com" };

describe("M10.2B.3 protected identity endpoint", () => {
  it("answers 401 for a missing session and exposes nothing", async () => {
    const response = await handleMe(meRequest(), depsFor(new FakeClient()));
    const text = await response.text();

    assert.equal(response.status, 401);
    assert.equal(response.headers.get("cache-control"), "no-store, max-age=0");
    assert.equal(JSON.parse(text).error.code, "unauthenticated");
    assert.doesNotMatch(text, /access_token|refresh_token|user-1|example\.com/);
  });

  it("answers 503 rather than signing the visitor out when the provider fails", async () => {
    const client = new FakeClient();
    client.getUserResponse = {
      data: { user: null },
      error: { name: "AuthRetryableFetchError", message: "fetch failed", status: 0 },
    };

    const response = await handleMe(meRequest(), depsFor(client));
    const payload = (await response.json()) as { error: { code: string; message: string } };

    assert.equal(response.status, 503);
    assert.equal(payload.error.code, "auth_unavailable");
    assert.doesNotMatch(JSON.stringify(payload), /fetch failed/);
  });

  it("answers 503 when the client throws instead of guessing", async () => {
    const client = new FakeClient();
    client.throwOnGetUser = true;

    const response = await handleMe(meRequest(), depsFor(client));
    assert.equal(response.status, 503);
  });

  it("returns only the verified summary for an authenticated request", async () => {
    const client = new FakeClient();
    client.getUserResponse = { data: { user: verifiedUser }, error: null };

    const response = await handleMe(meRequest(), depsFor(client));
    const text = await response.text();

    assert.equal(response.status, 200);
    assert.equal(JSON.parse(text).user.id, "user-1");
    assert.doesNotMatch(text, /access_token|refresh_token|session/);
  });

  it("keeps the auth endpoints usable while signed out", async () => {
    const response = await handleLogin(
      new Request(`${ORIGIN}/api/auth/login`, {
        method: "POST",
        headers: {
          host: "bizconnect.test",
          origin: ORIGIN,
          "content-type": "application/json",
        },
        body: JSON.stringify({ email: "user@example.com", password: PASSWORD }),
      }),
      depsFor(new FakeClient()),
    );

    // The fake issues no session, so the handler answers its generic credential
    // failure. That proves the request reached the endpoint rather than being
    // stopped by a route gate (which would answer `unauthenticated`).
    const payload = (await response.json()) as { error: { code: string } };
    assert.equal(response.status, 401);
    assert.equal(payload.error.code, "invalid_credentials");
  });
});

/* ------------------------------------------------------------------ */
/* Session cookies on gated responses                                  */
/* ------------------------------------------------------------------ */

class FakeWriteStore implements CookieWriteStore {
  readonly writes: { name: string; value: string; options?: CookieSetOptions }[] = [];

  set(name: string, value: string, options?: CookieSetOptions): void {
    this.writes.push({ name, value, options });
  }
}

class FakeHeaders implements HeaderWriter {
  readonly headers = new Map<string, string>();

  set(name: string, value: string): void {
    this.headers.set(name, value);
  }
}

function fakeResponse(): CookieResponse & { cookies: FakeWriteStore; headers: FakeHeaders } {
  return { cookies: new FakeWriteStore(), headers: new FakeHeaders() };
}

describe("M10.2B.3 refreshed cookies survive a gated response", () => {
  it("mirrors rotated cookies and cache headers onto a redirect or refusal", () => {
    const target = fakeResponse();

    applySessionCookies(target, {
      cookies: [
        { name: "sb-access-token", value: "rotated", options: { path: "/", httpOnly: true } },
        { name: "sb-refresh-token", value: "rotated-too", options: { path: "/" } },
      ],
      headers: { "Cache-Control": "private, no-cache, no-store, must-revalidate, max-age=0" },
    });

    assert.deepEqual(
      target.cookies.writes.map((write) => [write.name, write.value]),
      [
        ["sb-access-token", "rotated"],
        ["sb-refresh-token", "rotated-too"],
      ],
    );
    assert.equal(target.cookies.writes[0].options?.httpOnly, true);
    assert.equal(
      target.headers.headers.get("Cache-Control"),
      "private, no-cache, no-store, must-revalidate, max-age=0",
    );
  });

  it("does nothing when no refresh happened", () => {
    const target = fakeResponse();
    applySessionCookies(target, { cookies: [] });
    assert.deepEqual(target.cookies.writes, []);
    assert.equal(target.headers.headers.size, 0);
  });
});

/* ------------------------------------------------------------------ */
/* Middleware configuration fail-safe                                  */
/* ------------------------------------------------------------------ */

describe("M10.2B.3 middleware configuration fail-safe", () => {
  it("keeps intentional local mode a network-free pass-through", async () => {
    await withAuthEnv({ AUTH_MODE: "local" }, async () => {
      const response = await updateSession(new NextRequest(`${ORIGIN}/`));

      assert.equal(response.status, 200);
      assert.equal(response.headers.get("x-middleware-next"), "1");
      assert.equal(response.headers.get("location"), null);
      assert.equal(response.headers.get("set-cookie"), null);
    });
  });

  it("lets the exact anonymous enquiry POST pass without a session lookup", async () => {
    await withAuthEnv(SUPABASE_ENV, async () => {
      const response = await updateSession(
        new NextRequest(`${ORIGIN}/api/enquiries`, { method: "POST" }),
      );
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("x-middleware-next"), "1");
      assert.equal(response.headers.get("location"), null);
      assert.equal(response.headers.get("set-cookie"), null);
    });
  });

  it("keeps other verbs and unrelated APIs behind the session gate", async () => {
    await withAuthEnv(SUPABASE_ENV, async () => {
      for (const [pathname, method] of [
        ["/api/enquiries", "GET"],
        ["/api/enquiries", "DELETE"],
        ["/api/account", "POST"],
        ["/api/enquiries/11111111-1111-1111-1111-111111111111/reply", "POST"],
      ] as const) {
        const response = await updateSession(new NextRequest(`${ORIGIN}${pathname}`, { method }));
        assert.equal(response.status, 401, `${method} ${pathname}`);
        assert.equal(response.headers.get("x-middleware-next"), null);
        assert.equal((await response.json()).error.code, "unauthenticated");
      }
    });
  });

  it("returns controlled JSON for APIs when Supabase configuration is incomplete", async () => {
    await withAuthEnv({ AUTH_MODE: "supabase" }, async () => {
      for (const pathname of ["/api/account", "/api/enquiries", "/api/me"]) {
        const response = await updateSession(new NextRequest(`${ORIGIN}${pathname}`));
        const text = await response.text();

        assert.equal(response.status, 503, pathname);
        assert.equal(response.headers.get("content-type"), "application/json; charset=utf-8");
        assert.equal(response.headers.get("cache-control"), "no-store, max-age=0");
        assert.equal(response.headers.get("set-cookie"), null);
        assert.deepEqual(JSON.parse(text), {
          error: {
            code: "auth_not_configured",
            message: "BizConnect authentication is not configured for this deployment.",
          },
        });
      }
    });
  });

  it("shows an unavailable page instead of a private workspace shell", async () => {
    await withAuthEnv({ AUTH_MODE: "supabase" }, async () => {
      const response = await updateSession(new NextRequest(`${ORIGIN}/`));
      const html = await response.text();

      assert.equal(response.status, 503);
      assert.equal(response.headers.get("content-type"), "text/html; charset=utf-8");
      assert.equal(response.headers.get("cache-control"), "no-store, max-age=0");
      assert.match(html, /BizConnect is not configured/);
      assert.match(html, /has not switched to the local demo/);
      assert.doesNotMatch(html, /Enter BizConnect|id="__next"|NEXT_PUBLIC_SUPABASE/);
    });
  });

  it("fails closed for malformed URLs and unsafe keys without echoing their values", async () => {
    const unsafeKey = "sb_secret_do_not_echo_this_value";
    const cases = [
      {
        NEXT_PUBLIC_SUPABASE_URL: "not-a-url",
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: SUPABASE_ENV.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
      },
      {
        NEXT_PUBLIC_SUPABASE_URL: "https://example-project.supabase.co",
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: unsafeKey,
      },
    ];

    for (const values of cases) {
      await withAuthEnv({ AUTH_MODE: "supabase", ...values }, async () => {
        const response = await updateSession(new NextRequest(`${ORIGIN}/api/account`));
        const text = await response.text();

        assert.equal(response.status, 503);
        assert.equal(JSON.parse(text).error.code, "auth_not_configured");
        assert.ok(!text.includes(unsafeKey));
        assert.ok(!text.includes("not-a-url"));
      });
    }
  });
});

/* ------------------------------------------------------------------ */
/* Middleware wiring                                                   */
/* ------------------------------------------------------------------ */

describe("M10.2B.3 middleware wiring", () => {
  const source = readSource("src/lib/supabase/middleware.ts");

  it("gates on the tested policy and the verified session", () => {
    assert.match(source, /decideRouteAccess/);
    assert.match(source, /classifyClaimsSession/);
    assert.match(source, /auth\.getClaims\(\)/);
    assert.doesNotMatch(source, /\.auth\.getSession\(/);
    assert.match(source, /NextResponse\.redirect/);
    assert.match(source, /applySessionCookies/);
  });

  it("returns local and public-enquiry pass-throughs before building a client", () => {
    const local = source.indexOf('if (authMode === "local")');
    const unavailable = source.indexOf("if (!configured || !config)");
    const publicEnquiry = source.indexOf("if (isPublicEnquiryPost(");
    const client = source.indexOf("createServerClient(config.url");

    assert.ok(local > 0, "local pass-through branch missing");
    assert.ok(unavailable > local, "configuration failure must follow the local branch");
    assert.ok(publicEnquiry > unavailable, "public enquiry bypass must follow configuration validation");
    assert.ok(client > publicEnquiry, "client construction missing");
    assert.ok(unavailable < client, "invalid Supabase mode must fail before client construction");
    assert.match(source.slice(unavailable, publicEnquiry), /auth_not_configured/);
    assert.match(source.slice(unavailable, publicEnquiry), /request\.nextUrl\.pathname,\s*true,/);
  });

  it("never redirects to a hardcoded or external origin", () => {
    assert.doesNotMatch(source, /https?:\/\/(?!bizconnect\.invalid)/);
    assert.match(source, /decision\.location/);
    assert.doesNotMatch(source, /console\.(log|warn|error|debug)/);
    assert.doesNotMatch(source, /localStorage|sessionStorage/);
  });

  it("serves an HTML notice for an outage and JSON for APIs", () => {
    assert.match(source, /text\/html; charset=utf-8/);
    assert.match(source, /application\/json; charset=utf-8/);
    assert.match(source, /retry-after/);
  });
});

/* ------------------------------------------------------------------ */
/* Sign-in path                                                        */
/* ------------------------------------------------------------------ */

describe("M10.2B.3 sign-in path", () => {
  it("exists and stays a server-rendered, session-free page", () => {
    assert.equal(exists("src/app/login/page.tsx"), true);
    assert.equal(exists("src/app/login/LoginForm.tsx"), true);

    const page = readSource("src/app/login/page.tsx");
    assert.doesNotMatch(page, /["']use client["']/);
    assert.match(page, /safeNextPath/);
    assert.match(page, /searchParams/);
    assert.doesNotMatch(page, /lib\/supabase\/server/);
    assert.doesNotMatch(page, /@supabase\//);
  });

  it("gives the form a client boundary without storing tokens", () => {
    const form = readSource("src/app/login/LoginForm.tsx");
    assert.match(form, /^"use client";/);
    assert.match(form, /useAuth/);
    assert.match(form, /router\.replace\(destination\)/);
    assert.doesNotMatch(form, /localStorage|sessionStorage/);
    assert.doesNotMatch(form, /access_token|refresh_token|provider_token/);
    assert.doesNotMatch(form, /console\.(log|warn|error|debug)/);
  });

  it("redirects to the page that sent the visitor to sign in", () => {
    const page = readSource("src/app/login/page.tsx");
    assert.match(page, /LoginForm next=\{next\}/);
    assert.match(readSource("src/app/login/LoginForm.tsx"), /safeNextPath\(next\)/);
  });

  it("keeps the demo reachable when AUTH_MODE=local", () => {
    const page = readSource("src/app/login/page.tsx");
    assert.match(page, /parseAuthMode/);
    assert.match(page, /AUTH_MODE=local/);
    assert.match(page, /href="\/"/);
  });

  it("signs out a real session only after the provider confirms it", () => {
    const sidebar = readSource("src/app/components/layout/Sidebar.tsx");
    assert.match(sidebar, /const result = await signOut\(\)/);
    assert.match(sidebar, /result\.ok && authMode === "supabase"/);
    assert.match(sidebar, /router\.replace\("\/login"\)/);
  });

  it("treats a 401 probe as anonymous but keeps a 503 as an error", () => {
    const context = readSource("src/app/context/AuthContext.tsx");
    assert.match(context, /response\.status === 401/);
    assert.match(context, /type: "resolved", user: null/);
    assert.match(context, /type: "failed"/);
  });
});
