/**
 * M10.2C.1 — route handler for `/api/businesses`.
 *
 * A plain `Request` goes in and a plain `Response` comes out. No Next.js API is
 * imported and no Supabase client is constructed here, so every branch runs in
 * tests with a fake session and a fake store.
 *
 * Identity always comes from `getVerifiedUser()`. The body is read only for the
 * name, category and description; an owner id, business id, role or plan in it
 * is rejected outright. Both methods answer `Cache-Control: no-store` because
 * the body is scoped to one signed-in account.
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
import {
  createBusiness,
  loadBusinesses,
  updateBusinessProfile,
  type BusinessStore,
} from "./service";
import { BUSINESS_BODY_LIMIT_BYTES, isUuid } from "./validation";

export interface BusinessEndpointDeps {
  env: EnvLike;
  createClient: () => Promise<{ auth: AuthClient; businesses: BusinessStore }>;
}

export const BUSINESSES_UNAVAILABLE_MESSAGE =
  "Your businesses could not be loaded. Please try again.";
export const BUSINESS_CREATE_UNAVAILABLE_MESSAGE =
  "Your business could not be created. Please try again.";
export const BUSINESS_LIMIT_MESSAGE =
  "This account has used its business allowance. Upgrade your plan to add another business.";
export const BUSINESS_NAME_TAKEN_MESSAGE =
  "That business name is already used on this account. Choose a different name.";
export const BUSINESS_UPDATE_UNAVAILABLE_MESSAGE =
  "Your business could not be saved. Please try again.";
export const BUSINESS_NOT_FOUND_MESSAGE =
  "That business could not be found on your account.";
export const BUSINESS_NOT_PERMITTED_MESSAGE =
  "Only an owner or admin of this business can change its details.";

export const PROFILE_ALLOWED_METHODS = ["PATCH"];

const ALLOWED_METHODS = ["GET", "POST"];

function guardResponse(failure: GuardFailure, allow?: string): Response {
  const headers: Record<string, string> = allow ? { allow } : {};
  return apiError(failure.status, failure.code, failure.message, { headers });
}

function withSession(
  deps: BusinessEndpointDeps,
  handler: (clients: { auth: AuthClient; businesses: BusinessStore }) => Promise<Response>,
): Promise<Response> {
  return (async () => {
    let clients: { auth: AuthClient; businesses: BusinessStore };
    try {
      clients = await deps.createClient();
    } catch {
      return apiError(503, "auth_unavailable", AUTH_UNAVAILABLE_MESSAGE);
    }

    try {
      return await handler(clients);
    } catch {
      return apiError(503, "auth_unavailable", AUTH_UNAVAILABLE_MESSAGE);
    }
  })();
}

/** GET and POST /api/businesses */
export async function handleBusinesses(
  request: Request,
  deps: BusinessEndpointDeps,
): Promise<Response> {
  const method = requireMethod(request, ALLOWED_METHODS);
  if (method) return guardResponse(method, ALLOWED_METHODS.join(", "));

  if (!inspectSupabaseConfig(deps.env).configured) {
    return apiError(
      503,
      "auth_not_configured",
      "Authentication is not enabled for this deployment.",
    );
  }

  if (request.method.toUpperCase() === "POST") {
    const origin = requireSameOrigin(request);
    if (origin) return guardResponse(origin);

    const contentType = requireJsonContentType(request);
    if (contentType) return guardResponse(contentType);
  }

  return withSession(deps, async ({ auth, businesses }) => {
    const current = await getVerifiedUser(auth);

    if (current.kind === "unavailable") {
      return apiError(503, "auth_unavailable", AUTH_UNAVAILABLE_MESSAGE);
    }
    if (current.kind === "unauthenticated") {
      return apiError(401, "unauthenticated", UNAUTHENTICATED_MESSAGE);
    }

    // The verified session supplies the account. Nothing else can.
    const userId = current.user.id;

    if (request.method.toUpperCase() === "GET") {
      const loaded = await loadBusinesses(businesses, userId);
      if (loaded.kind === "unavailable") {
        return apiError(503, "businesses_unavailable", BUSINESSES_UNAVAILABLE_MESSAGE);
      }
      return jsonResponse(
        { businesses: loaded.businesses, limit: loaded.limit },
        200,
      );
    }

    const body = await readJsonBody(request, BUSINESS_BODY_LIMIT_BYTES);
    if (!body.ok) return guardResponse(body.failure);

    const created = await createBusiness(businesses, body.value);
    switch (created.kind) {
      case "created":
        return jsonResponse({ business: created.business }, 201);
      case "invalid":
        return apiError(422, created.code, created.message, {
          fields: created.errors,
        });
      case "limit_reached":
        return apiError(409, "business_limit_reached", BUSINESS_LIMIT_MESSAGE);
      case "name_taken":
        return apiError(409, "business_name_taken", BUSINESS_NAME_TAKEN_MESSAGE);
      case "unauthenticated":
        return apiError(401, "unauthenticated", UNAUTHENTICATED_MESSAGE);
      case "unavailable":
      default:
        return apiError(
          503,
          "businesses_unavailable",
          BUSINESS_CREATE_UNAVAILABLE_MESSAGE,
        );
    }
  });
}

/** PATCH /api/businesses/[businessId] — update the editable business profile. */
export async function handleBusinessProfile(
  request: Request,
  deps: BusinessEndpointDeps,
  businessId: string,
): Promise<Response> {
  const method = requireMethod(request, PROFILE_ALLOWED_METHODS);
  if (method) return guardResponse(method, PROFILE_ALLOWED_METHODS.join(", "));

  if (!inspectSupabaseConfig(deps.env).configured) {
    return apiError(
      503,
      "auth_not_configured",
      "Authentication is not enabled for this deployment.",
    );
  }

  const origin = requireSameOrigin(request);
  if (origin) return guardResponse(origin);

  const contentType = requireJsonContentType(request);
  if (contentType) return guardResponse(contentType);

  // A malformed id cannot match a row, so it is answered as "not found" rather
  // than being passed to the database.
  if (!isUuid(businessId)) {
    return apiError(404, "business_not_found", BUSINESS_NOT_FOUND_MESSAGE);
  }

  return withSession(deps, async ({ auth, businesses }) => {
    const current = await getVerifiedUser(auth);

    if (current.kind === "unavailable") {
      return apiError(503, "auth_unavailable", AUTH_UNAVAILABLE_MESSAGE);
    }
    if (current.kind === "unauthenticated") {
      return apiError(401, "unauthenticated", UNAUTHENTICATED_MESSAGE);
    }

    const body = await readJsonBody(request, BUSINESS_BODY_LIMIT_BYTES);
    if (!body.ok) return guardResponse(body.failure);

    const saved = await updateBusinessProfile(businesses, businessId, body.value);
    switch (saved.kind) {
      case "updated":
        return jsonResponse({ business: saved.business }, 200);
      case "invalid":
        return apiError(422, saved.code, saved.message, { fields: saved.errors });
      case "not_permitted":
        return apiError(403, "not_permitted", BUSINESS_NOT_PERMITTED_MESSAGE);
      case "not_found":
        return apiError(404, "business_not_found", BUSINESS_NOT_FOUND_MESSAGE);
      case "name_taken":
        return apiError(409, "business_name_taken", BUSINESS_NAME_TAKEN_MESSAGE);
      case "unauthenticated":
        return apiError(401, "unauthenticated", UNAUTHENTICATED_MESSAGE);
      case "unavailable":
      default:
        return apiError(
          503,
          "businesses_unavailable",
          BUSINESS_UPDATE_UNAVAILABLE_MESSAGE,
        );
    }
  });
}
