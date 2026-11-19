/**
 * M10.2C.2 — catalogue service.
 *
 * Like the business service, this depends on a small structural `CatalogStore`
 * rather than on `SupabaseClient`, so listing and mutation outcomes can be
 * exercised without a network or a Next.js runtime.
 *
 * The business id is always an argument supplied by the route from the URL; it
 * is a lookup key, never authorization. The database function re-checks the
 * caller's membership from auth.uid() before touching a row.
 */

import {
  validateProductInput,
  type ProductFieldError,
  type ProductInput,
} from "./validation";

export interface BusinessProduct {
  id: string;
  businessId: string;
  name: string;
  description: string;
  itemType: string;
  priceMinorUnits: number;
  currency: string;
  isAvailable: boolean;
  archivedAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface CatalogStore {
  list(businessId: string): Promise<{ data: unknown; error: unknown }>;
  create(
    businessId: string,
    input: ProductInput,
  ): Promise<{ data: unknown; error: unknown }>;
  update(
    businessId: string,
    productId: string,
    input: ProductInput,
  ): Promise<{ data: unknown; error: unknown }>;
}

export type ProductListOutcome =
  | { kind: "ok"; products: BusinessProduct[] }
  | { kind: "unavailable" };

export type ProductMutationOutcome =
  | { kind: "saved"; product: BusinessProduct }
  | {
      kind: "invalid";
      code: "invalid_input" | "unsupported_field";
      message: string;
      errors: ProductFieldError[];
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

function toIsoOrNull(value: unknown): string | null {
  if (typeof value !== "string" || value.trim().length === 0) return null;
  return value;
}

/**
 * PostgREST may serialise a bigint as a JSON number or as a string, so both are
 * accepted. A value that is not a safe non-negative integer is treated as
 * unusable rather than coerced through `parseFloat`.
 */
function toMinorUnits(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isSafeInteger(value) && value >= 0 ? value : null;
  }
  if (typeof value === "string" && /^\d{1,15}$/.test(value)) {
    const parsed = Number(value);
    return Number.isSafeInteger(parsed) ? parsed : null;
  }
  return null;
}

export function parseProduct(row: unknown): BusinessProduct | null {
  const record = asRecord(row);
  if (!record) return null;

  const id = asString(record.id);
  if (id.length === 0) return null;

  const priceMinorUnits = toMinorUnits(record.price_minor_units);
  if (priceMinorUnits === null) return null;

  return {
    id,
    businessId: asString(record.business_id),
    name: asString(record.name, "Untitled item"),
    description: asString(record.description),
    itemType: asString(record.item_type, "product"),
    priceMinorUnits,
    currency: asString(record.currency, "INR"),
    isAvailable: record.is_available !== false,
    archivedAt: toIsoOrNull(record.archived_at),
    createdAt: toIsoOrNull(record.created_at),
    updatedAt: toIsoOrNull(record.updated_at),
  };
}

export function parseProducts(data: unknown): BusinessProduct[] {
  if (!Array.isArray(data)) return [];
  const products: BusinessProduct[] = [];
  for (const row of data) {
    const parsed = parseProduct(row);
    if (parsed) products.push(parsed);
  }
  return products;
}

/** The mutation functions return one composite row; PostgREST sends an array. */
export function parseProductMutation(data: unknown): BusinessProduct | null {
  if (Array.isArray(data)) return parseProduct(data[0] ?? null);
  return parseProduct(data);
}

/* ------------------------------------------------------------------ */
/* Error classification                                               */
/* ------------------------------------------------------------------ */

export type CatalogFailure =
  | "not_permitted"
  | "not_found"
  | "name_taken"
  | "unauthenticated"
  | "invalid"
  | "other";

/**
 * Maps a provider error to a safe outcome. Messages are matched because the
 * migration raises stable tokens (`not_permitted`, `invalid_item_price`, ...);
 * nothing from the provider is returned to the browser verbatim.
 */
export function classifyCatalogError(error: unknown): CatalogFailure {
  const record = asRecord(error);
  if (!record) return "other";

  const code = asString(record.code);
  const message = asString(record.message).toLowerCase();

  if (message.includes("not_permitted")) return "not_permitted";
  // A direct write that RLS refused is a permission problem, not a lost session.
  if (message.includes("row-level security")) return "not_permitted";
  if (message.includes("business_item_not_found") || message.includes("business_not_found")) {
    return "not_found";
  }
  if (message.includes("business_products_business_name_lower_key")) return "name_taken";
  if (code === "23505") return "name_taken";
  if (code === "22023" || message.includes("invalid_item_")) return "invalid";
  // A role refusal raised "not_permitted" and returned above; any other 42501
  // means the caller has no verified session.
  if (code === "42501") return "unauthenticated";
  return "other";
}

/* ------------------------------------------------------------------ */
/* Operations                                                         */
/* ------------------------------------------------------------------ */

export async function loadProducts(
  store: CatalogStore,
  businessId: string,
): Promise<ProductListOutcome> {
  try {
    const result = await store.list(businessId);
    if (result.error) return { kind: "unavailable" };
    return { kind: "ok", products: parseProducts(result.data) };
  } catch {
    return { kind: "unavailable" };
  }
}

function mutationFailure(error: unknown): ProductMutationOutcome {
  switch (classifyCatalogError(error)) {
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
        message: "Check the item details and try again.",
        errors: [],
      };
    case "other":
    default:
      return { kind: "unavailable" };
  }
}

export async function createProduct(
  store: CatalogStore,
  businessId: string,
  input: unknown,
): Promise<ProductMutationOutcome> {
  const parsed = validateProductInput(input);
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
    result = await store.create(businessId, parsed.value);
  } catch {
    return { kind: "unavailable" };
  }

  if (result.error) return mutationFailure(result.error);

  const product = parseProductMutation(result.data);
  if (!product) return { kind: "unavailable" };
  return { kind: "saved", product };
}

export async function updateProduct(
  store: CatalogStore,
  businessId: string,
  productId: string,
  input: unknown,
): Promise<ProductMutationOutcome> {
  const parsed = validateProductInput(input, { allowArchive: true });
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
    result = await store.update(businessId, productId, parsed.value);
  } catch {
    return { kind: "unavailable" };
  }

  if (result.error) return mutationFailure(result.error);

  const product = parseProductMutation(result.data);
  if (!product) return { kind: "unavailable" };
  return { kind: "saved", product };
}
