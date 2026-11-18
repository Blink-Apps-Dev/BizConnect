/**
 * M10.2B.2 — real signup, login and logout.
 *
 * Every endpoint is exercised through its pure handler with a fake AuthClient
 * and the standard Request/Response globals: no Next.js runtime, no network and
 * no Supabase project. The remaining suites assert the HTTP guards, the state
 * machine, the server/client import boundary and the forward-only migration.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  AUTH_BODY_LIMIT_BYTES,
  deriveDisplayName,
  isValidEmail,
  normaliseEmail,
  validateCredentials,
} from "../src/lib/auth/validation";
import {
  AUTH_NO_STORE,
  CONFIRMATION_REQUIRED_MESSAGE,
  INVALID_CREDENTIALS_MESSAGE,
} from "../src/lib/auth/responses";
import { isSameOriginRequest, readJsonBody } from "../src/lib/auth/request";
import {
  getVerifiedUser,
  signInWithPassword,
  signUpWithPassword,
  type AuthClient,
  type AuthErrorLike,
  type AuthUser,
  type ProfileRow,
} from "../src/lib/auth/service";
import {
  handleLogin,
  handleLogout,
  handleMe,
  handleSignup,
  type AuthEndpointDeps,
} from "../src/lib/auth/endpoints";
import {
  INITIAL_AUTH_STATE,
  authReducer,
  type AuthUserSummary,
} from "../src/lib/auth/state";

const REPO_ROOT = path.resolve(__dirname, "..", "..");
const ORIGIN = "https://bizconnect.test";
const PASSWORD = "correct-horse-9";
const SUPABASE_ENV = {
  AUTH_MODE: "supabase",
  NEXT_PUBLIC_SUPABASE_URL: "https://example-project.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_placeholder_for_tests",
};

/* ------------------------------------------------------------------ */
/* Fake client and request helpers                                     */
/* ------------------------------------------------------------------ */

type SignUpResponse = Awaited<ReturnType<AuthClient["signUp"]>>;
type SignInResponse = Awaited<ReturnType<AuthClient["signInWithPassword"]>>;
type GetUserResponse = Awaited<ReturnType<AuthClient["getUser"]>>;

function user(overrides: Partial<AuthUser> = {}): AuthUser {
  return { id: "user-1", email: "user@example.com", ...overrides };
}

class FakeAuthClient implements AuthClient {
  readonly calls: string[] = [];
  lastSignUp: { email: string; password: string; options?: Record<string, unknown> } | null = null;
  lastSignIn: { email: string; password: string } | null = null;

  signUpResponse: SignUpResponse = {
    data: { user: user(), session: { access_token: "secret-access-token" } },
    error: null,
  };
  signInResponse: SignInResponse = {
    data: { user: user(), session: { access_token: "secret-access-token" } },
    error: null,
  };
  signOutResponse: { error: AuthErrorLike | null } = { error: null };
  getUserResponse: GetUserResponse = { data: { user: null }, error: null };

  profileRows = new Map<string, ProfileRow>();
  profileAfterEnsure: ProfileRow | null = null;
  ensureProfileError: AuthErrorLike | null = null;
  ensureProfileCalls = 0;

  async signUp(input: { email: string; password: string; options?: { data?: Record<string, unknown> } }) {
    this.calls.push("signUp");
    this.lastSignUp = input;
    return this.signUpResponse;
  }

  async signInWithPassword(input: { email: string; password: string }) {
    this.calls.push("signInWithPassword");
    this.lastSignIn = input;
    return this.signInResponse;
  }

  async signOut() {
    this.calls.push("signOut");
    return this.signOutResponse;
  }

  async getUser() {
    this.calls.push("getUser");
    return this.getUserResponse;
  }

  async getProfile(userId: string) {
    this.calls.push("getProfile");
    const row =
      this.profileRows.get(userId) ??
      (this.ensureProfileCalls > 0 ? this.profileAfterEnsure : null);
    return { data: row, error: null };
  }

  async ensureProfile() {
    this.calls.push("ensureProfile");
    this.ensureProfileCalls += 1;
    return { error: this.ensureProfileError };
  }
}

function depsFor(client: FakeAuthClient, env: Record<string, string | undefined> = SUPABASE_ENV) {
  let created = 0;
  const deps: AuthEndpointDeps = {
    env,
    createClient: async () => {
      created += 1;
      return client;
    },
  };
  return { deps, created: () => created };
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  raw?: string;
  headers?: Record<string, string>;
  omitOrigin?: boolean;
  omitContentType?: boolean;
}

function authRequest(urlPath: string, options: RequestOptions = {}): Request {
  const headers = new Headers();
  headers.set("host", "bizconnect.test");
  if (!options.omitOrigin) headers.set("origin", ORIGIN);
  if (!options.omitContentType) headers.set("content-type", "application/json");
  for (const [name, value] of Object.entries(options.headers ?? {})) {
    headers.set(name, value);
  }

  const method = (options.method ?? "POST").toUpperCase();
  const body =
    method === "GET" || method === "HEAD"
      ? undefined
      : options.raw ?? JSON.stringify(options.body ?? {});

  return new Request(`${ORIGIN}${urlPath}`, { method, headers, body });
}

async function readBody(response: Response): Promise<Record<string, any>> {
  return (await response.json()) as Record<string, any>;
}

function errorOf(response: Response, payload: Record<string, any>): string {
  return String(payload?.error?.code ?? "");
}

function walk(dir: string, extensions = [".ts", ".tsx"]): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walk(full, extensions));
    else if (extensions.some((extension) => entry.name.endsWith(extension))) files.push(full);
  }
  return files;
}

function readSource(relative: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relative), "utf8");
}

/* ------------------------------------------------------------------ */
/* Validation                                                          */
/* ------------------------------------------------------------------ */

describe("M10.2B.2 credential validation", () => {
  it("normalises and accepts a valid email address", () => {
    assert.equal(normaliseEmail("  User@Example.COM "), "user@example.com");
    assert.equal(isValidEmail("user@example.com"), true);
    assert.equal(isValidEmail("first.last+tag@sub.example.co.uk"), true);
  });

  it("rejects malformed email addresses", () => {
    for (const value of ["", "plain", "no@tld", "a b@example.com", "@example.com", "user@", "x".repeat(250) + "@e.com"]) {
      assert.equal(isValidEmail(value), false, value);
    }
  });

  it("accepts a password of exactly the minimum length and rejects a shorter one", () => {
    const accepted = validateCredentials({ email: "user@example.com", password: "12345678" });
    assert.equal(accepted.ok, true);

    const rejected = validateCredentials({ email: "user@example.com", password: "1234567" });
    assert.equal(rejected.ok, false);
    assert.deepEqual(
      rejected.ok ? [] : rejected.errors,
      [{ field: "password", message: "Use at least 8 characters." }],
    );
  });

  it("reports both fields for an empty payload and never trims the password", () => {
    const empty = validateCredentials({});
    assert.equal(empty.ok, false);
    assert.deepEqual(
      empty.ok ? [] : empty.errors.map((error) => error.field),
      ["email", "password"],
    );

    const spaced = validateCredentials({ email: "user@example.com", password: "        " });
    assert.equal(spaced.ok, true, "eight spaces satisfy the length policy, not a strength policy");
  });

  it("rejects non-object payloads and an over-long password", () => {
    for (const value of [null, "text", 42, ["user@example.com", PASSWORD]]) {
      assert.equal(validateCredentials(value).ok, false);
    }
    assert.equal(
      validateCredentials({ email: "user@example.com", password: "x".repeat(129) }).ok,
      false,
    );
  });

  it("derives a safe display name from the email local part", () => {
    assert.equal(deriveDisplayName("Jane.Doe+tag@example.com"), "jane.doe");
    assert.equal(deriveDisplayName(""), "");
  });
});

/* ------------------------------------------------------------------ */
/* Request guards                                                      */
/* ------------------------------------------------------------------ */

describe("M10.2B.2 request guards", () => {
  it("accepts only a same-origin Origin header", () => {
    assert.equal(isSameOriginRequest(authRequest("/api/auth/login")), true);
    assert.equal(isSameOriginRequest(authRequest("/api/auth/login", { omitOrigin: true })), false);
    assert.equal(
      isSameOriginRequest(
        authRequest("/api/auth/login", { headers: { origin: "https://evil.example" } }),
      ),
      false,
    );
  });

  it("honours a reverse proxy's forwarded host and protocol", () => {
    const proxied = authRequest("/api/auth/login", {
      headers: {
        origin: "https://app.bizconnect.test",
        host: "internal:3000",
        "x-forwarded-host": "app.bizconnect.test",
        "x-forwarded-proto": "https",
      },
    });
    assert.equal(isSameOriginRequest(proxied), true);

    const downgraded = authRequest("/api/auth/login", {
      headers: {
        origin: "http://app.bizconnect.test",
        "x-forwarded-host": "app.bizconnect.test",
        "x-forwarded-proto": "https",
      },
    });
    assert.equal(isSameOriginRequest(downgraded), false);
  });

  it("rejects oversized and malformed JSON bodies", async () => {
    const oversized = await readJsonBody(
      authRequest("/api/auth/login", {
        raw: JSON.stringify({ email: "user@example.com", password: "x".repeat(AUTH_BODY_LIMIT_BYTES) }),
      }),
    );
    assert.equal(oversized.ok, false);
    assert.equal(oversized.ok ? 0 : oversized.failure.status, 413);

    const malformed = await readJsonBody(authRequest("/api/auth/login", { raw: "{not json" }));
    assert.equal(malformed.ok, false);
    assert.equal(malformed.ok ? "" : malformed.failure.code, "invalid_json");
  });
});

/* ------------------------------------------------------------------ */
/* Signup                                                              */
/* ------------------------------------------------------------------ */

describe("M10.2B.2 signup endpoint", () => {
  it("creates a session and never returns the tokens in the body", async () => {
    const client = new FakeAuthClient();
    const response = await handleSignup(
      authRequest("/api/auth/signup", { body: { email: "user@example.com", password: PASSWORD } }),
      depsFor(client).deps,
    );
    const payload = await readBody(response);
    const text = JSON.stringify(payload);

    assert.equal(response.status, 201);
    assert.equal(payload.status, "signed_in");
    assert.equal(payload.user.email, "user@example.com");
    assert.equal(response.headers.get("cache-control"), AUTH_NO_STORE);
    assert.doesNotMatch(text, /access_token|refresh_token|provider_token|secret-access-token/);
    assert.ok(client.calls.includes("ensureProfile"), "profile initialisation is attempted");
  });

  it("normalises the email before it reaches Supabase", async () => {
    const client = new FakeAuthClient();
    await handleSignup(
      authRequest("/api/auth/signup", {
        body: { email: "  User@Example.COM  ", password: PASSWORD },
      }),
      depsFor(client).deps,
    );

    assert.equal(client.lastSignUp?.email, "user@example.com");
    assert.equal(client.lastSignUp?.password, PASSWORD);
  });

  it("reports email confirmation when signup returns no session", async () => {
    const client = new FakeAuthClient();
    client.signUpResponse = { data: { user: user({ email_confirmed_at: null }), session: null }, error: null };

    const response = await handleSignup(
      authRequest("/api/auth/signup", { body: { email: "user@example.com", password: PASSWORD } }),
      depsFor(client).deps,
    );
    const payload = await readBody(response);

    assert.equal(response.status, 202);
    assert.equal(payload.status, "confirmation_required");
    assert.equal(payload.message, CONFIRMATION_REQUIRED_MESSAGE);
  });

  it("answers a returning address exactly like a new confirmation", async () => {
    const client = new FakeAuthClient();
    client.signUpResponse = {
      data: { user: null, session: null },
      error: { code: "user_already_exists", message: "User already registered", status: 422 },
    };

    const response = await handleSignup(
      authRequest("/api/auth/signup", { body: { email: "user@example.com", password: PASSWORD } }),
      depsFor(client).deps,
    );
    const payload = await readBody(response);

    assert.equal(response.status, 202);
    assert.equal(payload.status, "confirmation_required");
    assert.doesNotMatch(JSON.stringify(payload), /already/i);
  });

  it("reports rate limiting as 429", async () => {
    const client = new FakeAuthClient();
    client.signUpResponse = {
      data: { user: null, session: null },
      error: { code: "over_email_send_rate_limit", status: 429 },
    };

    const response = await handleSignup(
      authRequest("/api/auth/signup", { body: { email: "user@example.com", password: PASSWORD } }),
      depsFor(client).deps,
    );

    assert.equal(response.status, 429);
    assert.equal(errorOf(response, await readBody(response)), "rate_limited");
  });

  it("rejects invalid input with field errors and never calls Supabase", async () => {
    const client = new FakeAuthClient();
    const response = await handleSignup(
      authRequest("/api/auth/signup", { body: { email: "not-an-email", password: "short" } }),
      depsFor(client).deps,
    );
    const payload = await readBody(response);

    assert.equal(response.status, 422);
    assert.equal(payload.error.code, "invalid_input");
    assert.deepEqual(
      payload.error.fields.map((field: { field: string }) => field.field),
      ["email", "password"],
    );
    assert.deepEqual(client.calls, []);
  });

  it("enforces method, origin, content type and payload size", async () => {
    const client = new FakeAuthClient();
    const deps = depsFor(client).deps;

    const method = await handleSignup(authRequest("/api/auth/signup", { method: "GET" }), deps);
    assert.equal(method.status, 405);
    assert.equal(method.headers.get("allow"), "POST");

    const origin = await handleSignup(
      authRequest("/api/auth/signup", {
        body: { email: "user@example.com", password: PASSWORD },
        omitOrigin: true,
      }),
      deps,
    );
    assert.equal(origin.status, 403);
    assert.equal(errorOf(origin, await readBody(origin)), "untrusted_origin");

    const contentType = await handleSignup(
      authRequest("/api/auth/signup", {
        body: { email: "user@example.com", password: PASSWORD },
        omitContentType: true,
      }),
      deps,
    );
    assert.equal(contentType.status, 415);

    const oversized = await handleSignup(
      authRequest("/api/auth/signup", {
        raw: JSON.stringify({ email: "user@example.com", password: "x".repeat(AUTH_BODY_LIMIT_BYTES) }),
      }),
      deps,
    );
    assert.equal(oversized.status, 413);
  });
});

/* ------------------------------------------------------------------ */
/* Login and logout                                                    */
/* ------------------------------------------------------------------ */

describe("M10.2B.2 login and logout endpoints", () => {
  it("signs in with correct credentials", async () => {
    const client = new FakeAuthClient();
    const response = await handleLogin(
      authRequest("/api/auth/login", { body: { email: "user@example.com", password: PASSWORD } }),
      depsFor(client).deps,
    );
    const payload = await readBody(response);

    assert.equal(response.status, 200);
    assert.equal(payload.status, "signed_in");
    assert.equal(payload.user.id, "user-1");
    assert.doesNotMatch(JSON.stringify(payload), /access_token|refresh_token|secret-access-token/);
  });

  it("uses one generic error for every credential failure", async () => {
    const bodies: string[] = [];

    for (const error of [
      { code: "invalid_credentials", message: "Invalid login credentials", status: 400 },
      { code: "email_not_confirmed", message: "Email not confirmed", status: 400 },
    ]) {
      const client = new FakeAuthClient();
      client.signInResponse = { data: { user: null, session: null }, error };
      const response = await handleLogin(
        authRequest("/api/auth/login", { body: { email: "user@example.com", password: PASSWORD } }),
        depsFor(client).deps,
      );

      assert.equal(response.status, 401);
      const payload = await readBody(response);
      assert.equal(payload.error.code, "invalid_credentials");
      assert.equal(payload.error.message, INVALID_CREDENTIALS_MESSAGE);
      bodies.push(JSON.stringify(payload));
    }

    assert.equal(bodies[0], bodies[1], "unknown address and unconfirmed account are indistinguishable");
    assert.doesNotMatch(bodies[0], /example\.com/);
  });

  it("reports login rate limiting as 429", async () => {
    const client = new FakeAuthClient();
    client.signInResponse = { data: { user: null, session: null }, error: { status: 429 } };
    const response = await handleLogin(
      authRequest("/api/auth/login", { body: { email: "user@example.com", password: PASSWORD } }),
      depsFor(client).deps,
    );
    assert.equal(response.status, 429);
  });

  it("signs out and reports the cleared session", async () => {
    const client = new FakeAuthClient();
    const response = await handleLogout(authRequest("/api/auth/logout", { body: {} }), depsFor(client).deps);

    assert.equal(response.status, 200);
    assert.equal((await readBody(response)).status, "signed_out");
    assert.ok(client.calls.includes("signOut"));
    assert.equal(response.headers.get("cache-control"), AUTH_NO_STORE);
  });

  it("does not claim success when the provider refuses the sign-out", async () => {
    const client = new FakeAuthClient();
    client.signOutResponse = { error: { message: "network down" } };
    const response = await handleLogout(authRequest("/api/auth/logout", { body: {} }), depsFor(client).deps);

    assert.equal(response.status, 503);
    assert.equal(errorOf(response, await readBody(response)), "sign_out_failed");
  });
});

/* ------------------------------------------------------------------ */
/* /api/me                                                             */
/* ------------------------------------------------------------------ */

describe("M10.2B.2 current-user endpoint", () => {
  it("rejects an unauthenticated probe with 401 and no private data", async () => {
    // M10.2B.3: the identity probe now distinguishes "no session" (401) from
    // "provider unavailable" (503). It still exposes nothing when signed out.
    const client = new FakeAuthClient();
    const response = await handleMe(authRequest("/api/me", { method: "GET" }), depsFor(client).deps);
    const payload = await readBody(response);

    assert.equal(response.status, 401);
    assert.equal(payload.error.code, "unauthenticated");
    assert.equal(payload.error.message, "Sign in to continue.");
    assert.equal(response.headers.get("cache-control"), AUTH_NO_STORE);
  });

  it("answers 503 when the provider cannot verify the session", async () => {
    const client = new FakeAuthClient();
    client.getUserResponse = {
      data: { user: null },
      error: { name: "AuthRetryableFetchError", message: "fetch failed" },
    };

    const response = await handleMe(authRequest("/api/me", { method: "GET" }), depsFor(client).deps);
    const payload = await readBody(response);

    assert.equal(response.status, 503);
    assert.equal(payload.error.code, "auth_unavailable");
  });

  it("returns the verified user with the profile display name", async () => {
    const client = new FakeAuthClient();
    client.getUserResponse = { data: { user: user() }, error: null };
    client.profileRows.set("user-1", {
      user_id: "user-1",
      display_name: "Profile Owner",
      handle: null,
      locale: "en-IN",
    });

    const response = await handleMe(authRequest("/api/me", { method: "GET" }), depsFor(client).deps);
    const payload = await readBody(response);

    assert.equal(payload.user.id, "user-1");
    assert.equal(payload.user.email, "user@example.com");
    assert.equal(payload.user.displayName, "Profile Owner");
    assert.doesNotMatch(JSON.stringify(payload), /access_token|refresh_token/);
    assert.equal(client.ensureProfileCalls, 0);
  });

  it("backfills a missing profile exactly once", async () => {
    const client = new FakeAuthClient();
    client.getUserResponse = { data: { user: user() }, error: null };
    client.profileAfterEnsure = {
      user_id: "user-1",
      display_name: "user",
      handle: null,
      locale: "en-IN",
    };

    const response = await handleMe(authRequest("/api/me", { method: "GET" }), depsFor(client).deps);
    const payload = await readBody(response);

    assert.equal(response.status, 200);
    assert.equal(payload.user.displayName, "user");
    assert.equal(client.ensureProfileCalls, 1);
  });

  it("rejects a non-GET request", async () => {
    const client = new FakeAuthClient();
    const response = await handleMe(authRequest("/api/me", { method: "POST", body: {} }), depsFor(client).deps);
    assert.equal(response.status, 405);
  });
});

/* ------------------------------------------------------------------ */
/* Configuration safety and local mode                                 */
/* ------------------------------------------------------------------ */

describe("M10.2B.2 configuration safety", () => {
  it("refuses every auth endpoint while AUTH_MODE is local", async () => {
    const client = new FakeAuthClient();
    const { deps, created } = depsFor(client, { AUTH_MODE: "local" });

    for (const response of [
      await handleSignup(authRequest("/api/auth/signup", { body: { email: "user@example.com", password: PASSWORD } }), deps),
      await handleLogin(authRequest("/api/auth/login", { body: { email: "user@example.com", password: PASSWORD } }), deps),
      await handleLogout(authRequest("/api/auth/logout", { body: {} }), deps),
      await handleMe(authRequest("/api/me", { method: "GET" }), deps),
    ]) {
      assert.equal(response.status, 503);
      assert.equal(errorOf(response, await readBody(response)), "auth_not_configured");
    }

    assert.equal(created(), 0, "no Supabase client is built in local mode");
  });

  it("refuses incomplete Supabase configuration instead of half-configuring auth", async () => {
    const client = new FakeAuthClient();
    const { deps } = depsFor(client, { AUTH_MODE: "supabase" });
    const response = await handleLogin(
      authRequest("/api/auth/login", { body: { email: "user@example.com", password: PASSWORD } }),
      deps,
    );
    assert.equal(response.status, 503);
  });

  it("returns a safe 503 when the client cannot be constructed", async () => {
    const deps: AuthEndpointDeps = {
      env: SUPABASE_ENV,
      createClient: async () => {
        throw new Error("boom: sb_secret_should_not_leak");
      },
    };
    const response = await handleLogin(
      authRequest("/api/auth/login", { body: { email: "user@example.com", password: PASSWORD } }),
      deps,
    );
    const text = JSON.stringify(await readBody(response));

    assert.equal(response.status, 503);
    assert.doesNotMatch(text, /sb_secret|boom/);
  });
});

/* ------------------------------------------------------------------ */
/* Service-layer outcomes                                              */
/* ------------------------------------------------------------------ */

describe("M10.2B.2 service outcomes", () => {
  it("treats an obfuscated duplicate signup as confirmation-required", async () => {
    const client = new FakeAuthClient();
    client.signUpResponse = {
      data: { user: user({ identities: [] }), session: null },
      error: null,
    };
    assert.deepEqual(await signUpWithPassword(client, { email: "user@example.com", password: PASSWORD }), {
      kind: "confirmation_required",
    });
  });

  it("maps provider failures without leaking their messages", async () => {
    const client = new FakeAuthClient();
    client.signInResponse = {
      data: { user: null, session: null },
      error: { message: "relation auth.users does not exist", status: 500 },
    };
    const outcome = await signInWithPassword(client, { email: "user@example.com", password: PASSWORD });
    assert.deepEqual(outcome, { kind: "invalid_credentials" });
  });

  it("reports a rejected identity as unauthenticated instead of throwing", async () => {
    const client = new FakeAuthClient();
    client.getUserResponse = { data: { user: null }, error: { message: "expired", status: 401 } };
    assert.deepEqual(await getVerifiedUser(client), { kind: "unauthenticated" });
  });

  it("reports an unreachable provider as unavailable, not as a sign-out", async () => {
    const client = new FakeAuthClient();
    client.getUserResponse = {
      data: { user: null },
      error: { name: "AuthRetryableFetchError", message: "fetch failed" },
    };
    assert.deepEqual(await getVerifiedUser(client), { kind: "unavailable" });
  });
});

/* ------------------------------------------------------------------ */
/* Auth state machine                                                  */
/* ------------------------------------------------------------------ */

describe("M10.2B.2 auth state transitions", () => {
  const summary: AuthUserSummary = { id: "user-1", email: "user@example.com", displayName: "User" };

  it("starts loading and resolves to authenticated or anonymous", () => {
    assert.deepEqual(INITIAL_AUTH_STATE, { status: "loading", user: null, error: null });

    const authenticated = authReducer(INITIAL_AUTH_STATE, { type: "resolved", user: summary });
    assert.deepEqual(authenticated, { status: "authenticated", user: summary, error: null });

    const anonymous = authReducer(authenticated, { type: "resolved", user: null });
    assert.deepEqual(anonymous, { status: "anonymous", user: null, error: null });
  });

  it("keeps a verified user through a failed refresh but records the error", () => {
    const authenticated = authReducer(INITIAL_AUTH_STATE, { type: "resolved", user: summary });
    const failed = authReducer(authenticated, { type: "failed", message: "network" });

    assert.equal(failed.status, "authenticated");
    assert.deepEqual(failed.user, summary);
    assert.equal(failed.error, "network");

    const failedOnMount = authReducer(INITIAL_AUTH_STATE, { type: "failed", message: "offline" });
    assert.deepEqual(failedOnMount, { status: "error", user: null, error: "offline" });
  });

  it("clears the user after sign-out and can dismiss a form error", () => {
    const authenticated = authReducer(INITIAL_AUTH_STATE, { type: "resolved", user: summary });
    assert.deepEqual(authReducer(authenticated, { type: "signed_out" }), {
      status: "anonymous",
      user: null,
      error: null,
    });

    const reported = authReducer(authenticated, { type: "reported", message: "Email or password is incorrect." });
    assert.equal(reported.status, "authenticated");
    assert.equal(authReducer(reported, { type: "dismiss_error" }).error, null);
  });

  it("keeps a background refresh from unmounting a known user", () => {
    const authenticated = authReducer(INITIAL_AUTH_STATE, { type: "resolved", user: summary });
    const loading = authReducer(authenticated, { type: "loading" });

    assert.equal(loading.status, "authenticated");
    assert.deepEqual(loading.user, summary);
  });
});

/* ------------------------------------------------------------------ */
/* Route wiring and security boundaries                                */
/* ------------------------------------------------------------------ */

describe("M10.2B.2 route wiring and boundaries", () => {
  it("exposes the four documented endpoints", () => {
    const routes: Array<[string, string]> = [
      ["src/app/api/auth/signup/route.ts", "POST"],
      ["src/app/api/auth/login/route.ts", "POST"],
      ["src/app/api/auth/logout/route.ts", "POST"],
      ["src/app/api/me/route.ts", "GET"],
    ];

    for (const [file, method] of routes) {
      assert.equal(fs.existsSync(path.join(REPO_ROOT, file)), true, file);
      const source = readSource(file);
      assert.match(source, new RegExp(`export async function ${method}\\(`), file);
      assert.match(source, /createSupabaseServerClient/, file);
      assert.match(source, /force-dynamic/, file);
    }
  });

  it("keeps endpoint and adapter modules out of the client tree", () => {
    const violations = ["src/app", "src/components"].flatMap((root) =>
      walk(path.join(REPO_ROOT, root))
        // Route Handlers under src/app/api are server modules by definition.
        .filter((file) => !path.relative(REPO_ROOT, file).split(path.sep).join("/").startsWith("src/app/api/"))
        .map((file) => ({ file, source: fs.readFileSync(file, "utf8") }))
        .filter(({ source }) =>
          /from\s+["'][^"']*lib\/auth\/(endpoints|client-adapter)["']/.test(source) ||
          /from\s+["']@supabase\//.test(source) ||
          /from\s+["']next\/headers["']/.test(source),
        )
        .map(({ file }) => path.relative(REPO_ROOT, file)),
    );

    assert.deepEqual(violations, []);
  });

  it("never stores a token or session in browser storage", () => {
    for (const file of ["src/app/context/AuthContext.tsx", "src/app/components/layout/AuthModal.tsx"]) {
      const source = readSource(file);
      assert.doesNotMatch(source, /(?:window\.)?(?:local|session)Storage\s*[.[]/, file);
      assert.doesNotMatch(source, /access_token|refresh_token|provider_token/, file);
      assert.doesNotMatch(source, /console\.(log|warn|error|debug)/, file);
    }
  });

  it("does not use unverified getSession() anywhere in the server auth layer", () => {
    for (const file of [
      "src/lib/auth/service.ts",
      "src/lib/auth/endpoints.ts",
      "src/lib/auth/client-adapter.ts",
    ]) {
      const source = readSource(file);
      assert.doesNotMatch(source, /\.getSession\(/, file);
      assert.doesNotMatch(source, /console\.(log|warn|error|debug)/, file);
      assert.doesNotMatch(source, /localStorage|sessionStorage/, file);
    }
    assert.match(readSource("src/lib/auth/client-adapter.ts"), /auth\.getUser\(\)/);
  });

  it("does not trust a client-supplied user id on the profile path", () => {
    const endpoints = readSource("src/lib/auth/endpoints.ts");
    assert.doesNotMatch(endpoints, /body\.user_id|payload\.user_id/);
    assert.match(readSource("src/lib/auth/client-adapter.ts"), /ensure_user_profile/);
  });

  it("keeps the local demo available and removes the fake sign-in affordances", () => {
    const modal = readSource("src/app/components/layout/AuthModal.tsx");

    assert.match(modal, /PERSONAS/);
    assert.match(modal, /switchPersona/);
    assert.match(modal, /auth\.authMode === "supabase"/);
    assert.doesNotMatch(modal, /Continue with Google/);
    assert.doesNotMatch(modal, /Magic link sent/);
    assert.match(readSource("src/app/context/AppContext.tsx"), /bizconnect\.state\.v1/);
  });

  it("adds no new runtime dependency beyond the two approved packages", () => {
    const pkg = JSON.parse(readSource("package.json")) as {
      dependencies: Record<string, string>;
      devDependencies: Record<string, string>;
    };
    const allowedSupabase = ["@supabase/supabase-js", "@supabase/ssr"];

    assert.deepEqual(
      Object.keys(pkg.dependencies).filter((name) => name.startsWith("@supabase/")).sort(),
      [...allowedSupabase].sort(),
    );
    assert.equal(pkg.dependencies["@supabase/ssr"] !== undefined, true);
    assert.equal(pkg.devDependencies["@supabase/ssr"], undefined);
  });
});

/* ------------------------------------------------------------------ */
/* Migration                                                           */
/* ------------------------------------------------------------------ */

describe("M10.2B.2 profile bootstrap migration", () => {
  const migration = readSource("supabase/migrations/20261117120000_profile_bootstrap.sql");

  it("is a new forward-only migration that leaves the tenancy files alone", () => {
    assert.equal(
      fs.existsSync(path.join(REPO_ROOT, "supabase/migrations/20261116160000_identity_tenancy.sql")),
      true,
    );
    assert.equal(
      fs.existsSync(path.join(REPO_ROOT, "supabase/migrations/20261116160100_rls_and_helpers.sql")),
      true,
    );
    assert.match(migration, /create trigger on_auth_user_created_bootstrap_profile/);
    assert.match(migration, /after insert on auth\.users/);
  });

  it("creates exactly one profile through an idempotent trigger", () => {
    assert.match(migration, /security definer/);
    assert.match(migration, /set search_path = ''/);
    assert.match(migration, /public\.user_profiles/);
    assert.match(migration, /on conflict \(user_id\) do nothing/);
  });

  it("restricts the backfill function to authenticated users", () => {
    assert.match(migration, /create or replace function public\.ensure_user_profile\(\)/);
    assert.match(migration, /auth\.uid\(\)/);
    assert.match(migration, /revoke all on function public\.ensure_user_profile\(\) from public, anon, authenticated/);
    assert.match(migration, /grant execute on function public\.ensure_user_profile\(\) to authenticated/);
  });

  it("ships a database test suite for creation, idempotency and isolation", () => {
    const test = readSource("supabase/tests/004_profile_bootstrap.test.sql");
    assert.match(test, /select plan\(10\)/);
    assert.match(test, /ensure_user_profile/);
    assert.match(test, /cannot read another user/);
    assert.match(test, /repeated initialisation/);
  });
});
