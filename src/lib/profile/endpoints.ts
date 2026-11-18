/**
 * M10.2B.4 — route handler for `/api/profile`.
 *
 * A plain `Request` goes in and a plain `Response` comes out. No Next.js API is
 * imported and no Supabase client is constructed here, so every branch runs in
 * tests with a fake session and a fake store.
 *
 * Identity always comes from `getVerifiedUser()`, which revalidates the token
 * with Supabase Auth. The request body is used only for the display name; any
 * user id, email or role in it is rejected outright.
 *
 * Both methods answer `Cache-Control: no-store` because the body is personal.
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
  loadProfile,
  saveDisplayName,
  type ProfileStore,
} from "./service";
import { PROFILE_BODY_LIMIT_BYTES } from "./validation";

export interface ProfileEndpointDeps {
  env: EnvLike;
  createClient: () => Promise<{ auth: AuthClient; profiles: ProfileStore }>;
}

export const PROFILE_UNAVAILABLE_MESSAGE =
  "Your profile could not be loaded. Please try again.";

const ALLOWED_METHODS = ["GET", "PATCH"];

function guardResponse(failure: GuardFailure, allow?: string): Response {
  const headers: Record<string, string> = allow ? { allow } : {};
  return apiError(failure.status, failure.code, failure.message, { headers });
}

function withSession(
  deps: ProfileEndpointDeps,
  handler: (clients: { auth: AuthClient; profiles: ProfileStore }) => Promise<Response>,
): Promise<Response> {
  return (async () => {
    let clients: { auth: AuthClient; profiles: ProfileStore };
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

/** GET and PATCH /api/profile */
export async function handleProfile(
  request: Request,
  deps: ProfileEndpointDeps,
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

  if (request.method.toUpperCase() === "PATCH") {
    const origin = requireSameOrigin(request);
    if (origin) return guardResponse(origin);

    const contentType = requireJsonContentType(request);
    if (contentType) return guardResponse(contentType);
  }

  return withSession(deps, async ({ auth, profiles }) => {
    const current = await getVerifiedUser(auth);

    if (current.kind === "unavailable") {
      return apiError(503, "auth_unavailable", AUTH_UNAVAILABLE_MESSAGE);
    }
    if (current.kind === "unauthenticated") {
      return apiError(401, "unauthenticated", UNAUTHENTICATED_MESSAGE);
    }

    // The verified session supplies the row identity. Nothing else can.
    const userId = current.user.id;

    if (request.method.toUpperCase() === "GET") {
      const loaded = await loadProfile(profiles, userId);
      if (loaded.kind === "unavailable") {
        return apiError(503, "profile_unavailable", PROFILE_UNAVAILABLE_MESSAGE);
      }
      return jsonResponse({ profile: loaded.profile }, 200);
    }

    const body = await readJsonBody(request, PROFILE_BODY_LIMIT_BYTES);
    if (!body.ok) return guardResponse(body.failure);

    const saved = await saveDisplayName(profiles, userId, body.value);
    switch (saved.kind) {
      case "updated":
        return jsonResponse({ profile: saved.profile }, 200);
      case "invalid":
        return apiError(422, saved.code, saved.message, { fields: saved.errors });
      case "unavailable":
      default:
        return apiError(503, "profile_unavailable", PROFILE_UNAVAILABLE_MESSAGE);
    }
  });
}
