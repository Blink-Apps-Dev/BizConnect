/**
 * M10.2C.2 — business data foundation.
 *
 * Covers decimal-safe money handling, product/service validation and service
 * outcomes, the profile update service, both route surfaces, and structural
 * checks on the migration, the routes, the adapters and the screens.
 *
 * Everything runs through pure handlers with fake sessions and fake stores: no
 * Next.js runtime, no browser and no Supabase project.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  CREATE_PRODUCT_FIELDS,
  MAX_PRICE_MINOR_UNITS,
  PRODUCT_BODY_LIMIT_BYTES,
  PRODUCT_DESCRIPTION_MAX_LENGTH,
  PRODUCT_NAME_MAX_LENGTH,
  UPDATE_PRODUCT_FIELDS,
  formatMinorUnits,
  parseMoneyToMinorUnits,
  toMoneyInputValue,
  validateProductInput,
} from "../src/lib/catalog/validation";
import {
  classifyCatalogError,
  createProduct,
  loadProducts,
  parseProduct,
  parseProductMutation,
  parseProducts,
  updateProduct,
  type BusinessProduct,
  type CatalogStore,
} from "../src/lib/catalog/service";
import {
  BUSINESS_NOT_FOUND_MESSAGE,
  PRODUCT_NAME_TAKEN_MESSAGE,
  PRODUCT_NOT_FOUND_MESSAGE,
  PRODUCT_NOT_PERMITTED_MESSAGE,
  PRODUCTS_UNAVAILABLE_MESSAGE,
  handleProduct,
  handleProducts,
  type CatalogEndpointDeps,
} from "../src/lib/catalog/endpoints";
import {
  CREATE_PRODUCT_RPC_ARGS,
  UPDATE_PRODUCT_RPC_ARGS,
  asCatalogStore,
} from "../src/lib/catalog/client-adapter";
import {
  updateBusinessProfile,
  type BusinessStore,
} from "../src/lib/businesses/service";
import {
  BUSINESS_NOT_PERMITTED_MESSAGE,
  handleBusinessProfile,
  type BusinessEndpointDeps,
} from "../src/lib/businesses/endpoints";
import { UPDATE_BUSINESS_PROFILE_ARGS, asBusinessStore } from "../src/lib/businesses/client-adapter";
import {
  UPDATE_BUSINESS_PROFILE_FIELDS,
  validateBusinessProfileInput,
} from "../src/lib/businesses/validation";
import type { AuthClient, AuthErrorLike, AuthUser } from "../src/lib/auth/service";

const REPO_ROOT = path.resolve(__dirname, "..", "..");
const ORIGIN = "https://bizconnect.test";
const SUPABASE_ENV = {
  AUTH_MODE: "supabase",
  NEXT_PUBLIC_SUPABASE_URL: "https://example-project.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_placeholder_for_tests",
};
const BIZ = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const PRODUCT_ID = "11111111-1111-1111-1111-111111111111";

/* ------------------------------------------------------------------ */
/* Fakes                                                               */
/* ------------------------------------------------------------------ */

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

interface CreateArgs {
  businessId: string;
  input: { name: string; priceMinorUnits: number; archived: boolean; currency: string };
}

class FakeCatalogStore implements CatalogStore {
  listCalls: string[] = [];
  createCalls: CreateArgs[] = [];
  updateCalls: (CreateArgs & { productId: string })[] = [];

  listResponse: { data: unknown; error: unknown } = { data: [], error: null };
  createResponse: { data: unknown; error: unknown } = { data: [], error: null };
  updateResponse: { data: unknown; error: unknown } = { data: [], error: null };

  async list(businessId: string) {
    this.listCalls.push(businessId);
    return this.listResponse;
  }

  async create(businessId: string, input: any) {
    this.createCalls.push({ businessId, input });
    return this.createResponse;
  }

  async update(businessId: string, productId: string, input: any) {
    this.updateCalls.push({ businessId, productId, input });
    return this.updateResponse;
  }
}

class FakeBusinessStore implements BusinessStore {
  updateCalls: { businessId: string; input: unknown }[] = [];
  updateResponse: { data: unknown; error: unknown } = { data: [], error: null };

  async listOwned() {
    return { data: [], error: null };
  }
  async create() {
    return { data: [], error: null };
  }
  async accountLimit() {
    return { data: 1, error: null };
  }
  async updateProfile(businessId: string, input: unknown) {
    this.updateCalls.push({ businessId, input });
    return this.updateResponse;
  }
}

function catalogDeps(
  auth: AuthClient,
  catalog: CatalogStore,
  env: Record<string, string | undefined> = SUPABASE_ENV,
): CatalogEndpointDeps {
  return { env, createClient: async () => ({ auth, catalog }) };
}

function businessDeps(
  auth: AuthClient,
  businesses: BusinessStore,
  env: Record<string, string | undefined> = SUPABASE_ENV,
): BusinessEndpointDeps {
  return { env, createClient: async () => ({ auth, businesses }) };
}

function productRow(overrides: Record<string, unknown> = {}) {
  return {
    id: PRODUCT_ID,
    business_id: BIZ,
    name: "Cotton tote bag",
    description: "Heavy cotton, screen printed.",
    item_type: "product",
    price_minor_units: 125050,
    currency: "INR",
    is_available: true,
    archived_at: null,
    created_at: "2026-11-19T10:00:00.000Z",
    updated_at: "2026-11-19T10:00:00.000Z",
    ...overrides,
  };
}

function profileRow(overrides: Record<string, unknown> = {}) {
  return {
    business_id: BIZ,
    name: "Bloom Boutique",
    handle: "bloom-boutique",
    category: "Retail & E-commerce",
    description: "Handmade textiles.",
    city: "Pune",
    region: "Maharashtra",
    country_code: "IN",
    currency: "INR",
    role: "owner",
    status: "active",
    created_at: "2026-11-19T09:00:00.000Z",
    ...overrides,
  };
}

interface RequestOptions {
  body?: unknown;
  raw?: string;
  omitOrigin?: boolean;
  omitContentType?: boolean;
}

function apiRequest(urlPath: string, method: string, options: RequestOptions = {}): Request {
  const headers = new Headers();
  headers.set("host", "bizconnect.test");
  if (!options.omitOrigin) headers.set("origin", ORIGIN);
  if (!options.omitContentType) headers.set("content-type", "application/json");

  const upper = method.toUpperCase();
  const body =
    upper === "GET" || upper === "HEAD"
      ? undefined
      : options.raw ?? JSON.stringify(options.body ?? {});

  return new Request(`${ORIGIN}${urlPath}`, { method: upper, headers, body });
}

function readSource(relative: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relative), "utf8");
}

function exists(relative: string): boolean {
  return fs.existsSync(path.join(REPO_ROOT, relative));
}

const VALID_PRODUCT = {
  name: "Cotton tote bag",
  description: "Heavy cotton.",
  itemType: "product",
  price: "1250.50",
  currency: "INR",
  isAvailable: true,
};

/* ------------------------------------------------------------------ */
/* Money                                                              */
/* ------------------------------------------------------------------ */

describe("M10.2C.2 money parsing", () => {
  it("converts a decimal string to integer minor units", () => {
    assert.deepEqual(parseMoneyToMinorUnits("1250"), { ok: true, minorUnits: 125000 });
    assert.deepEqual(parseMoneyToMinorUnits("1250.5"), { ok: true, minorUnits: 125050 });
    assert.deepEqual(parseMoneyToMinorUnits("0.99"), { ok: true, minorUnits: 99 });
    assert.deepEqual(parseMoneyToMinorUnits(" 12 "), { ok: true, minorUnits: 1200 });
    assert.deepEqual(parseMoneyToMinorUnits("0007.05"), { ok: true, minorUnits: 705 });
  });

  it("treats an empty price as free rather than as an error", () => {
    assert.deepEqual(parseMoneyToMinorUnits(""), { ok: true, minorUnits: 0 });
    assert.deepEqual(parseMoneyToMinorUnits("   "), { ok: true, minorUnits: 0 });
  });

  it("does not inherit floating-point error", () => {
    // 0.29 * 100 is 28.999999999999996 in IEEE-754 arithmetic.
    assert.deepEqual(parseMoneyToMinorUnits("0.29"), { ok: true, minorUnits: 29 });
    assert.deepEqual(parseMoneyToMinorUnits("1.15"), { ok: true, minorUnits: 115 });
    assert.deepEqual(parseMoneyToMinorUnits("8.20"), { ok: true, minorUnits: 820 });
  });

  it("rejects a third decimal, a negative value, grouping or exponent notation", () => {
    for (const value of ["1.234", "-1", "1,250", "1e3", "12.", ".5", "abc", "+5"]) {
      const parsed = parseMoneyToMinorUnits(value);
      assert.equal(parsed.ok, false, value);
    }
  });

  it("rejects non-strings so a float cannot slip in through the API", () => {
    for (const value of [1250, 12.5, null, undefined, {}, []]) {
      assert.equal(parseMoneyToMinorUnits(value).ok, false, String(value));
    }
  });

  it("accepts the maximum and rejects one minor unit above it", () => {
    assert.deepEqual(parseMoneyToMinorUnits("1000000000"), {
      ok: true,
      minorUnits: MAX_PRICE_MINOR_UNITS,
    });
    assert.equal(parseMoneyToMinorUnits("1000000000.01").ok, false);
  });

  it("formats minor units with string grouping only", () => {
    assert.equal(formatMinorUnits(125050, "INR"), "1,250.50 INR");
    assert.equal(formatMinorUnits(0, "INR"), "0.00 INR");
    assert.equal(formatMinorUnits(5, "USD"), "0.05 USD");
    assert.equal(formatMinorUnits(100000000000, "INR"), "1,000,000,000.00 INR");
  });

  it("round-trips through the form value helper", () => {
    assert.equal(toMoneyInputValue(125050), "1250.50");
    assert.equal(toMoneyInputValue(0), "0.00");
    assert.equal(toMoneyInputValue(5), "0.05");
  });
});

/* ------------------------------------------------------------------ */
/* Product validation                                                 */
/* ------------------------------------------------------------------ */

describe("M10.2C.2 product validation", () => {
  it("accepts a valid product and normalises the values it will store", () => {
    const result = validateProductInput({
      ...VALID_PRODUCT,
      name: "  Cotton   tote  ",
      currency: "inr",
    });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.value.name, "Cotton tote");
    assert.equal(result.value.currency, "INR");
    assert.equal(result.value.priceMinorUnits, 125050);
    assert.equal(result.value.itemType, "product");
    assert.equal(result.value.isAvailable, true);
    assert.equal(result.value.archived, false);
  });

  it("defaults the type to product and availability to true", () => {
    const result = validateProductInput({ name: "Tote", price: "10", currency: "INR" });
    assert.equal(result.ok, true);
    assert.equal(result.ok ? result.value.itemType : "", "product");
    assert.equal(result.ok ? result.value.isAvailable : false, true);
  });

  it("accepts a service", () => {
    const result = validateProductInput({ ...VALID_PRODUCT, itemType: "service" });
    assert.equal(result.ok, true);
    assert.equal(result.ok ? result.value.itemType : "", "service");
  });

  it("rejects an empty, one-character or over-long name", () => {
    for (const name of ["", "  ", "A", "x".repeat(PRODUCT_NAME_MAX_LENGTH + 1)]) {
      const result = validateProductInput({ ...VALID_PRODUCT, name });
      assert.equal(result.ok, false, JSON.stringify(name));
    }
  });

  it("rejects an unknown type and an over-long description", () => {
    assert.equal(validateProductInput({ ...VALID_PRODUCT, itemType: "gift" }).ok, false);
    assert.equal(
      validateProductInput({
        ...VALID_PRODUCT,
        description: "x".repeat(PRODUCT_DESCRIPTION_MAX_LENGTH + 1),
      }).ok,
      false,
    );
  });

  it("rejects an invalid or missing currency", () => {
    for (const currency of ["", "RUPEE", "IN1", undefined]) {
      assert.equal(validateProductInput({ ...VALID_PRODUCT, currency }).ok, false, String(currency));
    }
  });

  it("rejects ownership, tenant and money-representation fields", () => {
    for (const payload of [
      { ...VALID_PRODUCT, ownerId: "user-2" },
      { ...VALID_PRODUCT, businessId: "other-business" },
      { ...VALID_PRODUCT, priceMinorUnits: 1 },
      { ...VALID_PRODUCT, archived: true },
      { ...VALID_PRODUCT, user_id: "user-2" },
    ]) {
      const result = validateProductInput(payload);
      assert.equal(result.ok, false, JSON.stringify(payload));
      assert.equal(result.ok ? "" : result.code, "unsupported_field");
    }
  });

  it("accepts the archive flag only on the update path", () => {
    const withArchive = validateProductInput({ ...VALID_PRODUCT, archived: true }, {
      allowArchive: true,
    });
    assert.equal(withArchive.ok, true);
    assert.equal(withArchive.ok ? withArchive.value.archived : false, true);
  });

  it("requires a boolean availability and archive flag", () => {
    assert.equal(validateProductInput({ ...VALID_PRODUCT, isAvailable: "yes" }).ok, false);
    assert.equal(
      validateProductInput({ ...VALID_PRODUCT, archived: "yes" }, { allowArchive: true }).ok,
      false,
    );
  });

  it("reports every invalid field at once", () => {
    const result = validateProductInput({
      name: "A",
      itemType: "gift",
      price: "1.234",
      currency: "RUPEE",
      isAvailable: "yes",
    });
    assert.equal(result.ok, false);
    const fields = result.ok ? [] : result.errors.map((error) => error.field);
    assert.deepEqual(fields.sort(), ["currency", "isAvailable", "itemType", "name", "price"]);
  });

  it("keeps the accepted field lists explicit", () => {
    assert.deepEqual([...CREATE_PRODUCT_FIELDS], [
      "name",
      "description",
      "itemType",
      "price",
      "currency",
      "isAvailable",
    ]);
    assert.deepEqual([...UPDATE_PRODUCT_FIELDS].slice(-1), ["archived"]);
  });
});

/* ------------------------------------------------------------------ */
/* Profile validation                                                 */
/* ------------------------------------------------------------------ */

describe("M10.2C.2 business profile validation", () => {
  const valid = {
    name: "Bloom Boutique",
    category: "Retail & E-commerce",
    description: "Handmade textiles.",
    city: "Pune",
    region: "Maharashtra",
    countryCode: "in",
    currency: "inr",
  };

  it("accepts and normalises an editable profile", () => {
    const result = validateBusinessProfileInput(valid);
    assert.equal(result.ok, true);
    assert.deepEqual(result.ok ? result.value : null, {
      name: "Bloom Boutique",
      category: "Retail & E-commerce",
      description: "Handmade textiles.",
      city: "Pune",
      region: "Maharashtra",
      countryCode: "IN",
      currency: "INR",
    });
  });

  it("defaults the optional location and currency fields", () => {
    const result = validateBusinessProfileInput({
      name: "Bloom Boutique",
      category: "Other",
    });
    assert.equal(result.ok, true);
    assert.deepEqual(result.ok ? result.value : null, {
      name: "Bloom Boutique",
      category: "Other",
      description: "",
      city: "",
      region: "",
      countryCode: "IN",
      currency: "INR",
    });
  });

  it("rejects a bad country or currency code", () => {
    for (const payload of [
      { ...valid, countryCode: "IND" },
      { ...valid, countryCode: "1N" },
      { ...valid, currency: "RUPEES" },
      { ...valid, currency: "R1" },
    ]) {
      assert.equal(validateBusinessProfileInput(payload).ok, false, JSON.stringify(payload));
    }
  });

  it("rejects an over-long city or region", () => {
    assert.equal(
      validateBusinessProfileInput({ ...valid, city: "x".repeat(121) }).ok,
      false,
    );
    assert.equal(
      validateBusinessProfileInput({ ...valid, region: "x".repeat(121) }).ok,
      false,
    );
  });

  it("rejects ownership, role, handle and status fields", () => {
    for (const payload of [
      { ...valid, ownerId: "user-2" },
      { ...valid, role: "admin" },
      { ...valid, handle: "taken" },
      { ...valid, status: "archived" },
      { ...valid, billingAccountId: "ba-1" },
    ]) {
      const result = validateBusinessProfileInput(payload);
      assert.equal(result.ok, false, JSON.stringify(payload));
      assert.equal(result.ok ? "" : result.code, "unsupported_field");
    }
  });

  it("keeps the editable field list explicit", () => {
    assert.deepEqual([...UPDATE_BUSINESS_PROFILE_FIELDS], [
      "name",
      "category",
      "description",
      "city",
      "region",
      "countryCode",
      "currency",
    ]);
  });
});

/* ------------------------------------------------------------------ */
/* Catalogue service                                                  */
/* ------------------------------------------------------------------ */

describe("M10.2C.2 product parsing", () => {
  it("parses a row with integer minor units", () => {
    const parsed = parseProduct(productRow());
    assert.ok(parsed);
    assert.equal(parsed?.priceMinorUnits, 125050);
    assert.equal(parsed?.itemType, "product");
    assert.equal(parsed?.isAvailable, true);
    assert.equal(parsed?.archivedAt, null);
  });

  it("accepts a bigint serialised as a string", () => {
    const parsed = parseProduct(productRow({ price_minor_units: "125050" }));
    assert.equal(parsed?.priceMinorUnits, 125050);
  });

  it("skips rows without an id or with an unusable price", () => {
    assert.equal(parseProduct(null), null);
    assert.equal(parseProduct({ name: "No id" }), null);
    assert.equal(parseProduct(productRow({ price_minor_units: "12.50" })), null);
    assert.equal(parseProduct(productRow({ price_minor_units: -1 })), null);
  });

  it("filters a list and unwraps the single-row mutation result", () => {
    const products = parseProducts([
      productRow(),
      null,
      { id: "" },
      productRow({ price_minor_units: "12.50" }),
    ]);
    assert.equal(products.length, 1);
    assert.equal(parseProductMutation([productRow()])?.id, PRODUCT_ID);
    assert.equal(parseProductMutation(productRow())?.id, PRODUCT_ID);
    assert.equal(parseProductMutation([]), null);
  });

  it("marks an archived row", () => {
    const parsed = parseProduct(productRow({ archived_at: "2026-11-19T12:00:00.000Z" }));
    assert.equal(parsed?.archivedAt, "2026-11-19T12:00:00.000Z");
  });
});

describe("M10.2C.2 catalogue error classification", () => {
  it("recognises a role refusal before the generic auth code", () => {
    assert.equal(classifyCatalogError({ code: "42501", message: "not_permitted" }), "not_permitted");
    assert.equal(classifyCatalogError({ code: "42501", message: "not_authenticated" }), "unauthenticated");
  });

  it("recognises a missing or foreign item", () => {
    assert.equal(
      classifyCatalogError({ code: "P0002", message: "business_item_not_found" }),
      "not_found",
    );
  });

  it("recognises the duplicate-name constraint", () => {
    assert.equal(
      classifyCatalogError({
        code: "23505",
        message:
          'duplicate key value violates unique constraint "business_products_business_name_lower_key"',
      }),
      "name_taken",
    );
    assert.equal(classifyCatalogError({ code: "23505", message: "other constraint" }), "name_taken");
  });

  it("recognises database validation as invalid input", () => {
    assert.equal(classifyCatalogError({ code: "22023", message: "invalid_item_price" }), "invalid");
  });

  it("treats anything else as a generic failure", () => {
    for (const value of [null, undefined, "boom", { code: "XX000" }]) {
      assert.equal(classifyCatalogError(value), "other");
    }
  });
});

describe("M10.2C.2 catalogue service", () => {
  it("loads the products for one business only", async () => {
    const store = new FakeCatalogStore();
    store.listResponse = { data: [productRow()], error: null };

    const outcome = await loadProducts(store, BIZ);
    assert.equal(outcome.kind, "ok");
    assert.equal(outcome.kind === "ok" ? outcome.products.length : -1, 1);
    assert.deepEqual(store.listCalls, [BIZ]);
  });

  it("reports a failed or thrown read as unavailable", async () => {
    const failed = new FakeCatalogStore();
    failed.listResponse = { data: null, error: { message: "boom" } };
    assert.equal((await loadProducts(failed, BIZ)).kind, "unavailable");

    const thrown: CatalogStore = {
      async list() {
        throw new Error("network");
      },
      async create() {
        throw new Error("network");
      },
      async update() {
        throw new Error("network");
      },
    };
    assert.equal((await loadProducts(thrown, BIZ)).kind, "unavailable");
  });

  it("creates an item with integer minor units and no client money field", async () => {
    const store = new FakeCatalogStore();
    store.createResponse = { data: [productRow()], error: null };

    const outcome = await createProduct(store, BIZ, VALID_PRODUCT);
    assert.equal(outcome.kind, "saved");
    assert.equal(store.createCalls.length, 1);
    assert.equal(store.createCalls[0]?.businessId, BIZ);
    assert.equal(store.createCalls[0]?.input.priceMinorUnits, 125050);
    assert.equal(store.createCalls[0]?.input.name, "Cotton tote bag");
  });

  it("never reaches the database for an invalid payload", async () => {
    const store = new FakeCatalogStore();
    const outcome = await createProduct(store, BIZ, { ...VALID_PRODUCT, price: "1.234" });
    assert.equal(outcome.kind, "invalid");
    assert.equal(store.createCalls.length, 0);
  });

  it("maps database refusals to distinct outcomes", async () => {
    const cases: [unknown, string][] = [
      [{ code: "42501", message: "not_permitted" }, "not_permitted"],
      [{ code: "P0002", message: "business_item_not_found" }, "not_found"],
      [
        {
          code: "23505",
          message:
            'duplicate key value violates unique constraint "business_products_business_name_lower_key"',
        },
        "name_taken",
      ],
      [{ code: "42501", message: "not_authenticated" }, "unauthenticated"],
      [{ code: "XX000", message: "internal" }, "unavailable"],
    ];

    for (const [error, expected] of cases) {
      const store = new FakeCatalogStore();
      store.createResponse = { data: null, error };
      const outcome = await createProduct(store, BIZ, VALID_PRODUCT);
      assert.equal(outcome.kind, expected, JSON.stringify(error));
    }
  });

  it("does not report success when the function returns no row", async () => {
    const store = new FakeCatalogStore();
    store.createResponse = { data: [], error: null };
    assert.equal((await createProduct(store, BIZ, VALID_PRODUCT)).kind, "unavailable");
  });

  it("passes the archive flag through on update and keeps the business scope", async () => {
    const store = new FakeCatalogStore();
    store.updateResponse = {
      data: [productRow({ archived_at: "2026-11-19T12:00:00.000Z" })],
      error: null,
    };

    const outcome = await updateProduct(store, BIZ, PRODUCT_ID, {
      ...VALID_PRODUCT,
      archived: true,
    });

    assert.equal(outcome.kind, "saved");
    assert.deepEqual(
      { businessId: store.updateCalls[0]?.businessId, productId: store.updateCalls[0]?.productId },
      { businessId: BIZ, productId: PRODUCT_ID },
    );
    assert.equal(store.updateCalls[0]?.input.archived, true);
  });

  it("rejects an invalid update before it reaches the database", async () => {
    const store = new FakeCatalogStore();
    const outcome = await updateProduct(store, BIZ, PRODUCT_ID, {
      ...VALID_PRODUCT,
      currency: "RUPEE",
    });
    assert.equal(outcome.kind, "invalid");
    assert.equal(store.updateCalls.length, 0);
  });
});

/* ------------------------------------------------------------------ */
/* Profile service                                                    */
/* ------------------------------------------------------------------ */

describe("M10.2C.2 business profile service", () => {
  const valid = {
    name: "Bloom Boutique",
    category: "Retail & E-commerce",
    description: "Handmade textiles.",
    city: "Pune",
    region: "Maharashtra",
    countryCode: "IN",
    currency: "INR",
  };

  it("sends only the editable fields and returns the stored row", async () => {
    const store = new FakeBusinessStore();
    store.updateResponse = { data: [profileRow()], error: null };

    const outcome = await updateBusinessProfile(store, BIZ, valid);
    assert.equal(outcome.kind, "updated");
    assert.equal(outcome.kind === "updated" ? outcome.business.city : "", "Pune");
    assert.deepEqual(store.updateCalls, [{ businessId: BIZ, input: valid }]);
  });

  it("rejects an unsupported field without calling the store", async () => {
    const store = new FakeBusinessStore();
    const outcome = await updateBusinessProfile(store, BIZ, { ...valid, role: "owner" });
    assert.equal(outcome.kind, "invalid");
    assert.equal(store.updateCalls.length, 0);
  });

  it("maps a refusal, a missing business and a duplicate name", async () => {
    const cases: [unknown, string][] = [
      [{ code: "42501", message: "not_permitted" }, "not_permitted"],
      [{ code: "P0002", message: "business_not_found" }, "not_found"],
      [
        {
          code: "23505",
          message:
            'duplicate key value violates unique constraint "businesses_billing_account_name_lower_key"',
        },
        "name_taken",
      ],
      [{ code: "42501", message: "not_authenticated" }, "unauthenticated"],
      [{ code: "XX000", message: "internal" }, "unavailable"],
    ];

    for (const [error, expected] of cases) {
      const store = new FakeBusinessStore();
      store.updateResponse = { data: null, error };
      assert.equal((await updateBusinessProfile(store, BIZ, valid)).kind, expected);
    }
  });

  it("does not report success without a returned row", async () => {
    const store = new FakeBusinessStore();
    store.updateResponse = { data: [], error: null };
    assert.equal((await updateBusinessProfile(store, BIZ, valid)).kind, "unavailable");
  });
});

/* ------------------------------------------------------------------ */
/* Catalogue endpoints                                                */
/* ------------------------------------------------------------------ */

describe("M10.2C.2 GET/POST products endpoint", () => {
  it("answers 401 for a signed-out visitor", async () => {
    const auth = new FakeAuthClient();
    auth.getUserResponse = { data: { user: null }, error: null };
    const response = await handleProducts(
      apiRequest(`/api/businesses/${BIZ}/products`, "GET"),
      catalogDeps(auth, new FakeCatalogStore()),
      BIZ,
    );
    assert.equal(response.status, 401);
  });

  it("answers 503 when authentication is not configured", async () => {
    const response = await handleProducts(
      apiRequest(`/api/businesses/${BIZ}/products`, "GET"),
      catalogDeps(new FakeAuthClient(), new FakeCatalogStore(), { AUTH_MODE: "local" }),
      BIZ,
    );
    assert.equal(response.status, 503);
  });

  it("lists this business's items with no caching", async () => {
    const store = new FakeCatalogStore();
    store.listResponse = { data: [productRow()], error: null };

    const response = await handleProducts(
      apiRequest(`/api/businesses/${BIZ}/products`, "GET"),
      catalogDeps(new FakeAuthClient(), store),
      BIZ,
    );

    assert.equal(response.status, 200);
    assert.match(response.headers.get("cache-control") ?? "", /no-store/);
    const body = (await response.json()) as any;
    assert.equal(body.products.length, 1);
    assert.equal(body.products[0].priceMinorUnits, 125050);
    assert.deepEqual(store.listCalls, [BIZ]);
  });

  it("answers 404 for a malformed business id without touching the store", async () => {
    const store = new FakeCatalogStore();
    const response = await handleProducts(
      apiRequest("/api/businesses/not-a-uuid/products", "GET"),
      catalogDeps(new FakeAuthClient(), store),
      "not-a-uuid",
    );
    assert.equal(response.status, 404);
    assert.equal((await response.json() as any).error.message, BUSINESS_NOT_FOUND_MESSAGE);
    assert.equal(store.listCalls.length, 0);
  });

  it("answers 503 with a safe message when the store fails", async () => {
    const store = new FakeCatalogStore();
    store.listResponse = { data: null, error: { message: "boom" } };
    const response = await handleProducts(
      apiRequest(`/api/businesses/${BIZ}/products`, "GET"),
      catalogDeps(new FakeAuthClient(), store),
      BIZ,
    );
    assert.equal(response.status, 503);
    const text = await response.text();
    assert.match(text, new RegExp(PRODUCTS_UNAVAILABLE_MESSAGE.slice(0, 25)));
    assert.doesNotMatch(text, /boom/);
  });

  it("creates an item and answers 201 with the stored row", async () => {
    const store = new FakeCatalogStore();
    store.createResponse = { data: [productRow()], error: null };

    const response = await handleProducts(
      apiRequest(`/api/businesses/${BIZ}/products`, "POST", { body: VALID_PRODUCT }),
      catalogDeps(new FakeAuthClient(), store),
      BIZ,
    );

    assert.equal(response.status, 201);
    const body = (await response.json()) as any;
    assert.equal(body.product.id, PRODUCT_ID);
    assert.equal(store.createCalls[0]?.input.priceMinorUnits, 125050);
  });

  it("rejects a cross-site POST, a non-JSON body and an oversized body", async () => {
    const crossSite = await handleProducts(
      apiRequest(`/api/businesses/${BIZ}/products`, "POST", {
        body: VALID_PRODUCT,
        omitOrigin: true,
      }),
      catalogDeps(new FakeAuthClient(), new FakeCatalogStore()),
      BIZ,
    );
    assert.equal(crossSite.status, 403);

    const wrongType = await handleProducts(
      apiRequest(`/api/businesses/${BIZ}/products`, "POST", {
        body: VALID_PRODUCT,
        omitContentType: true,
      }),
      catalogDeps(new FakeAuthClient(), new FakeCatalogStore()),
      BIZ,
    );
    assert.equal(wrongType.status, 415);

    const oversized = await handleProducts(
      apiRequest(`/api/businesses/${BIZ}/products`, "POST", {
        raw: JSON.stringify({ ...VALID_PRODUCT, description: "x".repeat(PRODUCT_BODY_LIMIT_BYTES) }),
      }),
      catalogDeps(new FakeAuthClient(), new FakeCatalogStore()),
      BIZ,
    );
    assert.equal(oversized.status, 413);
  });

  it("answers 422 with field errors for invalid input", async () => {
    const store = new FakeCatalogStore();
    const response = await handleProducts(
      apiRequest(`/api/businesses/${BIZ}/products`, "POST", {
        body: { ...VALID_PRODUCT, price: "1.234" },
      }),
      catalogDeps(new FakeAuthClient(), store),
      BIZ,
    );

    assert.equal(response.status, 422);
    const body = (await response.json()) as any;
    assert.equal(body.error.code, "invalid_input");
    assert.equal(body.error.fields[0].field, "price");
    assert.equal(store.createCalls.length, 0);
  });

  it("answers 422 when the body tries to choose a business or a stored price", async () => {
    const store = new FakeCatalogStore();
    const response = await handleProducts(
      apiRequest(`/api/businesses/${BIZ}/products`, "POST", {
        body: { ...VALID_PRODUCT, businessId: "other-business" },
      }),
      catalogDeps(new FakeAuthClient(), store),
      BIZ,
    );
    assert.equal(response.status, 422);
    assert.equal((await response.json() as any).error.code, "unsupported_field");
    assert.equal(store.createCalls.length, 0);
  });

  it("answers 403 for a viewer, 409 for a duplicate name and 405 for PUT", async () => {
    const viewer = new FakeCatalogStore();
    viewer.createResponse = { data: null, error: { code: "42501", message: "not_permitted" } };
    const forbidden = await handleProducts(
      apiRequest(`/api/businesses/${BIZ}/products`, "POST", { body: VALID_PRODUCT }),
      catalogDeps(new FakeAuthClient(), viewer),
      BIZ,
    );
    assert.equal(forbidden.status, 403);
    assert.equal((await forbidden.json() as any).error.message, PRODUCT_NOT_PERMITTED_MESSAGE);

    const duplicate = new FakeCatalogStore();
    duplicate.createResponse = {
      data: null,
      error: {
        code: "23505",
        message:
          'duplicate key value violates unique constraint "business_products_business_name_lower_key"',
      },
    };
    const conflict = await handleProducts(
      apiRequest(`/api/businesses/${BIZ}/products`, "POST", { body: VALID_PRODUCT }),
      catalogDeps(new FakeAuthClient(), duplicate),
      BIZ,
    );
    assert.equal(conflict.status, 409);
    assert.equal((await conflict.json() as any).error.message, PRODUCT_NAME_TAKEN_MESSAGE);

    const unsupported = await handleProducts(
      apiRequest(`/api/businesses/${BIZ}/products`, "PUT", { body: VALID_PRODUCT }),
      catalogDeps(new FakeAuthClient(), new FakeCatalogStore()),
      BIZ,
    );
    assert.equal(unsupported.status, 405);
    assert.equal(unsupported.headers.get("allow"), "GET, POST");
  });
});

describe("M10.2C.2 PATCH product endpoint", () => {
  it("updates an item and answers 200 with the stored row", async () => {
    const store = new FakeCatalogStore();
    store.updateResponse = {
      data: [productRow({ name: "Linen tote", price_minor_units: 99000 })],
      error: null,
    };

    const response = await handleProduct(
      apiRequest(`/api/businesses/${BIZ}/products/${PRODUCT_ID}`, "PATCH", {
        body: { ...VALID_PRODUCT, name: "Linen tote", price: "990.00", archived: true },
      }),
      catalogDeps(new FakeAuthClient(), store),
      BIZ,
      PRODUCT_ID,
    );

    assert.equal(response.status, 200);
    const body = (await response.json()) as any;
    assert.equal(body.product.name, "Linen tote");
    assert.equal(body.product.priceMinorUnits, 99000);
    assert.equal(store.updateCalls[0]?.input.archived, true);
    assert.equal(store.updateCalls[0]?.input.priceMinorUnits, 99000);
  });

  it("answers 404 for a malformed product id and for a foreign item", async () => {
    const malformed = await handleProduct(
      apiRequest(`/api/businesses/${BIZ}/products/not-a-product`, "PATCH", {
        body: VALID_PRODUCT,
      }),
      catalogDeps(new FakeAuthClient(), new FakeCatalogStore()),
      BIZ,
      "not-a-product",
    );
    assert.equal(malformed.status, 404);
    assert.equal((await malformed.json() as any).error.message, PRODUCT_NOT_FOUND_MESSAGE);

    const foreign = new FakeCatalogStore();
    foreign.updateResponse = {
      data: null,
      error: { code: "P0002", message: "business_item_not_found" },
    };
    const response = await handleProduct(
      apiRequest(`/api/businesses/${BIZ}/products/${PRODUCT_ID}`, "PATCH", {
        body: VALID_PRODUCT,
      }),
      catalogDeps(new FakeAuthClient(), foreign),
      BIZ,
      PRODUCT_ID,
    );
    assert.equal(response.status, 404);
  });

  it("answers 403 for a viewer and 422 for invalid input", async () => {
    const viewer = new FakeCatalogStore();
    viewer.updateResponse = { data: null, error: { code: "42501", message: "not_permitted" } };
    const forbidden = await handleProduct(
      apiRequest(`/api/businesses/${BIZ}/products/${PRODUCT_ID}`, "PATCH", {
        body: VALID_PRODUCT,
      }),
      catalogDeps(new FakeAuthClient(), viewer),
      BIZ,
      PRODUCT_ID,
    );
    assert.equal(forbidden.status, 403);

    const invalid = await handleProduct(
      apiRequest(`/api/businesses/${BIZ}/products/${PRODUCT_ID}`, "PATCH", {
        body: { ...VALID_PRODUCT, currency: "" },
      }),
      catalogDeps(new FakeAuthClient(), new FakeCatalogStore()),
      BIZ,
      PRODUCT_ID,
    );
    assert.equal(invalid.status, 422);
  });

  it("requires a same-origin JSON PATCH and rejects other methods", async () => {
    const noOrigin = await handleProduct(
      apiRequest(`/api/businesses/${BIZ}/products/${PRODUCT_ID}`, "PATCH", {
        body: VALID_PRODUCT,
        omitOrigin: true,
      }),
      catalogDeps(new FakeAuthClient(), new FakeCatalogStore()),
      BIZ,
      PRODUCT_ID,
    );
    assert.equal(noOrigin.status, 403);

    const wrongMethod = await handleProduct(
      apiRequest(`/api/businesses/${BIZ}/products/${PRODUCT_ID}`, "DELETE"),
      catalogDeps(new FakeAuthClient(), new FakeCatalogStore()),
      BIZ,
      PRODUCT_ID,
    );
    assert.equal(wrongMethod.status, 405);
    assert.equal(wrongMethod.headers.get("allow"), "PATCH");
  });
});

/* ------------------------------------------------------------------ */
/* Business profile endpoint                                          */
/* ------------------------------------------------------------------ */

describe("M10.2C.2 PATCH business profile endpoint", () => {
  const valid = {
    name: "Bloom Boutique",
    category: "Retail & E-commerce",
    description: "Handmade textiles.",
    city: "Pune",
    region: "Maharashtra",
    countryCode: "IN",
    currency: "INR",
  };

  it("updates the profile and answers 200 with the stored row", async () => {
    const store = new FakeBusinessStore();
    store.updateResponse = { data: [profileRow()], error: null };

    const response = await handleBusinessProfile(
      apiRequest(`/api/businesses/${BIZ}`, "PATCH", { body: valid }),
      businessDeps(new FakeAuthClient(), store),
      BIZ,
    );

    assert.equal(response.status, 200);
    const body = (await response.json()) as any;
    assert.equal(body.business.city, "Pune");
    assert.equal(body.business.currency, "INR");
    assert.deepEqual(store.updateCalls, [{ businessId: BIZ, input: valid }]);
  });

  it("answers 403 for a viewer and 409 for a duplicate name", async () => {
    const viewer = new FakeBusinessStore();
    viewer.updateResponse = { data: null, error: { code: "42501", message: "not_permitted" } };
    const forbidden = await handleBusinessProfile(
      apiRequest(`/api/businesses/${BIZ}`, "PATCH", { body: valid }),
      businessDeps(new FakeAuthClient(), viewer),
      BIZ,
    );
    assert.equal(forbidden.status, 403);
    assert.equal(
      (await forbidden.json() as any).error.message,
      BUSINESS_NOT_PERMITTED_MESSAGE,
    );

    const duplicate = new FakeBusinessStore();
    duplicate.updateResponse = {
      data: null,
      error: {
        code: "23505",
        message:
          'duplicate key value violates unique constraint "businesses_billing_account_name_lower_key"',
      },
    };
    const conflict = await handleBusinessProfile(
      apiRequest(`/api/businesses/${BIZ}`, "PATCH", { body: valid }),
      businessDeps(new FakeAuthClient(), duplicate),
      BIZ,
    );
    assert.equal(conflict.status, 409);
  });

  it("answers 422 for invalid input and 404 for a malformed id", async () => {
    const invalid = await handleBusinessProfile(
      apiRequest(`/api/businesses/${BIZ}`, "PATCH", { body: { ...valid, currency: "RUPEE" } }),
      businessDeps(new FakeAuthClient(), new FakeBusinessStore()),
      BIZ,
    );
    assert.equal(invalid.status, 422);

    const malformed = await handleBusinessProfile(
      apiRequest("/api/businesses/not-a-uuid", "PATCH", { body: valid }),
      businessDeps(new FakeAuthClient(), new FakeBusinessStore()),
      "not-a-uuid",
    );
    assert.equal(malformed.status, 404);
  });

  it("answers 401 when signed out and 405 for GET", async () => {
    const auth = new FakeAuthClient();
    auth.getUserResponse = { data: { user: null }, error: null };
    const unauthenticated = await handleBusinessProfile(
      apiRequest(`/api/businesses/${BIZ}`, "PATCH", { body: valid }),
      businessDeps(auth, new FakeBusinessStore()),
      BIZ,
    );
    assert.equal(unauthenticated.status, 401);

    const wrongMethod = await handleBusinessProfile(
      apiRequest(`/api/businesses/${BIZ}`, "GET"),
      businessDeps(new FakeAuthClient(), new FakeBusinessStore()),
      BIZ,
    );
    assert.equal(wrongMethod.status, 405);
    assert.equal(wrongMethod.headers.get("allow"), "PATCH");
  });

  it("rejects a cross-site PATCH before touching the store", async () => {
    const store = new FakeBusinessStore();
    const response = await handleBusinessProfile(
      apiRequest(`/api/businesses/${BIZ}`, "PATCH", { body: valid, omitOrigin: true }),
      businessDeps(new FakeAuthClient(), store),
      BIZ,
    );
    assert.equal(response.status, 403);
    assert.equal(store.updateCalls.length, 0);
  });
});

describe("catalogue and business client-adapter completeness", () => {
  function pagedClient(table: string, count: number, ranges: string[]) {
    return {
      from(name: string) {
        assert.equal(name, table);
        const query = {
          select() { return query; },
          eq() { return query; },
          order() { return query; },
          range(from: number, to: number) {
            ranges.push(`${from}-${to}`);
            const data = Array.from(
              { length: Math.max(0, Math.min(to - from + 1, count - from)) },
              (_, index) => ({ id: `${table}-${from + index}` }),
            );
            return Promise.resolve({ data, error: null, count });
          },
        };
        return query;
      },
    };
  }

  it("reads beyond the provider default instead of silently truncating products", async () => {
    const ranges: string[] = [];
    const store = asCatalogStore(pagedClient("business_products", 201, ranges) as never);
    const result = await store.list(BIZ);
    assert.equal(result.error, null);
    assert.equal((result.data as unknown[]).length, 201);
    assert.deepEqual(ranges, ["0-199", "200-399"]);
  });

  it("reads every owned membership so plan usage is not understated", async () => {
    const ranges: string[] = [];
    const store = asBusinessStore(pagedClient("business_memberships", 201, ranges) as never);
    const result = await store.listOwned("user-1");
    assert.equal(result.error, null);
    assert.equal((result.data as unknown[]).length, 201);
    assert.deepEqual(ranges, ["0-199", "200-399"]);
  });
});

/* ------------------------------------------------------------------ */
/* Migration, routes and screens                                      */
/* ------------------------------------------------------------------ */

describe("M10.2C.2 database migration", () => {
  const migrationPath = "supabase/migrations/20261119130000_business_catalog.sql";

  it("exists as a forward-only migration", () => {
    assert.equal(exists(migrationPath), true);
    const sql = readSource(migrationPath);
    assert.match(sql, /create table if not exists public\.business_products/);
    assert.match(sql, /create or replace function public\.update_business_profile/);
    assert.match(sql, /create or replace function public\.create_business_product/);
    assert.match(sql, /create or replace function public\.update_business_product/);
  });

  it("stores money as integer minor units, never as a float", () => {
    const sql = readSource(migrationPath);
    assert.match(sql, /price_minor_units bigint not null default 0/);
    assert.match(sql, /price_minor_units >= 0 and price_minor_units <= 100000000000/);
    // No money column may be declared with a fractional or approximate type.
    assert.doesNotMatch(sql, /price_minor_units\s+(numeric|real|double|float|money)/i);
    assert.doesNotMatch(sql, /\bdouble precision\b/i);
    assert.doesNotMatch(sql, /\bnumeric\s*\(/i);
    assert.doesNotMatch(sql, /\bamount\s+(numeric|float|real)/i);
  });

  it("enables RLS and scopes every policy to business membership", () => {
    const sql = readSource(migrationPath);
    assert.match(sql, /alter table public\.business_products enable row level security/);
    assert.match(sql, /business_products_select_member[\s\S]*?using \(public\.is_business_member\(business_id\)\)/);
    assert.match(sql, /business_products_insert_admin[\s\S]*?with check \(public\.is_business_admin\(business_id\)\)/);
    assert.match(sql, /business_products_update_admin[\s\S]*?using \(public\.is_business_admin\(business_id\)\)/);
  });

  it("grants no direct write to client roles and no delete anywhere", () => {
    const sql = readSource(migrationPath);
    assert.match(sql, /grant select on public\.business_products to authenticated/);
    assert.match(sql, /revoke all on table public\.business_products from anon, authenticated/);
    assert.match(sql, /grant insert \(business_id, name, description, item_type, price_minor_units, currency, is_available\)/);
    assert.match(sql, /grant update \(name, description, item_type, price_minor_units, currency, is_available, archived_at\)/);
    // business_id is not in the update column list: an item cannot be moved.
    assert.doesNotMatch(sql, /grant update \([^)]*business_id/);
    assert.doesNotMatch(sql, /for delete/i);
    assert.doesNotMatch(sql, /grant delete/i);
    assert.doesNotMatch(sql, /service_role/i);
  });

  it("runs the profile update as the caller so RLS stays authoritative", () => {
    const sql = readSource(migrationPath);
    const start = sql.indexOf("create or replace function public.update_business_profile");
    assert.notEqual(start, -1);
    const rest = sql.slice(start);
    const next = rest.indexOf("create or replace function", 10);
    const profile = next === -1 ? rest : rest.slice(0, next);
    assert.match(profile, /security invoker/);
    assert.match(profile, /set search_path = ''/);
    assert.match(profile, /if not public\.is_business_admin\(p_business_id\)/);
    assert.match(profile, /auth\.uid\(\)/);
    assert.doesNotMatch(profile, /security definer/);
  });

  it("derives every mutation's authorization from auth.uid() and the business id", () => {
    const sql = readSource(migrationPath);
    assert.match(sql, /v_user_id uuid := auth\.uid\(\)/);
    assert.match(sql, /raise exception 'not_permitted' using errcode = '42501'/);
    assert.match(sql, /where p\.id = p_product_id\s*\n\s*and p\.business_id = p_business_id/);
    assert.doesNotMatch(sql, /p_owner/i);
    assert.doesNotMatch(sql, /p_user_id/i);
  });

  it("grants the three functions to authenticated only", () => {
    const sql = readSource(migrationPath);
    assert.match(sql, /grant execute on function public\.update_business_profile\([^)]*\)\s*\n?\s*to authenticated/);
    assert.match(sql, /grant execute on function public\.create_business_product\([^)]*\)\s*\n?\s*to authenticated/);
    assert.match(sql, /grant execute on function public\.update_business_product\([^)]*\)\s*\n?\s*to authenticated/);
    assert.doesNotMatch(sql, /grant execute .* to anon/i);
  });

  it("adds the indexes and checks the catalogue needs", () => {
    const sql = readSource(migrationPath);
    assert.match(sql, /business_products_business_created_idx/);
    // A UNIQUE table constraint cannot take an expression, so the
    // case-insensitive name rule must be a unique index (see the migration).
    assert.match(
      sql,
      /create unique index if not exists business_products_business_name_lower_key\s*\n\s*on public\.business_products \(business_id, lower\(btrim\(name\)\)\)/,
    );
    assert.doesNotMatch(sql, /constraint [a-z_]+\s*\n?\s*unique \(/i);
    assert.match(sql, /currency text not null default 'INR' check \(currency ~ '\^\[A-Z\]\{3\}\$'\)/);
    assert.match(sql, /item_type public\.business_item_type not null default 'product'/);
  });
});

describe("M10.2C.2 routes and wiring", () => {
  it("exposes the catalogue routes as forced-dynamic handlers", () => {
    for (const route of [
      "src/app/api/businesses/[businessId]/route.ts",
      "src/app/api/businesses/[businessId]/products/route.ts",
      "src/app/api/businesses/[businessId]/products/[productId]/route.ts",
    ]) {
      assert.equal(exists(route), true, route);
      const source = readSource(route);
      assert.match(source, /export const dynamic = "force-dynamic"/, route);
    }

    const products = readSource("src/app/api/businesses/[businessId]/products/route.ts");
    assert.match(products, /export async function GET/);
    assert.match(products, /export async function POST/);
    assert.match(products, /handleProducts/);
    assert.match(products, /await context\.params/);

    const item = readSource(
      "src/app/api/businesses/[businessId]/products/[productId]/route.ts",
    );
    assert.match(item, /export async function PATCH/);
    assert.match(item, /handleProduct/);
  });

  it("uses the server Supabase client and no service-role key anywhere", () => {
    for (const file of [
      "src/app/api/businesses/[businessId]/route.ts",
      "src/app/api/businesses/[businessId]/products/route.ts",
      "src/app/api/businesses/[businessId]/products/[productId]/route.ts",
    ]) {
      const source = readSource(file);
      assert.match(source, /createSupabaseServerClient/, file);
      assert.doesNotMatch(source, /SERVICE_ROLE|service_role|createClient\(/, file);
    }

    for (const file of [
      "src/lib/catalog/validation.ts",
      "src/lib/catalog/service.ts",
      "src/lib/catalog/endpoints.ts",
      "src/lib/catalog/client-adapter.ts",
      "src/lib/businesses/service.ts",
      "src/lib/businesses/endpoints.ts",
      "src/lib/businesses/client-adapter.ts",
    ]) {
      assert.doesNotMatch(readSource(file), /SERVICE_ROLE|service_role/i, file);
    }
  });

  it("passes only the documented RPC arguments", () => {
    assert.deepEqual([...CREATE_PRODUCT_RPC_ARGS], [
      "p_business_id",
      "p_name",
      "p_description",
      "p_item_type",
      "p_price_minor_units",
      "p_currency",
      "p_is_available",
    ]);
    assert.deepEqual([...UPDATE_PRODUCT_RPC_ARGS].slice(-2), ["p_product_id", "p_archived"]);
    assert.deepEqual([...UPDATE_BUSINESS_PROFILE_ARGS], [
      "p_business_id",
      "p_name",
      "p_category",
      "p_description",
      "p_city",
      "p_region",
      "p_country_code",
      "p_currency",
    ]);

    const catalogAdapter = readSource("src/lib/catalog/client-adapter.ts");
    assert.match(catalogAdapter, /\.rpc\("create_business_product"/);
    assert.match(catalogAdapter, /\.rpc\("update_business_product"/);
    assert.match(catalogAdapter, /\.eq\("business_id", businessId\)/);
    assert.doesNotMatch(catalogAdapter, /p_owner|p_user_id/i);

    const businessAdapter = readSource("src/lib/businesses/client-adapter.ts");
    assert.match(businessAdapter, /\.rpc\("update_business_profile"/);
    assert.doesNotMatch(businessAdapter, /p_owner|p_role/i);
  });

  it("keeps the screens free of fake data, browser storage and dead controls", () => {
    for (const file of [
      "src/app/components/views/BusinessView.tsx",
      "src/app/components/businesses/BusinessProfileCard.tsx",
      "src/app/components/businesses/BusinessProductsPanel.tsx",
    ]) {
      const source = readSource(file);
      assert.doesNotMatch(source, /localStorage|sessionStorage/, file);
      assert.doesNotMatch(source, /mockProduct|sampleProduct|demoProduct|fakeProduct/i, file);
    }

    const panel = readSource("src/app/components/businesses/BusinessProductsPanel.tsx");
    assert.match(panel, /\/products`/);
    assert.match(panel, /method: productId \? "PATCH" : "POST"/);
    assert.match(panel, /archived: true/);
    assert.match(panel, /No products or services yet/);
    assert.match(panel, /role="alert"/);
    assert.match(panel, /aria-busy/);
    assert.match(panel, /role="status"/);
  });

  it("shows the profile form and the catalogue inside the business detail", () => {
    const view = readSource("src/app/components/views/BusinessView.tsx");
    assert.match(view, /BusinessProfileCard/);
    assert.match(view, /BusinessProductsPanel/);
    assert.match(view, /Products & services/);
    assert.match(view, /aria-pressed/);
  });

  it("has a pgTAP suite for the new data foundation", () => {
    const testPath = "supabase/tests/006_business_catalog.test.sql";
    assert.equal(exists(testPath), true);
    const sql = readSource(testPath);
    assert.match(sql, /select plan\(\d+\)/);
    assert.match(sql, /business_products_select_member/);
    assert.match(sql, /business_item_not_found|not_permitted/);
    assert.match(sql, /rollback;/);
  });
});
