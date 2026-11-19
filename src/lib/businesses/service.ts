/**
 * M10.2C.1 — business creation and ownership service.
 *
 * The functions here depend on a small structural `BusinessStore` rather than on
 * `SupabaseClient`, so listing, creating and limit resolution can be exercised
 * with a fake store and no network.
 *
 * Two rules are enforced structurally:
 *
 *   1. `createBusiness` sends only the name, category and description. There is
 *      no owner parameter anywhere in this module: ownership always comes from
 *      `auth.uid()` inside the database function.
 *   2. the plan limit is read from the database (`business_account_limit()`),
 *      never from the client, the JWT or a local plan table.
 */

import {
  validateBusinessInput,
  validateBusinessProfileInput,
  type BusinessFieldError,
  type BusinessProfileInput,
} from "./validation";

/** Non-sensitive business data safe to send to a member's browser. */
export interface BusinessView {
  id: string;
  name: string;
  handle: string;
  category: string;
  description: string;
  city: string;
  region: string;
  countryCode: string;
  currency: string;
  role: string;
  status: string;
  createdAt: string | null;
}

/** Read-only plan state for the UI. `owned` never comes from the browser. */
export interface BusinessLimit {
  accountLimit: number;
  owned: number;
  canCreate: boolean;
}

export interface BusinessStore {
  /**
   * Lists the businesses the verified user owns (active owner membership).
   * The user id is supplied by the caller from the verified session.
   */
  listOwned(userId: string): Promise<{ data: unknown; error: unknown }>;
  /** Calls the atomic create function. No owner argument exists. */
  create(input: {
    name: string;
    category: string;
    description: string;
  }): Promise<{ data: unknown; error: unknown }>;
  /** Reads the caller's owned-business limit from the plan entitlements. */
  accountLimit(): Promise<{ data: unknown; error: unknown }>;
  /**
   * Updates one business profile. The business id is an argument, never the
   * authorization: the database re-derives the caller's role from auth.uid()
   * and RLS decides whether the row may change.
   */
  updateProfile(
    businessId: string,
    input: BusinessProfileInput,
  ): Promise<{ data: unknown; error: unknown }>;
}

export type BusinessListOutcome =
  | { kind: "ok"; businesses: BusinessView[]; limit: BusinessLimit }
  | { kind: "unavailable" };

export type BusinessCreateOutcome =
  | { kind: "created"; business: BusinessView }
  | {
      kind: "invalid";
      code: "invalid_input" | "unsupported_field";
      message: string;
      errors: BusinessFieldError[];
    }
  | { kind: "limit_reached" }
  | { kind: "name_taken" }
  | { kind: "unauthenticated" }
  | { kind: "unavailable" };

export type BusinessProfileOutcome =
  | { kind: "updated"; business: BusinessView }
  | {
      kind: "invalid";
      code: "invalid_input" | "unsupported_field";
      message: string;
      errors: BusinessFieldError[];
    }
  | { kind: "not_permitted" }
  | { kind: "not_found" }
  | { kind: "name_taken" }
  | { kind: "unauthenticated" }
  | { kind: "unavailable" };

/* ------------------------------------------------------------------ */
/* Parsing                                                            */
/* ------------------------------------------------------------------ */

function asRecord(input: unknown): Record<string, unknown> | null {
  if (input === null || typeof input !== "object" || Array.isArray(input)) return null;
  return input as Record<string, unknown>;
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

/** PostgREST returns a to-one embed as an object; tolerate a one-item array. */
function unwrapEmbed(value: unknown): Record<string, unknown> | null {
  if (Array.isArray(value)) return asRecord(value[0] ?? null);
  return asRecord(value);
}

function toIsoOrNull(value: unknown): string | null {
  if (typeof value !== "string" || value.trim().length === 0) return null;
  return value;
}

function businessFromRow(row: Record<string, unknown>): BusinessView | null {
  const business = unwrapEmbed(row.businesses) ?? asRecord(row);
  if (!business) return null;

  const id = asString(business.id);
  if (id.length === 0) return null;

  const profile = unwrapEmbed(business.business_profiles);

  return {
    id,
    name: asString(business.name, "Untitled business"),
    handle: asString(profile?.handle),
    category: asString(profile?.category, "General"),
    description: asString(profile?.tagline),
    city: asString(profile?.city),
    region: asString(profile?.region),
    countryCode: asString(profile?.country_code, "IN"),
    currency: asString(profile?.currency, "INR"),
    role: asString(row.role, "owner"),
    status: asString(business.status, "active"),
    createdAt: toIsoOrNull(business.created_at),
  };
}

/**
 * The update function returns the full business row with its profile columns,
 * so a profile response is parsed from that flat shape rather than an embed.
 */
function businessFromProfileRow(row: Record<string, unknown>): BusinessView | null {
  const id = asString(row.business_id) || asString(row.id);
  if (id.length === 0) return null;

  return {
    id,
    name: asString(row.name, "Untitled business"),
    handle: asString(row.handle),
    category: asString(row.category, "General"),
    description: asString(row.description),
    city: asString(row.city),
    region: asString(row.region),
    countryCode: asString(row.country_code, "IN"),
    currency: asString(row.currency, "INR"),
    role: asString(row.role, "owner"),
    status: asString(row.status, "active"),
    createdAt: toIsoOrNull(row.created_at),
  };
}

/**
 * The create function returns a single-row set, so PostgREST answers with an
 * array. Accept an object too, so a future `returns json` variant keeps working.
 */
export function parseCreatedBusiness(data: unknown): BusinessView | null {
  const row = Array.isArray(data)
    ? asRecord(data[0] ?? null)
    : asRecord(data);
  if (!row) return null;

  const id = asString(row.id);
  if (id.length === 0) return null;

  return {
    id,
    name: asString(row.name, "Untitled business"),
    handle: asString(row.handle),
    category: asString(row.category, "General"),
    description: asString(row.description),
    // create_business writes the profile column defaults, so these are the
    // values the new row actually has until it is edited.
    city: "",
    region: "",
    countryCode: "IN",
    currency: "INR",
    role: asString(row.role, "owner"),
    status: "active",
    createdAt: toIsoOrNull(row.created_at),
  };
}

/** Parses the single row `update_business_profile` returns. */
export function parseUpdatedBusiness(data: unknown): BusinessView | null {
  const row = Array.isArray(data) ? asRecord(data[0] ?? null) : asRecord(data);
  if (!row) return null;
  return businessFromProfileRow(row);
}

export function parseOwnedBusinesses(data: unknown): BusinessView[] {
  if (!Array.isArray(data)) return [];
  const businesses: BusinessView[] = [];
  for (const row of data) {
    const record = asRecord(row);
    if (!record) continue;
    const parsed = businessFromRow(record);
    if (parsed) businesses.push(parsed);
  }
  return businesses;
}

/* ------------------------------------------------------------------ */
/* Error classification                                               */
/* ------------------------------------------------------------------ */

type StoreFailure =
  | "limit"
  | "name_taken"
  | "not_permitted"
  | "not_found"
  | "unauthenticated"
  | "invalid"
  | "other";

/**
 * Provider errors carry a code and message we inspect, never return verbatim.
 * The messages come from the migration's own `raise exception` calls and from
 * PostgreSQL constraint names, so they are stable.
 */
export function classifyStoreError(error: unknown): StoreFailure {
  const record = asRecord(error);
  if (!record) return "other";

  const code = asString(record.code);
  const message = asString(record.message).toLowerCase();

  if (message.includes("business_limit_reached")) return "limit";
  // Role refusals are raised with 42501 as well, so they are matched first: a
  // signed-in viewer is not an unauthenticated caller.
  if (message.includes("not_permitted")) return "not_permitted";
  if (message.includes("business_item_not_found") || message.includes("business_not_found")) {
    return "not_found";
  }
  // Any remaining 42501 is an authentication refusal: role refusals already
  // returned above because they raise the same code.
  if (code === "42501") return "unauthenticated";
  if (code === "22023" || message.includes("invalid_business_")) return "invalid";
  if (code === "23505" && message.includes("name")) return "name_taken";
  return "other";
}

/* ------------------------------------------------------------------ */
/* Operations                                                         */
/* ------------------------------------------------------------------ */

function toLimit(accountLimit: unknown, owned: number): BusinessLimit {
  const parsed = typeof accountLimit === "number" ? accountLimit : Number(accountLimit);
  const limit = Number.isFinite(parsed) && parsed >= 1 ? Math.floor(parsed) : 1;
  return {
    accountLimit: limit,
    owned,
    canCreate: owned < limit,
  };
}

/**
 * Loads the caller's owned businesses and the plan limit they were granted.
 *
 * Both reads are required: a list without the limit could not render an honest
 * "1 of 1 used" state, and the limit without the list could not render the empty
 * state. A failure in either is reported as `unavailable` rather than as an
 * empty account, so a missing migration never looks like "you have no business".
 */
export async function loadBusinesses(
  store: BusinessStore,
  userId: string,
): Promise<BusinessListOutcome> {
  try {
    const [listed, limit] = await Promise.all([
      store.listOwned(userId),
      store.accountLimit(),
    ]);

    if (listed.error || limit.error) return { kind: "unavailable" };

    const businesses = parseOwnedBusinesses(listed.data);
    return {
      kind: "ok",
      businesses,
      limit: toLimit(limit.data, businesses.length),
    };
  } catch {
    return { kind: "unavailable" };
  }
}

/**
 * Creates a business for the verified user.
 *
 * Validation runs first, so an invalid or mass-assignment payload never reaches
 * the database. The database then re-validates and enforces the limit inside its
 * own transaction, which is the only enforcement point that survives a
 * concurrent request.
 */
export async function createBusiness(
  store: BusinessStore,
  input: unknown,
): Promise<BusinessCreateOutcome> {
  const parsed = validateBusinessInput(input);
  if (!parsed.ok) {
    return {
      kind: "invalid",
      code: parsed.code,
      message: parsed.message,
      errors: parsed.errors,
    };
  }

  let result: { data: unknown; error: unknown };
  try {
    result = await store.create(parsed.value);
  } catch {
    return { kind: "unavailable" };
  }

  if (result.error) {
    switch (classifyStoreError(result.error)) {
      case "limit":
        return { kind: "limit_reached" };
      case "name_taken":
        return { kind: "name_taken" };
      case "unauthenticated":
        return { kind: "unauthenticated" };
      case "invalid":
        return {
          kind: "invalid",
          code: "invalid_input",
          message: "Check the business details and try again.",
          errors: [],
        };
      case "other":
      default:
        return { kind: "unavailable" };
    }
  }

  const business = parseCreatedBusiness(result.data);
  // No error and no row means the function returned nothing usable. Reporting a
  // success would show a business that may not exist.
  if (!business) return { kind: "unavailable" };

  return { kind: "created", business };
}

/**
 * Updates the editable profile of one business.
 *
 * The payload is validated before it reaches the database, then the database
 * re-validates and re-derives the caller's role. A viewer's attempt and an
 * unknown business id are both refused by the function; the caller's role is
 * never read from the request.
 */
export async function updateBusinessProfile(
  store: BusinessStore,
  businessId: string,
  input: unknown,
): Promise<BusinessProfileOutcome> {
  if (businessId.trim().length === 0) return { kind: "not_found" };

  const parsed = validateBusinessProfileInput(input);
  if (!parsed.ok) {
    return {
      kind: "invalid",
      code: parsed.code,
      message: parsed.message,
      errors: parsed.errors,
    };
  }

  let result: { data: unknown; error: unknown };
  try {
    result = await store.updateProfile(businessId, parsed.value);
  } catch {
    return { kind: "unavailable" };
  }

  if (result.error) {
    switch (classifyStoreError(result.error)) {
      case "not_permitted":
        return { kind: "not_permitted" };
      case "not_found":
        return { kind: "not_found" };
      case "name_taken":
        return { kind: "name_taken" };
      case "unauthenticated":
        return { kind: "unauthenticated" };
      case "invalid":
        return {
          kind: "invalid",
          code: "invalid_input",
          message: "Check the business details and try again.",
          errors: [],
        };
      case "limit":
      case "other":
      default:
        return { kind: "unavailable" };
    }
  }

  const business = parseUpdatedBusiness(result.data);
  if (!business) return { kind: "unavailable" };

  return { kind: "updated", business };
}
