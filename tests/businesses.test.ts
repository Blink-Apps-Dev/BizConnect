/**
 * M10.2C.1 — secure business creation and ownership.
 *
 * Everything runs through pure handlers with a fake session and a fake business
 * store: no Next.js runtime, no browser and no Supabase project. The remaining
 * assertions are structural, so the migration, the route, the adapter and the
 * view cannot silently drift from the guarantees tested here.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  BUSINESS_BODY_LIMIT_BYTES,
  BUSINESS_CATEGORIES,
  BUSINESS_DESCRIPTION_MAX_LENGTH,
  BUSINESS_NAME_MAX_LENGTH,
  CREATE_BUSINESS_FIELDS,
  normaliseBusinessText,
  validateBusinessCategory,
  validateBusinessDescription,
  validateBusinessInput,
  validateBusinessName,
} from "../src/lib/businesses/validation";
import {
  classifyStoreError,
  createBusiness,
  loadBusinesses,
  parseCreatedBusiness,
  parseOwnedBusinesses,
  type BusinessStore,
} from "../src/lib/businesses/service";
import {
  BUSINESSES_UNAVAILABLE_MESSAGE,
  BUSINESS_LIMIT_MESSAGE,
  BUSINESS_NAME_TAKEN_MESSAGE,
  handleBusinesses,
  type BusinessEndpointDeps,
} from "../src/lib/businesses/endpoints";
import { CREATE_BUSINESS_ARGS } from "../src/lib/businesses/client-adapter";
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

interface CreatedArgs {
  name: string;
  category: string;
  description: string;
}

class FakeBusinessStore implements BusinessStore {
  listCalls: string[] = [];
  createCalls: CreatedArgs[] = [];
  updateCalls: { businessId: string; input: unknown }[] = [];

  listResponse: { data: unknown; error: unknown } = { data: [], error: null };
  createResponse: { data: unknown; error: unknown } = { data: [], error: null };
  limitResponse: { data: unknown; error: unknown } = { data: 1, error: null };
  updateResponse: { data: unknown; error: unknown } = { data: [], error: null };

  async listOwned(userId: string) {
    this.listCalls.push(userId);
    return this.listResponse;
  }

  async create(input: CreatedArgs) {
    this.createCalls.push({ ...input });
    return this.createResponse;
  }

  async accountLimit() {
    return this.limitResponse;
  }

  async updateProfile(businessId: string, input: unknown) {
    this.updateCalls.push({ businessId, input });
    return this.updateResponse;
  }
}

class FakeAuthClient implements AuthClient {
  getUserResponse: { data: { user: AuthUser | null }; error: AuthErrorLike | null } = {
    data: { user: { id: "user-1", email: "founder@example.com" } },
    error: null,
  };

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
    return { data: null, error: null };
  }
  async ensureProfile() {
    return { error: null };
  }
}

function depsFor(
  auth: AuthClient,
  businesses: BusinessStore,
  env: Record<string, string | undefined> = SUPABASE_ENV,
): BusinessEndpointDeps {
  return {
    env,
    createClient: async () => ({ auth, businesses }),
  };
}

function ownedRow(overrides: Record<string, unknown> = {}) {
  return {
    business_id: "biz-1",
    role: "owner",
    status: "active",
    businesses: {
      id: "biz-1",
      name: "Priya Design Studio",
      status: "active",
      created_at: "2026-11-19T09:00:00.000Z",
      business_profiles: {
        handle: "priya-design-studio",
        category: "Creative & Design",
        tagline: "Brand identity for small shops.",
        city: "Pune",
        region: "Maharashtra",
        country_code: "IN",
        currency: "INR",
      },
    },
    ...overrides,
  };
}

function createdRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "biz-1",
    name: "Priya Design Studio",
    handle: "priya-design-studio",
    category: "Creative & Design",
    description: "Brand identity for small shops.",
    role: "owner",
    created_at: "2026-11-19T09:00:00.000Z",
    ...overrides,
  };
}

interface RequestOptions {
  body?: unknown;
  raw?: string;
  omitOrigin?: boolean;
  omitContentType?: boolean;
  headers?: Record<string, string>;
}

function apiRequest(urlPath: string, method: string, options: RequestOptions = {}): Request {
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

function readSource(relative: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relative), "utf8");
}

function exists(relative: string): boolean {
  return fs.existsSync(path.join(REPO_ROOT, relative));
}

/* ------------------------------------------------------------------ */
/* Validation                                                          */
/* ------------------------------------------------------------------ */

describe("M10.2C.1 business name validation", () => {
  it("trims and collapses whitespace so the stored name is one clean line", () => {
    assert.equal(normaliseBusinessText("  Priya \n\t Design  Studio "), "Priya Design Studio");
    assert.equal(normaliseBusinessText("Cafe\u00a0B"), "Cafe B");
  });

  it("treats non-strings as empty", () => {
    for (const value of [undefined, null, 12, {}, []]) {
      assert.equal(normaliseBusinessText(value), "");
    }
  });

  it("accepts the shortest and longest legal names", () => {
    const short = validateBusinessName("AB");
    assert.equal(short.ok, true);
    assert.equal(short.ok ? short.value : "", "AB");

    const long = validateBusinessName("x".repeat(BUSINESS_NAME_MAX_LENGTH));
    assert.equal(long.ok, true);
  });

  it("rejects a single character, empty and whitespace-only names", () => {
    for (const value of ["", "   ", "A", "\n\t"]) {
      const result = validateBusinessName(value);
      assert.equal(result.ok, false, JSON.stringify(value));
      assert.match(result.ok ? "" : result.error, /business name|at least/i);
    }
  });

  it("rejects names longer than the database column allows", () => {
    const result = validateBusinessName("x".repeat(BUSINESS_NAME_MAX_LENGTH + 1));
    assert.equal(result.ok, false);
    assert.match(result.ok ? "" : result.error, /120 characters or fewer/);
  });

  it("rejects control characters and non-string input", () => {
    const control = validateBusinessName("Cafe\u0007B");
    assert.equal(control.ok, false);

    const number = validateBusinessName(42);
    assert.equal(number.ok, false);
    assert.match(number.ok ? "" : number.error, /Enter a business name/);
  });
});

describe("M10.2C.1 category and description validation", () => {
  it("accepts every category the form offers", () => {
    for (const category of BUSINESS_CATEGORIES) {
      const result = validateBusinessCategory(category);
      assert.equal(result.ok, true, category);
      assert.equal(result.ok ? result.value : "", category);
    }
  });

  it("rejects a category the form does not offer", () => {
    const result = validateBusinessCategory("Intergalactic Mining");
    assert.equal(result.ok, false);
    assert.match(result.ok ? "" : result.error, /listed categories/);
  });

  it("rejects an empty or non-string category", () => {
    for (const value of ["", "   ", undefined, 5]) {
      const result = validateBusinessCategory(value);
      assert.equal(result.ok, false, String(value));
    }
  });

  it("treats an absent description as an empty optional value", () => {
    assert.deepEqual(validateBusinessDescription(undefined), { ok: true, value: "" });
    assert.deepEqual(validateBusinessDescription(null), { ok: true, value: "" });
  });

  it("accepts a description at the tagline limit and rejects one byte over", () => {
    const ok = validateBusinessDescription("x".repeat(BUSINESS_DESCRIPTION_MAX_LENGTH));
    assert.equal(ok.ok, true);

    const tooLong = validateBusinessDescription(
      "x".repeat(BUSINESS_DESCRIPTION_MAX_LENGTH + 1),
    );
    assert.equal(tooLong.ok, false);
    assert.match(tooLong.ok ? "" : tooLong.error, /280 characters or fewer/);
  });
});

describe("M10.2C.1 creation payload", () => {
  it("returns the normalised values it will send", () => {
    const result = validateBusinessInput({
      name: "  Cafe   B ",
      category: "Food & Beverage",
      description: "  Coffee   and bread. ",
    });
    assert.equal(result.ok, true);
    assert.deepEqual(result.ok ? result.value : null, {
      name: "Cafe B",
      category: "Food & Beverage",
      description: "Coffee and bread.",
    });
  });

  it("rejects a missing name", () => {
    const result = validateBusinessInput({ category: "Other" });
    assert.equal(result.ok, false);
    assert.equal(result.ok ? "" : result.code, "invalid_input");
    assert.deepEqual(result.ok ? [] : result.errors, [
      { field: "name", message: "Enter a business name." },
    ]);
  });

  it("reports every invalid field at once", () => {
    const result = validateBusinessInput({ name: "A", category: "Nope", description: "y".repeat(400) });
    assert.equal(result.ok, false);
    const fields = result.ok ? [] : result.errors.map((error) => error.field);
    assert.deepEqual(fields, ["name", "category", "description"]);
  });

  it("rejects arrays, null, primitives and absent bodies", () => {
    for (const value of [[], null, "Cafe B", 7, undefined]) {
      const result = validateBusinessInput(value);
      assert.equal(result.ok, false, String(value));
      assert.equal(result.ok ? "" : result.code, "invalid_input");
    }
  });

  it("rejects ownership, identity, plan and role fields instead of dropping them", () => {
    for (const payload of [
      { name: "Cafe B", category: "Other", ownerId: "user-2" },
      { name: "Cafe B", category: "Other", owner_id: "user-2" },
      { name: "Cafe B", category: "Other", userId: "user-2" },
      { name: "Cafe B", category: "Other", user_id: "user-2" },
      { name: "Cafe B", category: "Other", businessId: "biz-9" },
      { name: "Cafe B", category: "Other", role: "owner" },
      { name: "Cafe B", category: "Other", plan: "premium" },
      { name: "Cafe B", category: "Other", businessLimit: 99 },
      { name: "Cafe B", category: "Other", billingAccountId: "ba-1" },
    ]) {
      const result = validateBusinessInput(payload);
      assert.equal(result.ok, false, JSON.stringify(payload));
      assert.equal(result.ok ? "" : result.code, "unsupported_field");
      assert.equal(
        result.ok ? "" : result.message,
        "Only the business name, category and description can be sent.",
      );
    }
  });

  it("keeps the accepted field list to the three documented keys", () => {
    assert.deepEqual([...CREATE_BUSINESS_FIELDS], ["name", "category", "description"]);
  });
});

/* ------------------------------------------------------------------ */
/* Service                                                             */
/* ------------------------------------------------------------------ */

describe("M10.2C.1 response parsing", () => {
  it("parses the single-row set the create function returns", () => {
    assert.deepEqual(parseCreatedBusiness([createdRow()]), {
      id: "biz-1",
      name: "Priya Design Studio",
      handle: "priya-design-studio",
      category: "Creative & Design",
      description: "Brand identity for small shops.",
      city: "",
      region: "",
      countryCode: "IN",
      currency: "INR",
      role: "owner",
      status: "active",
      createdAt: "2026-11-19T09:00:00.000Z",
    });
  });

  it("accepts an object instead of an array and rejects rows without an id", () => {
    assert.equal(parseCreatedBusiness(createdRow())?.id, "biz-1");
    assert.equal(parseCreatedBusiness([{ name: "No id" }]), null);
    assert.equal(parseCreatedBusiness(null), null);
    assert.equal(parseCreatedBusiness([]), null);
  });

  it("parses embedded business and profile rows from the membership list", () => {
    assert.deepEqual(parseOwnedBusinesses([ownedRow()]), [
      {
        id: "biz-1",
        name: "Priya Design Studio",
        handle: "priya-design-studio",
        category: "Creative & Design",
        description: "Brand identity for small shops.",
        city: "Pune",
        region: "Maharashtra",
        countryCode: "IN",
        currency: "INR",
        role: "owner",
        status: "active",
        createdAt: "2026-11-19T09:00:00.000Z",
      },
    ]);
  });

  it("tolerates a one-item embed array and skips unusable rows", () => {
    const row = ownedRow({
      businesses: [
        {
          id: "biz-2",
          name: "Cafe B",
          business_profiles: [{ handle: "cafe-b", category: "Food & Beverage", tagline: "" }],
        },
      ],
    });
    const parsed = parseOwnedBusinesses([row, { role: "owner" }, null]);
    assert.equal(parsed.length, 1);
    assert.equal(parsed[0]?.id, "biz-2");
    assert.equal(parsed[0]?.handle, "cafe-b");
    assert.equal(parsed[0]?.status, "active");
  });
});

describe("M10.2C.1 database error classification", () => {
  it("recognises the plan-limit refusal", () => {
    assert.equal(
      classifyStoreError({ code: "P0001", message: "business_limit_reached" }),
      "limit",
    );
  });

  it("recognises an authentication refusal", () => {
    assert.equal(classifyStoreError({ code: "42501", message: "Not authenticated" }), "unauthenticated");
  });

  it("recognises invalid input raised by the function", () => {
    assert.equal(
      classifyStoreError({ code: "22023", message: "invalid_business_name" }),
      "invalid",
    );
  });

  it("recognises the duplicate-name unique violation only", () => {
    assert.equal(
      classifyStoreError({
        code: "23505",
        message:
          'duplicate key value violates unique constraint "businesses_billing_account_name_lower_key"',
      }),
      "name_taken",
    );
    assert.equal(
      classifyStoreError({
        code: "23505",
        message:
          'duplicate key value violates unique constraint "business_profiles_handle_lower_key"',
      }),
      "other",
    );
  });

  it("treats anything unrecognised as a generic failure", () => {
    for (const value of [null, undefined, "boom", { code: "PGRST202" }]) {
      assert.equal(classifyStoreError(value), "other");
    }
  });
});

describe("M10.2C.1 business service", () => {
  it("loads owned businesses and the plan limit for the verified user", async () => {
    const store = new FakeBusinessStore();
    store.listResponse = { data: [ownedRow()], error: null };
    store.limitResponse = { data: 1, error: null };

    const outcome = await loadBusinesses(store, "user-1");
    assert.equal(outcome.kind, "ok");
    if (outcome.kind !== "ok") return;
    assert.equal(outcome.businesses.length, 1);
    assert.deepEqual(outcome.limit, { accountLimit: 1, owned: 1, canCreate: false });
    assert.deepEqual(store.listCalls, ["user-1"]);
  });

  it("reports an empty account as creatable rather than unavailable", async () => {
    const store = new FakeBusinessStore();
    const outcome = await loadBusinesses(store, "user-1");
    assert.equal(outcome.kind, "ok");
    assert.deepEqual(outcome.kind === "ok" ? outcome.limit : null, {
      accountLimit: 1,
      owned: 0,
      canCreate: true,
    });
  });

  it("falls back to the Free limit when the limit read is not a usable number", async () => {
    const store = new FakeBusinessStore();
    store.limitResponse = { data: "not-a-number", error: null };
    const outcome = await loadBusinesses(store, "user-1");
    assert.equal(outcome.kind === "ok" ? outcome.limit.accountLimit : -1, 1);
  });

  it("reports a failed list or limit read as unavailable, never as an empty account", async () => {
    const listFailure = new FakeBusinessStore();
    listFailure.listResponse = { data: null, error: { message: "boom" } };
    assert.equal((await loadBusinesses(listFailure, "user-1")).kind, "unavailable");

    const limitFailure = new FakeBusinessStore();
    limitFailure.limitResponse = { data: null, error: { message: "boom" } };
    assert.equal((await loadBusinesses(limitFailure, "user-1")).kind, "unavailable");
  });

  it("classifies a thrown store as unavailable", async () => {
    const store: BusinessStore = {
      async listOwned() {
        throw new Error("network");
      },
      async create() {
        throw new Error("network");
      },
      async accountLimit() {
        throw new Error("network");
      },
      async updateProfile() {
        throw new Error("network");
      },
    };
    assert.equal((await loadBusinesses(store, "user-1")).kind, "unavailable");
    assert.equal((await createBusiness(store, {
      name: "Cafe B",
      category: "Other",
      description: "",
    })).kind, "unavailable");
  });

  it("creates a business and returns the stored row", async () => {
    const store = new FakeBusinessStore();
    store.createResponse = { data: [createdRow()], error: null };

    const outcome = await createBusiness(store, {
      name: "  Priya Design Studio ",
      category: "Creative & Design",
      description: " Brand identity for small shops. ",
    });

    assert.equal(outcome.kind, "created");
    assert.equal(outcome.kind === "created" ? outcome.business.id : "", "biz-1");
    assert.deepEqual(store.createCalls, [
      {
        name: "Priya Design Studio",
        category: "Creative & Design",
        description: "Brand identity for small shops.",
      },
    ]);
  });

  it("never reaches the database for an invalid payload", async () => {
    const store = new FakeBusinessStore();
    const outcome = await createBusiness(store, { name: "A", category: "Nope" });
    assert.equal(outcome.kind, "invalid");
    assert.equal(store.createCalls.length, 0);
  });

  it("maps the plan refusal, duplicate name and lost session to distinct outcomes", async () => {
    const limit = new FakeBusinessStore();
    limit.createResponse = { data: null, error: { code: "P0001", message: "business_limit_reached" } };
    assert.equal(
      (await createBusiness(limit, { name: "Cafe B", category: "Other", description: "" })).kind,
      "limit_reached",
    );

    const duplicate = new FakeBusinessStore();
    duplicate.createResponse = {
      data: null,
      error: { code: "23505", message: "duplicate key ... businesses_billing_account_name_lower_key" },
    };
    assert.equal(
      (await createBusiness(duplicate, { name: "Cafe B", category: "Other", description: "" })).kind,
      "name_taken",
    );

    const anonymous = new FakeBusinessStore();
    anonymous.createResponse = { data: null, error: { code: "42501", message: "Not authenticated" } };
    assert.equal(
      (await createBusiness(anonymous, { name: "Cafe B", category: "Other", description: "" })).kind,
      "unauthenticated",
    );
  });

  it("does not report success when the function returns no row", async () => {
    const store = new FakeBusinessStore();
    store.createResponse = { data: [], error: null };
    const outcome = await createBusiness(store, {
      name: "Cafe B",
      category: "Other",
      description: "",
    });
    assert.equal(outcome.kind, "unavailable");
  });
});

/* ------------------------------------------------------------------ */
/* Endpoint                                                            */
/* ------------------------------------------------------------------ */

describe("M10.2C.1 GET /api/businesses", () => {
  it("answers 401 for a signed-out visitor", async () => {
    const auth = new FakeAuthClient();
    auth.getUserResponse = { data: { user: null }, error: null };
    const response = await handleBusinesses(
      apiRequest("/api/businesses", "GET"),
      depsFor(auth, new FakeBusinessStore()),
    );
    assert.equal(response.status, 401);
    assert.equal((await readBody(response)).error.code, "unauthenticated");
  });

  it("answers 503 when authentication is not configured", async () => {
    const response = await handleBusinesses(
      apiRequest("/api/businesses", "GET"),
      depsFor(new FakeAuthClient(), new FakeBusinessStore(), { AUTH_MODE: "local" }),
    );
    assert.equal(response.status, 503);
    assert.equal((await readBody(response)).error.code, "auth_not_configured");
  });

  it("returns the caller's businesses and plan limit with no caching", async () => {
    const store = new FakeBusinessStore();
    store.listResponse = { data: [ownedRow()], error: null };
    store.limitResponse = { data: 1, error: null };

    const response = await handleBusinesses(
      apiRequest("/api/businesses", "GET"),
      depsFor(new FakeAuthClient(), store),
    );

    assert.equal(response.status, 200);
    assert.match(response.headers.get("cache-control") ?? "", /no-store/);
    const body = await readBody(response);
    assert.equal(body.businesses.length, 1);
    assert.equal(body.businesses[0].name, "Priya Design Studio");
    assert.deepEqual(body.limit, { accountLimit: 1, owned: 1, canCreate: false });
    // The row identity comes from the verified session, never from the request.
    assert.deepEqual(store.listCalls, ["user-1"]);
  });

  it("answers 503 with a safe message when the store fails", async () => {
    const store = new FakeBusinessStore();
    store.listResponse = { data: null, error: { message: "boom" } };
    const response = await handleBusinesses(
      apiRequest("/api/businesses", "GET"),
      depsFor(new FakeAuthClient(), store),
    );
    assert.equal(response.status, 503);
    const body = await readBody(response);
    assert.equal(body.error.message, BUSINESSES_UNAVAILABLE_MESSAGE);
    assert.doesNotMatch(JSON.stringify(body), /boom/);
  });
});

describe("M10.2C.1 POST /api/businesses", () => {
  const valid = { name: "Cafe B", category: "Food & Beverage", description: "Coffee and bread." };

  it("creates a business and answers 201 with the stored row", async () => {
    const store = new FakeBusinessStore();
    store.createResponse = { data: [createdRow({ id: "biz-new", name: "Cafe B" })], error: null };

    const response = await handleBusinesses(
      apiRequest("/api/businesses", "POST", { body: valid }),
      depsFor(new FakeAuthClient(), store),
    );

    assert.equal(response.status, 201);
    const body = await readBody(response);
    assert.equal(body.business.id, "biz-new");
    assert.equal(body.business.role, "owner");
    // Only the three user-entered fields are sent; ownership is server-side.
    assert.deepEqual(store.createCalls, [
      { name: "Cafe B", category: "Food & Beverage", description: "Coffee and bread." },
    ]);
  });

  it("rejects a cross-site POST before touching the store", async () => {
    const store = new FakeBusinessStore();
    const response = await handleBusinesses(
      apiRequest("/api/businesses", "POST", { body: valid, omitOrigin: true }),
      depsFor(new FakeAuthClient(), store),
    );
    assert.equal(response.status, 403);
    assert.equal((await readBody(response)).error.code, "untrusted_origin");
    assert.equal(store.createCalls.length, 0);
  });

  it("rejects a non-JSON content type", async () => {
    const response = await handleBusinesses(
      apiRequest("/api/businesses", "POST", {
        body: valid,
        omitContentType: true,
        headers: { "content-type": "text/plain" },
      }),
      depsFor(new FakeAuthClient(), new FakeBusinessStore()),
    );
    assert.equal(response.status, 415);
  });

  it("rejects a body larger than the endpoint limit", async () => {
    const response = await handleBusinesses(
      apiRequest("/api/businesses", "POST", {
        raw: JSON.stringify({ name: "x".repeat(BUSINESS_BODY_LIMIT_BYTES + 10), category: "Other" }),
      }),
      depsFor(new FakeAuthClient(), new FakeBusinessStore()),
    );
    assert.equal(response.status, 413);
    assert.equal((await readBody(response)).error.code, "payload_too_large");
  });

  it("rejects malformed JSON", async () => {
    const response = await handleBusinesses(
      apiRequest("/api/businesses", "POST", { raw: "{not json" }),
      depsFor(new FakeAuthClient(), new FakeBusinessStore()),
    );
    assert.equal(response.status, 400);
    assert.equal((await readBody(response)).error.code, "invalid_json");
  });

  it("answers 422 with field errors for invalid input", async () => {
    const store = new FakeBusinessStore();
    const response = await handleBusinesses(
      apiRequest("/api/businesses", "POST", {
        body: { name: "", category: "Food & Beverage" },
      }),
      depsFor(new FakeAuthClient(), store),
    );

    assert.equal(response.status, 422);
    const body = await readBody(response);
    assert.equal(body.error.code, "invalid_input");
    assert.deepEqual(body.error.fields, [
      { field: "name", message: "Enter a business name." },
    ]);
    assert.equal(store.createCalls.length, 0);
  });

  it("answers 422 when the body tries to choose an owner or a limit", async () => {
    const store = new FakeBusinessStore();
    const response = await handleBusinesses(
      apiRequest("/api/businesses", "POST", {
        body: { ...valid, ownerId: "another-user" },
      }),
      depsFor(new FakeAuthClient(), store),
    );

    assert.equal(response.status, 422);
    assert.equal((await readBody(response)).error.code, "unsupported_field");
    assert.equal(store.createCalls.length, 0);
  });

  it("answers 409 when the plan allowance is used up", async () => {
    const store = new FakeBusinessStore();
    store.createResponse = {
      data: null,
      error: { code: "P0001", message: "business_limit_reached" },
    };
    const response = await handleBusinesses(
      apiRequest("/api/businesses", "POST", { body: valid }),
      depsFor(new FakeAuthClient(), store),
    );

    assert.equal(response.status, 409);
    const body = await readBody(response);
    assert.equal(body.error.code, "business_limit_reached");
    assert.equal(body.error.message, BUSINESS_LIMIT_MESSAGE);
  });

  it("answers 409 when the name is already used on this account", async () => {
    const store = new FakeBusinessStore();
    store.createResponse = {
      data: null,
      error: {
        code: "23505",
        message: 'duplicate key value violates unique constraint "businesses_billing_account_name_lower_key"',
      },
    };
    const response = await handleBusinesses(
      apiRequest("/api/businesses", "POST", { body: valid }),
      depsFor(new FakeAuthClient(), store),
    );

    assert.equal(response.status, 409);
    assert.equal((await readBody(response)).error.message, BUSINESS_NAME_TAKEN_MESSAGE);
  });

  it("answers 401 when the database refuses the session and 503 on a provider failure", async () => {
    const refused = new FakeBusinessStore();
    refused.createResponse = { data: null, error: { code: "42501" } };
    const unauthorised = await handleBusinesses(
      apiRequest("/api/businesses", "POST", { body: valid }),
      depsFor(new FakeAuthClient(), refused),
    );
    assert.equal(unauthorised.status, 401);

    const broken = new FakeBusinessStore();
    broken.createResponse = { data: null, error: { code: "XX000", message: "internal" } };
    const unavailable = await handleBusinesses(
      apiRequest("/api/businesses", "POST", { body: valid }),
      depsFor(new FakeAuthClient(), broken),
    );
    assert.equal(unavailable.status, 503);
    assert.doesNotMatch(JSON.stringify(await readBody(unavailable)), /internal/);
  });

  it("answers 405 with an Allow header for an unsupported method", async () => {
    const response = await handleBusinesses(
      apiRequest("/api/businesses", "PUT", { body: valid }),
      depsFor(new FakeAuthClient(), new FakeBusinessStore()),
    );
    assert.equal(response.status, 405);
    assert.equal(response.headers.get("allow"), "GET, POST");
  });
});

/* ------------------------------------------------------------------ */
/* Wiring and security boundaries                                      */
/* ------------------------------------------------------------------ */

describe("M10.2C.1 database migration", () => {
  const migrationPath = "supabase/migrations/20261119120000_business_creation.sql";

  it("exists as a forward-only migration", () => {
    assert.equal(exists(migrationPath), true);
    const sql = readSource(migrationPath);
    assert.match(sql, /create or replace function public\.create_business/);
    assert.match(sql, /returns table/);
  });

  it("runs the creation function as SECURITY DEFINER with an empty search_path", () => {
    const sql = readSource(migrationPath);
    assert.match(sql, /security definer/);
    assert.match(sql, /set search_path = ''/);
    assert.doesNotMatch(sql, /set search_path = public/);
  });

  it("derives ownership from auth.uid() and accepts no owner parameter", () => {
    const sql = readSource(migrationPath);
    assert.match(sql, /v_user_id uuid := auth\.uid\(\)/);
    assert.match(sql, /insert into public\.business_memberships \(business_id, user_id, role, status\)\s*\n\s*values \(v_business_id, v_user_id, 'owner', 'active'\)/);
    assert.doesNotMatch(sql, /p_owner/i);
    assert.doesNotMatch(sql, /p_user_id/i);
  });

  it("locks per user and enforces the limit before writing", () => {
    const sql = readSource(migrationPath);
    assert.match(sql, /pg_advisory_xact_lock/);
    assert.match(sql, /if v_owned >= v_limit then/);
    assert.match(sql, /business_limit_reached/);
  });

  it("reads the limit from plan entitlements instead of hard-coding a tier", () => {
    const sql = readSource(migrationPath);
    assert.match(sql, /entitlements ->> 'businessLimit'/);
    assert.match(sql, /from public\.subscriptions s/);
    assert.match(sql, /join public\.plan_versions pv/);
  });

  it("grants execution only to authenticated and never to anon", () => {
    const sql = readSource(migrationPath);
    assert.match(sql, /revoke all on function public\.create_business\(text, text, text\)\s*\n\s*from public, anon, authenticated;/);
    assert.match(sql, /grant execute on function public\.create_business\(text, text, text\) to authenticated;/);
    assert.doesNotMatch(sql, /grant execute .* to anon/i);
    assert.doesNotMatch(sql, /service_role/);
  });

  it("adds the two invariants that survive a bypassed function", () => {
    const sql = readSource(migrationPath);
    assert.match(sql, /billing_accounts_one_active_per_owner_idx/);
    assert.match(sql, /businesses_billing_account_name_lower_key/);
  });
});

describe("M10.2C.1 wiring and safety", () => {
  it("exposes the route with a forced-dynamic, uncached handler", () => {
    const route = readSource("src/app/api/businesses/route.ts");
    assert.match(route, /export const dynamic = "force-dynamic"/);
    assert.match(route, /export async function GET/);
    assert.match(route, /export async function POST/);
    assert.match(route, /handleBusinesses/);
  });

  it("uses the user-scoped client and a create RPC with no owner argument", () => {
    const adapter = readSource("src/lib/businesses/client-adapter.ts");
    assert.match(adapter, /SupabaseClient/);
    assert.match(adapter, /\.rpc\("create_business"/);
    assert.match(adapter, /p_name: input\.name/);
    assert.match(adapter, /p_category: input\.category/);
    assert.match(adapter, /p_description: input\.description/);
    assert.deepEqual([...CREATE_BUSINESS_ARGS], [
      "p_name",
      "p_category",
      "p_description",
    ]);
    assert.doesNotMatch(adapter, /p_owner|p_user_id|p_billing_account/i);
    assert.doesNotMatch(adapter, /service_role|SERVICE_ROLE/);
    assert.match(adapter, /\.eq\("user_id", userId\)/);
  });

  it("uses only the server Supabase client, never a browser or admin key", () => {
    const route = readSource("src/app/api/businesses/route.ts");
    assert.match(route, /createSupabaseServerClient/);
    assert.doesNotMatch(route, /createClient\(/);
    assert.doesNotMatch(route, /SERVICE_ROLE|service_role/);

    for (const file of [
      "src/lib/businesses/validation.ts",
      "src/lib/businesses/service.ts",
      "src/lib/businesses/endpoints.ts",
      "src/lib/businesses/client-adapter.ts",
    ]) {
      const source = readSource(file);
      assert.doesNotMatch(source, /SUPABASE_SERVICE|service_role/i, file);
    }
  });

  it("keeps the business screen free of browser storage and fake data", () => {
    const view = readSource("src/app/components/views/BusinessView.tsx");
    assert.doesNotMatch(view, /localStorage|sessionStorage/);
    assert.doesNotMatch(view, /mockBusiness|sampleBusiness|demoBusiness/);
    assert.match(view, /fetch\("\/api\/businesses"/);
    assert.match(view, /method: "POST"/);
  });

  it("renders an empty state, the allowance state and a detail route", () => {
    const view = readSource("src/app/components/views/BusinessView.tsx");
    assert.match(view, /You have no business yet/);
    assert.match(view, /Business allowance reached/);
    assert.match(view, /All businesses/);
    assert.match(view, /role="alert"/);
    assert.match(view, /aria-busy/);
  });

  it("is reachable from the app shell", () => {
    assert.match(readSource("src/app/page.tsx"), /business: BusinessView/);
    assert.match(
      readSource("src/app/components/layout/Sidebar.tsx"),
      /\{ id: "business", label: "Business", icon: Briefcase \}/,
    );
    assert.match(readSource("src/app/context/AppContext.tsx"), /\| "business"/);
  });
});
