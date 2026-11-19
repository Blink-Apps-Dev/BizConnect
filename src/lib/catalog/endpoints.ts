/**
 * M10.2C.2 — route handlers for a business's products and services.
 *
 *   GET   /api/businesses/[businessId]/products
 *   POST  /api/businesses/[businessId]/products
 *   PATCH /api/businesses/[businessId]/products/[productId]
 *
 * Plain `Request`/`Response` only, with the Supabase client injected, so every
 * branch runs in tests with a fake session and a fake store. Identity always
 * comes from `getVerifiedUser()`; the business id in the URL is a lookup key,
 * and the database decides whether the caller may read or write it.
 */

import { inspectSupabaseConfig, type EnvLike } from "../supabase/config";
import {
  readJsonBody,
  requireJsonContentType,
  requireMethod,
  requireSameOrigin,
  type GuardFailure,
} from "../auth/request";
import {
  apiError,
  AUTH_UNAVAILABLE_MESSAGE,
  jsonResponse,
  UNAUTHENTICATED_MESSAGE,
} from "../auth/responses";
import { getVerifiedUser, type AuthClient } from "../auth/service";
import { isUuid } from "../businesses/validation";
import {
  createProduct,
  loadProducts,
  updateProduct,
  type CatalogStore,
} from "./service";
import { isProductId, PRODUCT_BODY_LIMIT_BYTES } from "./validation";

export interface CatalogEndpointDeps {
  env: EnvLike;
  createClient: () => Promise<{ auth: AuthClient; catalog: CatalogStore }>;
}

export const PRODUCTS_UNAVAILABLE_MESSAGE =
  "This business's products could not be loaded. Please try again.";
export const PRODUCT_SAVE_UNAVAILABLE_MESSAGE =
  "This item could not be saved. Please try again.";
export const PRODUCT_NOT_PERMITTED_MESSAGE =
  "Only an owner or admin of this business can manage its products.";
export const PRODUCT_NOT_FOUND_MESSAGE =
  "That item could not be found on this business.";
export const BUSINESS_NOT_FOUND_MESSAGE =
  "That business could not be found on your account.";
export const PRODUCT_NAME_TAKEN_MESSAGE =
  "That item name is already used on this business. Choose a different name.";

export const CATALOG_METHODS = ["GET", "POST"];
export const CATALOG_ITEM_METHODS = ["PATCH"];

function guardResponse(failure: GuardFailure, allow?: string): Response {
  const headers: Record<string, string> = allow ? { allow } : {};
  return apiError(failure.status, failure.code, failure.message, { headers });
}

interface Session {
  auth: AuthClient;
  catalog: CatalogStore;
}

/**
 * Runs `handler` with verified clients, mapping a missing session and a missing
 * configuration to distinct, safe responses. The verified user id is passed in;
 * nothing in the request body or path can override it.
 */
async function withSession(
  deps: CatalogEndpointDeps,
  handler: (session: Session) => Promise<Response>,
): Promise<Response> {
  if (!inspectSupabaseConfig(deps.env).configured) {
    return apiError(
      503,
      "auth_not_configured",
      "Authentication is not enabled for this deployment.",
    );
  }

  let clients: Session;
  try {
    clients = await deps.createClient();
  } catch {
    return apiError(503, "auth_unavailable", AUTH_UNAVAILABLE_MESSAGE);
  }

  try {
    const current = await getVerifiedUser(clients.auth);

    if (current.kind === "unavailable") {
      return apiError(503, "auth_unavailable", AUTH_UNAVAILABLE_MESSAGE);
    }
    if (current.kind === "unauthenticated") {
      return apiError(401, "unauthenticated", UNAUTHENTICATED_MESSAGE);
    }

    return await handler(clients);
  } catch {
    return apiError(503, "auth_unavailable", AUTH_UNAVAILABLE_MESSAGE);
  }
}

/** GET and POST /api/businesses/[businessId]/products */
export async function handleProducts(
  request: Request,
  deps: CatalogEndpointDeps,
  businessId: string,
): Promise<Response> {
  const method = requireMethod(request, CATALOG_METHODS);
  if (method) return guardResponse(method, CATALOG_METHODS.join(", "));

  if (request.method.toUpperCase() === "POST") {
    const origin = requireSameOrigin(request);
    if (origin) return guardResponse(origin);

    const contentType = requireJsonContentType(request);
    if (contentType) return guardResponse(contentType);
  }

  const upper = request.method.toUpperCase();

  return withSession(deps, async ({ catalog }) => {
    if (!isUuid(businessId)) {
      return apiError(404, "business_not_found", BUSINESS_NOT_FOUND_MESSAGE);
    }

    if (upper === "GET") {
      const loaded = await loadProducts(catalog, businessId);
      if (loaded.kind === "unavailable") {
        return apiError(503, "products_unavailable", PRODUCTS_UNAVAILABLE_MESSAGE);
      }
      return jsonResponse({ products: loaded.products }, 200);
    }

    const body = await readJsonBody(request, PRODUCT_BODY_LIMIT_BYTES);
    if (!body.ok) return guardResponse(body.failure);

    const created = await createProduct(catalog, businessId, body.value);
    switch (created.kind) {
      case "saved":
        return jsonResponse({ product: created.product }, 201);
      case "invalid":
        return apiError(422, created.code, created.message, { fields: created.errors });
      case "not_permitted":
        return apiError(403, "not_permitted", PRODUCT_NOT_PERMITTED_MESSAGE);
      case "not_found":
        return apiError(404, "business_not_found", BUSINESS_NOT_FOUND_MESSAGE);
      case "name_taken":
        return apiError(409, "product_name_taken", PRODUCT_NAME_TAKEN_MESSAGE);
      case "unauthenticated":
        return apiError(401, "unauthenticated", UNAUTHENTICATED_MESSAGE);
      case "unavailable":
      default:
        return apiError(
          503,
          "products_unavailable",
          PRODUCT_SAVE_UNAVAILABLE_MESSAGE,
        );
    }
  });
}

/** PATCH /api/businesses/[businessId]/products/[productId] */
export async function handleProduct(
  request: Request,
  deps: CatalogEndpointDeps,
  businessId: string,
  productId: string,
): Promise<Response> {
  const method = requireMethod(request, CATALOG_ITEM_METHODS);
  if (method) return guardResponse(method, CATALOG_ITEM_METHODS.join(", "));

  const origin = requireSameOrigin(request);
  if (origin) return guardResponse(origin);

  const contentType = requireJsonContentType(request);
  if (contentType) return guardResponse(contentType);

  return withSession(deps, async ({ catalog }) => {
    if (!isUuid(businessId)) {
      return apiError(404, "business_not_found", BUSINESS_NOT_FOUND_MESSAGE);
    }
    if (!isProductId(productId)) {
      return apiError(404, "product_not_found", PRODUCT_NOT_FOUND_MESSAGE);
    }

    const body = await readJsonBody(request, PRODUCT_BODY_LIMIT_BYTES);
    if (!body.ok) return guardResponse(body.failure);

    const saved = await updateProduct(catalog, businessId, productId, body.value);
    switch (saved.kind) {
      case "saved":
        return jsonResponse({ product: saved.product }, 200);
      case "invalid":
        return apiError(422, saved.code, saved.message, { fields: saved.errors });
      case "not_permitted":
        return apiError(403, "not_permitted", PRODUCT_NOT_PERMITTED_MESSAGE);
      case "not_found":
        return apiError(404, "product_not_found", PRODUCT_NOT_FOUND_MESSAGE);
      case "name_taken":
        return apiError(409, "product_name_taken", PRODUCT_NAME_TAKEN_MESSAGE);
      case "unauthenticated":
        return apiError(401, "unauthenticated", UNAUTHENTICATED_MESSAGE);
      case "unavailable":
      default:
        return apiError(
          503,
          "products_unavailable",
          PRODUCT_SAVE_UNAVAILABLE_MESSAGE,
        );
    }
  });
}
