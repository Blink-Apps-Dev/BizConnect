/**
 * M10.2B.4 — personal profile and account settings.
 *
 * Everything runs through pure handlers with a fake session and a fake profile
 * store: no Next.js runtime, no browser and no Supabase project. The remaining
 * assertions are structural, so the route, the adapter and the settings card
 * cannot silently drift from the guarantees tested here.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  DISPLAY_NAME_MAX_LENGTH,
  EDITABLE_PROFILE_FIELDS,
  PROFILE_BODY_LIMIT_BYTES,
  normaliseDisplayName,
  validateDisplayName,
  validateProfileUpdate,
} from "../src/lib/profile/validation";
import {
  EMPTY_PROFILE,
  loadProfile,
  saveDisplayName,
  toProfileView,
  type ProfileRecord,
  type ProfileStore,
} from "../src/lib/profile/service";
import {
  PROFILE_UNAVAILABLE_MESSAGE,
  handleProfile,
  type ProfileEndpointDeps,
} from "../src/lib/profile/endpoints";
import { handleMe } from "../src/lib/auth/endpoints";
import { decideRouteAccess } from "../src/lib/auth/guard";
import { authReducer, type AuthState } from "../src/lib/auth/state";
import type { AuthClient, AuthErrorLike, AuthUser } from "../src/lib/auth/service";

const REPO_ROOT = path.resolve(__dirname, "..", "..");
const ORIGIN = "https://bizconnect.test";
const SUPABASE_ENV = {
  AUTH_MODE: "supabase",
  NEXT_PUBLIC_SUPABASE_URL: "https://example-project.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_placeholder_for_tests",
};

/* ------------------------------------------------------------------ */
/* Fakes                                                               */
/* ------------------------------------------------------------------ */

class FakeProfileStore implements ProfileStore {
  rows = new Map<string, ProfileRecord>();
  reads: string[] = [];
  updates: { userId: string; patch: Record<string, unknown> }[] = [];
  ensureCalls = 0;

  readError: unknown = null;
  updateError: unknown = null;
  ensureError: unknown = null;
  /** Row created by the idempotent backfill, when set. */
  ensureCreates: ProfileRecord | null = null;
  /** Simulates a row that exists but is not returned by the update. */
  updateReturnsNull = false;

  async read(userId: string) {
    this.reads.push(userId);
    if (this.readError) return { data: null, error: this.readError };
    return { data: this.rows.get(userId) ?? null, error: null };
  }

  async ensure() {
    this.ensureCalls += 1;
    if (this.ensureError) return { error: this.ensureError };
    if (this.ensureCreates && !this.rows.has(this.ensureCreates.user_id)) {
      this.rows.set(this.ensureCreates.user_id, this.ensureCreates);
    }
    return { error: null };
  }

  async update(userId: string, patch: { display_name: string }) {
    this.updates.push({ userId, patch: { ...patch } });
    if (this.updateError) return { data: null, error: this.updateError };
    if (this.updateReturnsNull) return { data: null, error: null };
    const existing = this.rows.get(userId);
    if (!existing) return { data: null, error: null };
    const next: ProfileRecord = {
      ...existing,
      ...patch,
      updated_at: "2026-11-18T10:00:00.000Z",
    };
    this.rows.set(userId, next);
    return { data: next, error: null };
  }
}

class FakeAuthClient implements AuthClient {
  getUserResponse: { data: { user: AuthUser | null }; error: AuthErrorLike | null } = {
    data: { user: { id: "user-1", email: "user@example.com" } },
    error: null,
  };
  profileRow: ProfileRecord | null = null;

  async signUp() {
    return { data: { user: null, session: null }, error: null };
  }
  async signInWithPassword() {
    return { data: { user: null, session: null }, error: null };
  }
  async signOut() {
    return { error: null };
  }
  async getUser() {
    return this.getUserResponse;
  }
  async getProfile() {
    return { data: this.profileRow, error: null };
  }
  async ensureProfile() {
    return { error: null };
  }
}

function depsFor(
  auth: AuthClient,
  profiles: ProfileStore,
  env: Record<string, string | undefined> = SUPABASE_ENV,
): { deps: ProfileEndpointDeps; created: () => number } {
  let created = 0;
  return {
    deps: {
      env,
      createClient: async () => {
        created += 1;
        return { auth, profiles };
      },
    },
    created: () => created,
  };
}

class ThrowingDeps implements ProfileEndpointDeps {
  env = SUPABASE_ENV;
  async createClient(): Promise<{ auth: AuthClient; profiles: ProfileStore }> {
    throw new Error("no client");
  }
}

interface RequestOptions {
  body?: unknown;
  raw?: string;
  omitOrigin?: boolean;
  omitContentType?: boolean;
  headers?: Record<string, string>;
}

function profileRequest(urlPath: string, method: string, options: RequestOptions = {}): Request {
  const headers = new Headers();
  headers.set("host", "bizconnect.test");
  if (!options.omitOrigin) headers.set("origin", ORIGIN);
  if (!options.omitContentType) headers.set("content-type", "application/json");
  for (const [name, value] of Object.entries(options.headers ?? {})) headers.set(name, value);

  const upper = method.toUpperCase();
  const body =
    upper === "GET" || upper === "HEAD"
      ? undefined
      : options.raw ?? JSON.stringify(options.body ?? {});

  return new Request(`${ORIGIN}${urlPath}`, { method: upper, headers, body });
}

async function readBody(response: Response): Promise<Record<string, any>> {
  return (await response.json()) as Record<string, any>;
}

function row(overrides: Partial<ProfileRecord> = {}): ProfileRecord {
  return {
    user_id: "user-1",
    display_name: "Asha Menon",
    handle: null,
    locale: "en-IN",
    created_at: "2026-11-01T08:30:00.000Z",
    updated_at: "2026-11-02T09:00:00.000Z",
    ...overrides,
  };
}

function readSource(relative: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relative), "utf8");
}

function exists(relative: string): boolean {
  return fs.existsSync(path.join(REPO_ROOT, relative));
}

/* ------------------------------------------------------------------ */
/* Validation                                                          */
/* ------------------------------------------------------------------ */

describe("M10.2B.4 display-name validation", () => {
  it("trims and collapses whitespace, including newlines", () => {
    assert.equal(normaliseDisplayName("  Asha \n\t Menon  "), "Asha Menon");
    assert.equal(normaliseDisplayName("Asha\u00a0Menon"), "Asha Menon");
  });

  it("treats non-strings as empty", () => {
    assert.equal(normaliseDisplayName(undefined), "");
    assert.equal(normaliseDisplayName(42), "");
    assert.equal(normaliseDisplayName({ name: "x" }), "");
  });

  it("accepts a one-character and a maximum-length name", () => {
    const short = validateDisplayName("A");
    assert.equal(short.ok, true);
    assert.equal(short.ok ? short.value : "", "A");

    const long = validateDisplayName("x".repeat(DISPLAY_NAME_MAX_LENGTH));
    assert.equal(long.ok, true);
  });

  it("rejects empty, whitespace-only and over-long names", () => {
    for (const value of ["", "   ", "\n\t", "x".repeat(DISPLAY_NAME_MAX_LENGTH + 1), 12, null]) {
      const result = validateDisplayName(value);
      assert.equal(result.ok, false, String(value));
      assert.equal(result.ok ? "" : result.errors[0]?.field, "displayName");
    }
  });

  it("rejects control characters that survive whitespace collapsing", () => {
    const result = validateDisplayName("Asha\u0007Menon");
    assert.equal(result.ok, false);
    assert.match(result.ok ? "" : result.errors[0]?.message ?? "", /unusual characters/);
  });

  it("keeps the editable allow-list to the display name only", () => {
    assert.deepEqual([...EDITABLE_PROFILE_FIELDS], ["displayName"]);
  });
});

describe("M10.2B.4 profile update payload", () => {
  it("accepts a display name and returns the normalised value", () => {
    const result = validateProfileUpdate({ displayName: "  Asha   Menon " });
    assert.equal(result.ok, true);
    assert.deepEqual(result.ok ? result.value : null, { displayName: "Asha Menon" });
  });

  it("rejects a missing display name", () => {
    const result = validateProfileUpdate({});
    assert.equal(result.ok, false);
    assert.equal(result.ok ? "" : result.code, "invalid_input");
  });

  it("rejects arrays, null, primitives and absent bodies", () => {
    for (const value of [[], null, "displayName", 7, undefined]) {
      const result = validateProfileUpdate(value);
      assert.equal(result.ok, false, String(value));
      assert.equal(result.ok ? "" : result.code, "invalid_input");
    }
  });

  it("rejects identity and role fields instead of silently dropping them", () => {
    for (const payload of [
      { displayName: "Asha", userId: "user-2" },
      { displayName: "Asha", user_id: "user-2" },
      { displayName: "Asha", email: "attacker@example.com" },
      { displayName: "Asha", id: "user-2" },
      { displayName: "Asha", role: "owner" },
      { displayName: "Asha", handle: "asha" },
      { displayName: "Asha", avatarUrl: "https://example.com/a.png" },
      { displayName: "Asha", locale: "fr-FR" },
    ]) {
      const result = validateProfileUpdate(payload);
      assert.equal(result.ok, false, JSON.stringify(payload));
      assert.equal(result.ok ? "" : result.code, "unsupported_field");
      assert.equal(result.ok ? "" : result.message, "Only your display name can be changed here.");
    }
  });

  it("rejects an invalid display name with a field error", () => {
    const result = validateProfileUpdate({ displayName: "   " });
    assert.equal(result.ok, false);
    assert.deepEqual(result.ok ? [] : result.errors, [
      { field: "displayName", message: "Display name cannot be empty." },
    ]);
  });
});

/* ------------------------------------------------------------------ */
/* Service                                                             */
/* ------------------------------------------------------------------ */

describe("M10.2B.4 profile service", () => {
  it("maps a row to a non-sensitive view", () => {
    assert.deepEqual(toProfileView(row()), {
      displayName: "Asha Menon",
      handle: null,
      locale: "en-IN",
      createdAt: "2026-11-01T08:30:00.000Z",
      updatedAt: "2026-11-02T09:00:00.000Z",
    });
    assert.deepEqual(toProfileView(null), EMPTY_PROFILE);
  });

  it("loads an existing profile without a backfill", async () => {
    const store = new FakeProfileStore();
    store.rows.set("user-1", row());

    const outcome = await loadProfile(store, "user-1");
    assert.equal(outcome.kind, "ok");
    assert.equal(outcome.kind === "ok" ? outcome.profile.displayName : "", "Asha Menon");
    assert.equal(store.ensureCalls, 0);
    assert.deepEqual(store.reads, ["user-1"]);
  });

  it("backfills a missing row exactly once and returns the created profile", async () => {
    const store = new FakeProfileStore();
    store.ensureCreates = row({ display_name: "" });

    const outcome = await loadProfile(store, "user-1");
    assert.equal(outcome.kind, "ok");
    assert.equal(store.ensureCalls, 1);
    assert.equal(store.reads.length, 2);
  });

  it("returns an empty editable profile when the row is still missing after a successful backfill", async () => {
    const store = new FakeProfileStore();

    const outcome = await loadProfile(store, "user-1");
    assert.equal(outcome.kind, "ok");
    assert.deepEqual(outcome.kind === "ok" ? outcome.profile : null, EMPTY_PROFILE);
    assert.equal(store.ensureCalls, 1);
  });

  it("reports a provider read error as unavailable", async () => {
    const store = new FakeProfileStore();
    store.readError = { message: "db down" };

    assert.deepEqual(await loadProfile(store, "user-1"), { kind: "unavailable" });
  });

  it("reports a failed backfill as unavailable", async () => {
    const store = new FakeProfileStore();
    store.ensureError = { message: "permission denied" };

    assert.deepEqual(await loadProfile(store, "user-1"), { kind: "unavailable" });
  });

  it("saves only display_name for the supplied identity", async () => {
    const store = new FakeProfileStore();
    store.rows.set("user-1", row());

    const outcome = await saveDisplayName(store, "user-1", { displayName: "  Asha  M " });
    assert.equal(outcome.kind, "updated");
    assert.equal(outcome.kind === "updated" ? outcome.profile.displayName : "", "Asha M");
    assert.deepEqual(store.updates, [
      { userId: "user-1", patch: { display_name: "Asha M" } },
    ]);
  });

  it("never reaches the store for an invalid or mass-assignment payload", async () => {
    const store = new FakeProfileStore();
    store.rows.set("user-1", row());

    const invalid = await saveDisplayName(store, "user-1", { displayName: "  " });
    assert.equal(invalid.kind, "invalid");

    const massAssignment = await saveDisplayName(store, "user-1", {
      displayName: "Asha",
      user_id: "user-2",
    });
    assert.equal(massAssignment.kind, "invalid");
    assert.equal(massAssignment.kind === "invalid" ? massAssignment.code : "", "unsupported_field");

    assert.deepEqual(store.updates, []);
    assert.equal(store.rows.get("user-1")?.display_name, "Asha Menon");
  });

  it("backfills and retries the update once when the row is missing", async () => {
    const store = new FakeProfileStore();
    store.ensureCreates = row({ display_name: "" });

    const outcome = await saveDisplayName(store, "user-1", { displayName: "Asha" });
    assert.equal(outcome.kind, "updated");
    assert.equal(store.ensureCalls, 1);
    assert.equal(store.updates.length, 2);
    assert.equal(store.rows.get("user-1")?.display_name, "Asha");
  });

  it("reports a store write error as unavailable", async () => {
    const store = new FakeProfileStore();
    store.rows.set("user-1", row());
    store.updateError = { message: "constraint" };

    assert.deepEqual(await saveDisplayName(store, "user-1", { displayName: "Asha" }), {
      kind: "unavailable",
    });
  });

  it("reports unavailable when the row is still missing after a retry", async () => {
    const store = new FakeProfileStore();
    store.updateReturnsNull = true;

    assert.deepEqual(await saveDisplayName(store, "user-1", { displayName: "Asha" }), {
      kind: "unavailable",
    });
  });
});

/* ------------------------------------------------------------------ */
/* Endpoint                                                            */
/* ------------------------------------------------------------------ */

describe("M10.2B.4 GET /api/profile", () => {
  it("returns the signed-in user's profile with no-store and no credentials", async () => {
    const auth = new FakeAuthClient();
    const store = new FakeProfileStore();
    store.rows.set("user-1", row());

    const response = await handleProfile(
      profileRequest("/api/profile", "GET"),
      depsFor(auth, store).deps,
    );
    const payload = await readBody(response);

    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store, max-age=0");
    assert.deepEqual(payload.profile, {
      displayName: "Asha Menon",
      handle: null,
      locale: "en-IN",
      createdAt: "2026-11-01T08:30:00.000Z",
      updatedAt: "2026-11-02T09:00:00.000Z",
    });
    assert.equal(payload.user, undefined);
    assert.equal(payload.email, undefined);
    assert.doesNotMatch(JSON.stringify(payload), /access_token|refresh_token|service_role/);
  });

  it("answers 401 with a non-sensitive message when there is no session", async () => {
    const auth = new FakeAuthClient();
    auth.getUserResponse = { data: { user: null }, error: null };
    const store = new FakeProfileStore();

    const response = await handleProfile(
      profileRequest("/api/profile", "GET"),
      depsFor(auth, store).deps,
    );
    const payload = await readBody(response);

    assert.equal(response.status, 401);
    assert.equal(payload.error.code, "unauthenticated");
    assert.equal(payload.error.message, "Sign in to continue.");
    assert.equal(response.headers.get("cache-control"), "no-store, max-age=0");
    assert.deepEqual(store.reads, []);
  });

  it("answers 503 when the auth provider is unavailable", async () => {
    const auth = new FakeAuthClient();
    auth.getUserResponse = {
      data: { user: null },
      error: { name: "AuthRetryableFetchError", message: "fetch failed" },
    };
    const store = new FakeProfileStore();

    const response = await handleProfile(
      profileRequest("/api/profile", "GET"),
      depsFor(auth, store).deps,
    );
    const payload = await readBody(response);

    assert.equal(response.status, 503);
    assert.equal(payload.error.code, "auth_unavailable");
    assert.deepEqual(store.reads, []);
  });

  it("answers 503 when the profile store fails", async () => {
    const auth = new FakeAuthClient();
    const store = new FakeProfileStore();
    store.readError = { message: "db down" };

    const response = await handleProfile(
      profileRequest("/api/profile", "GET"),
      depsFor(auth, store).deps,
    );
    const payload = await readBody(response);

    assert.equal(response.status, 503);
    assert.equal(payload.error.code, "profile_unavailable");
    assert.equal(payload.error.message, PROFILE_UNAVAILABLE_MESSAGE);
  });

  it("answers 503 when Supabase is not configured (local demo)", async () => {
    const auth = new FakeAuthClient();
    const store = new FakeProfileStore();

    const response = await handleProfile(
      profileRequest("/api/profile", "GET"),
      depsFor(auth, store, { AUTH_MODE: "local" }).deps,
    );
    const payload = await readBody(response);

    assert.equal(response.status, 503);
    assert.equal(payload.error.code, "auth_not_configured");
  });

  it("answers 503 when the server client cannot be created", async () => {
    const response = await handleProfile(profileRequest("/api/profile", "GET"), new ThrowingDeps());
    assert.equal(response.status, 503);
    assert.equal((await readBody(response)).error.code, "auth_unavailable");
  });

  it("rejects an unsupported method with an Allow header", async () => {
    const auth = new FakeAuthClient();
    const store = new FakeProfileStore();

    const response = await handleProfile(
      profileRequest("/api/profile", "POST", { body: {} }),
      depsFor(auth, store).deps,
    );

    assert.equal(response.status, 405);
    assert.equal(response.headers.get("allow"), "GET, PATCH");
    assert.deepEqual(store.reads, []);
  });
});

describe("M10.2B.4 PATCH /api/profile", () => {
  it("saves the display name for the verified user and returns the profile", async () => {
    const auth = new FakeAuthClient();
    const store = new FakeProfileStore();
    store.rows.set("user-1", row());

    const response = await handleProfile(
      profileRequest("/api/profile", "PATCH", { body: { displayName: "  Asha  Menon " } }),
      depsFor(auth, store).deps,
    );
    const payload = await readBody(response);

    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store, max-age=0");
    assert.equal(payload.profile.displayName, "Asha Menon");
    assert.deepEqual(store.updates, [
      { userId: "user-1", patch: { display_name: "Asha Menon" } },
    ]);
  });

  it("cannot be pointed at another user's profile", async () => {
    const auth = new FakeAuthClient();
    const store = new FakeProfileStore();
    store.rows.set("user-1", row({ display_name: "User One" }));
    store.rows.set("user-2", row({ user_id: "user-2", display_name: "Victim" }));

    // Every identity-shaped field is refused before any write happens.
    for (const payload of [
      { displayName: "Hijacked", user_id: "user-2" },
      { displayName: "Hijacked", userId: "user-2" },
      { displayName: "Hijacked", id: "user-2" },
      { displayName: "Hijacked", email: "victim@example.com" },
    ]) {
      const response = await handleProfile(
        profileRequest("/api/profile", "PATCH", { body: payload }),
        depsFor(auth, store).deps,
      );
      assert.equal(response.status, 422, JSON.stringify(payload));
      assert.equal((await readBody(response)).error.code, "unsupported_field");
    }

    assert.deepEqual(store.updates, []);
    assert.equal(store.rows.get("user-2")?.display_name, "Victim");
  });

  it("writes only display_name even when extra whitespace is supplied", async () => {
    const auth = new FakeAuthClient();
    const store = new FakeProfileStore();
    store.rows.set("user-1", row());

    await handleProfile(
      profileRequest("/api/profile", "PATCH", { body: { displayName: "Asha" } }),
      depsFor(auth, store).deps,
    );

    assert.deepEqual(Object.keys(store.updates[0]?.patch ?? {}), ["display_name"]);
  });

  it("returns field errors for an invalid display name", async () => {
    const auth = new FakeAuthClient();
    const store = new FakeProfileStore();
    store.rows.set("user-1", row());

    const response = await handleProfile(
      profileRequest("/api/profile", "PATCH", { body: { displayName: "" } }),
      depsFor(auth, store).deps,
    );
    const payload = await readBody(response);

    assert.equal(response.status, 422);
    assert.equal(payload.error.code, "invalid_input");
    assert.deepEqual(payload.error.fields, [
      { field: "displayName", message: "Display name cannot be empty." },
    ]);
    assert.deepEqual(store.updates, []);
  });

  it("rejects a cross-origin update before touching the database", async () => {
    const auth = new FakeAuthClient();
    const store = new FakeProfileStore();
    store.rows.set("user-1", row());

    const response = await handleProfile(
      profileRequest("/api/profile", "PATCH", { body: { displayName: "Asha" }, omitOrigin: true }),
      depsFor(auth, store).deps,
    );

    assert.equal(response.status, 403);
    assert.equal((await readBody(response)).error.code, "untrusted_origin");
    assert.deepEqual(store.updates, []);
  });

  it("requires a JSON content type", async () => {
    const auth = new FakeAuthClient();
    const store = new FakeProfileStore();

    const response = await handleProfile(
      profileRequest("/api/profile", "PATCH", {
        body: { displayName: "Asha" },
        omitContentType: true,
      }),
      depsFor(auth, store).deps,
    );

    assert.equal(response.status, 415);
    assert.deepEqual(store.updates, []);
  });

  it("rejects malformed JSON", async () => {
    const auth = new FakeAuthClient();
    const store = new FakeProfileStore();

    const response = await handleProfile(
      profileRequest("/api/profile", "PATCH", { raw: "{not json" }),
      depsFor(auth, store).deps,
    );

    assert.equal(response.status, 400);
    assert.equal((await readBody(response)).error.code, "invalid_json");
  });

  it("rejects an oversized body before parsing it", async () => {
    const auth = new FakeAuthClient();
    const store = new FakeProfileStore();

    const response = await handleProfile(
      profileRequest("/api/profile", "PATCH", {
        raw: JSON.stringify({ displayName: "x".repeat(PROFILE_BODY_LIMIT_BYTES) }),
      }),
      depsFor(auth, store).deps,
    );

    assert.equal(response.status, 413);
    assert.equal((await readBody(response)).error.code, "payload_too_large");
    assert.deepEqual(store.updates, []);
  });

  it("answers 401 and writes nothing without a session", async () => {
    const auth = new FakeAuthClient();
    auth.getUserResponse = { data: { user: null }, error: null };
    const store = new FakeProfileStore();

    const response = await handleProfile(
      profileRequest("/api/profile", "PATCH", { body: { displayName: "Asha" } }),
      depsFor(auth, store).deps,
    );

    assert.equal(response.status, 401);
    assert.equal((await readBody(response)).error.code, "unauthenticated");
    assert.deepEqual(store.updates, []);
    assert.deepEqual(store.reads, []);
  });

  it("reports an unavailable store without claiming success", async () => {
    const auth = new FakeAuthClient();
    const store = new FakeProfileStore();
    store.rows.set("user-1", row());
    store.updateError = { message: "boom" };

    const response = await handleProfile(
      profileRequest("/api/profile", "PATCH", { body: { displayName: "Asha" } }),
      depsFor(auth, store).deps,
    );

    assert.equal(response.status, 503);
    assert.equal((await readBody(response)).error.code, "profile_unavailable");
  });

  it("never leaks provider details in an error body", async () => {
    const auth = new FakeAuthClient();
    const store = new FakeProfileStore();
    store.rows.set("user-1", row());
    store.updateError = {
      message: "duplicate key access_token=secret",
      code: "23505",
      status: 500,
    };

    const response = await handleProfile(
      profileRequest("/api/profile", "PATCH", { body: { displayName: "Asha" } }),
      depsFor(auth, store).deps,
    );

    const raw = JSON.stringify(await readBody(response));
    assert.doesNotMatch(raw, /access_token|secret|23505|duplicate key/);
  });
});

/* ------------------------------------------------------------------ */
/* Session payload and state                                           */
/* ------------------------------------------------------------------ */

describe("M10.2B.4 account summary", () => {
  it("includes the profile creation date in /api/me", async () => {
    const auth = new FakeAuthClient();
    auth.getUserResponse = { data: { user: { id: "user-1", email: "user@example.com" } }, error: null };
    auth.profileRow = row();

    const response = await handleMe(profileRequest("/api/me", "GET"), {
      env: SUPABASE_ENV,
      createClient: async () => auth,
    });
    const payload = await readBody(response);

    assert.equal(response.status, 200);
    assert.equal(payload.user.displayName, "Asha Menon");
    assert.equal(payload.user.createdAt, "2026-11-01T08:30:00.000Z");
  });

  it("reports a null creation date when no profile row is available", async () => {
    const auth = new FakeAuthClient();
    auth.getUserResponse = { data: { user: { id: "user-1", email: "user@example.com" } }, error: null };

    const response = await handleMe(profileRequest("/api/me", "GET"), {
      env: SUPABASE_ENV,
      createClient: async () => auth,
    });
    const payload = await readBody(response);

    assert.equal(payload.user.createdAt, null);
  });

  it("updates the display name in state only for an authenticated user", () => {
    const authenticated: AuthState = {
      status: "authenticated",
      user: { id: "user-1", email: "user@example.com", displayName: "Old" },
      error: null,
    };
    const updated = authReducer(authenticated, { type: "profile_updated", displayName: "New" });
    assert.equal(updated.user?.displayName, "New");
    assert.equal(updated.user?.email, "user@example.com");

    const anonymous: AuthState = { status: "anonymous", user: null, error: null };
    assert.deepEqual(authReducer(anonymous, { type: "profile_updated", displayName: "New" }), anonymous);
  });
});

/* ------------------------------------------------------------------ */
/* Local demo, wiring and security structure                           */
/* ------------------------------------------------------------------ */

describe("M10.2B.4 local demo compatibility", () => {
  it("keeps every route open when AUTH_MODE=local", () => {
    for (const pathname of ["/", "/profile", "/api/profile"]) {
      assert.deepEqual(
        decideRouteAccess({
          authMode: "local",
          method: "GET",
          pathname,
          session: "anonymous",
        }),
        { action: "allow" },
        pathname,
      );
    }
  });

  it("does not contact Supabase from the profile service in local mode", () => {
    const source = readSource("src/app/context/AuthContext.tsx");
    assert.match(source, /MOCK_PROFILE_DISABLED_MESSAGE/);
    assert.match(source, /Profile editing is not available in demo mode\./);
    assert.match(source, /if \(authMode !== "supabase"\) \{\s*return \{ ok: false, message: MOCK_PROFILE_DISABLED_MESSAGE \};/);
  });

  it("does not persist profile data in browser storage", () => {
    for (const relative of [
      "src/app/components/account/AccountSettingsCard.tsx",
      "src/app/context/AuthContext.tsx",
      "src/lib/profile/service.ts",
    ]) {
      const source = readSource(relative);
      // Matches real storage use, not the prose in comments that denies it.
      assert.doesNotMatch(source, /(?:local|session)Storage\s*[.[]/, relative);
    }
  });
});

describe("M10.2B.4 wiring and security boundaries", () => {
  it("exposes GET and PATCH from a dynamic route handler", () => {
    const source = readSource("src/app/api/profile/route.ts");
    assert.match(source, /export const dynamic = "force-dynamic"/);
    assert.match(source, /export async function GET/);
    assert.match(source, /export async function PATCH/);
    assert.match(source, /handleProfile/);
  });

  it("scopes the profile adapter to the session user and the display-name column", () => {
    const source = readSource("src/lib/profile/client-adapter.ts");
    assert.match(source, /\.eq\("user_id", userId\)/);
    assert.match(source, /\.update\(patch\)/);
    assert.match(source, /rpc\("ensure_user_profile"\)/);
    assert.match(source, /created_at, updated_at/);
    assert.doesNotMatch(source, /service_role|SERVICE_ROLE|sb_secret_/);
  });

  it("never references a service-role or secret key in the profile layer", () => {
    for (const relative of [
      "src/lib/profile/validation.ts",
      "src/lib/profile/service.ts",
      "src/lib/profile/endpoints.ts",
      "src/lib/profile/client-adapter.ts",
      "src/app/api/profile/route.ts",
    ]) {
      const source = readSource(relative);
      assert.doesNotMatch(source, /service_role|SERVICE_ROLE|sb_secret_|SUPABASE_SECRET/, relative);
    }
  });

  it("sends only the display name from the client", () => {
    const source = readSource("src/app/context/AuthContext.tsx");
    assert.match(source, /body: JSON\.stringify\(\{ displayName \}\)/);
    assert.match(source, /fetch\("\/api\/profile"/);
    assert.doesNotMatch(source, /body: JSON\.stringify\(\{[^}]*userId/);
  });

  it("renders the account card inside the profile settings view", () => {
    assert.equal(exists("src/app/components/account/AccountSettingsCard.tsx"), true);
    const view = readSource("src/app/components/views/ProfileSettingsView.tsx");
    assert.match(view, /<AccountSettingsCard \/>/);
    assert.match(view, /Demo workspace settings/);
  });

  it("shows no avatar upload, email change or verification badge it cannot back", () => {
    const card = readSource("src/app/components/account/AccountSettingsCard.tsx");
    assert.doesNotMatch(card, /type="file"|avatarUrl|uploadAvatar/);
    assert.doesNotMatch(card, />\s*Verified\s*</);
    assert.match(card, /Changing your email address is not available yet\./);
    assert.match(card, /readOnly/);
  });

  it("documents the milestone and its schema limits", () => {
    const docs = readSource("docs/M10_2B_AUTH_IMPLEMENTATION.md");
    assert.match(docs, /## 14\. M10\.2B\.4/);
    assert.match(docs, /avatar_url/);
    assert.match(docs, /display_name/);
  });
});
