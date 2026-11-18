/**
 * M10.2B.2 — route handlers for /api/auth/* and /api/me.
 *
 * These functions take the standard `Request` and a dependency object, and
 * return a standard `Response`. They import no Next.js API and never construct
 * a Supabase client themselves, so every branch is covered by tests with a
 * fake client.
 *
 * Each src/app/api route module only wires the real server client into them.
 */

import { inspectSupabaseConfig, type EnvLike } from "../supabase/config";
import {
  deriveDisplayName,
  normaliseEmail,
  validateCredentials,
} from "./validation";
import {
  readJsonBody,
  requireJsonContentType,
  requireMethod,
  requireSameOrigin,
  type GuardFailure,
} from "./request";
import {
  apiError,
  AUTH_UNAVAILABLE_MESSAGE,
  CONFIRMATION_REQUIRED_MESSAGE,
  INVALID_CREDENTIALS_MESSAGE,
  jsonResponse,
  UNAUTHENTICATED_MESSAGE,
} from "./responses";
import {
  getVerifiedUser,
  signInWithPassword,
  signOutSession,
  signUpWithPassword,
  type AuthClient,
} from "./service";

export interface AuthEndpointDeps {
  env: EnvLike;
  createClient: () => Promise<AuthClient>;
}

function guardResponse(failure: GuardFailure): Response {
  const headers: Record<string, string> = failure.status === 405 ? { allow: "POST" } : {};
  return apiError(failure.status, failure.code, failure.message, { headers });
}

function isAuthConfigured(env: EnvLike): boolean {
  return inspectSupabaseConfig(env).configured;
}

function notConfigured(): Response {
  return apiError(
    503,
    "auth_not_configured",
    "Authentication is not enabled for this deployment.",
  );
}

async function withClient(
  deps: AuthEndpointDeps,
  handler: (client: AuthClient) => Promise<Response>,
): Promise<Response> {
  let client: AuthClient;
  try {
    client = await deps.createClient();
  } catch {
    return apiError(503, "auth_unavailable", AUTH_UNAVAILABLE_MESSAGE);
  }

  try {
    return await handler(client);
  } catch {
    return apiError(503, "auth_unavailable", AUTH_UNAVAILABLE_MESSAGE);
  }
}

/** Reads and validates a credentials payload; returns a Response on failure. */
async function readCredentials(
  request: Request,
): Promise<{ ok: true; value: { email: string; password: string } } | { ok: false; response: Response }> {
  const body = await readJsonBody(request);
  if (!body.ok) return { ok: false, response: guardResponse(body.failure) };

  const validation = validateCredentials(body.value);
  if (!validation.ok) {
    return {
      ok: false,
      response: apiError(422, "invalid_input", "Check the highlighted fields.", {
        fields: validation.errors,
      }),
    };
  }

  return { ok: true, value: validation.value };
}

/** POST /api/auth/signup */
export async function handleSignup(
  request: Request,
  deps: AuthEndpointDeps,
): Promise<Response> {
  const method = requireMethod(request, ["POST"]);
  if (method) return guardResponse(method);
  if (!isAuthConfigured(deps.env)) return notConfigured();

  const origin = requireSameOrigin(request);
  if (origin) return guardResponse(origin);

  const contentType = requireJsonContentType(request);
  if (contentType) return guardResponse(contentType);

  const credentials = await readCredentials(request);
  if (!credentials.ok) return credentials.response;

  return withClient(deps, async (client) => {
    const outcome = await signUpWithPassword(client, {
      email: normaliseEmail(credentials.value.email),
      password: credentials.value.password,
    });

    switch (outcome.kind) {
      case "signed_in":
        return jsonResponse({ status: "signed_in", user: outcome.user }, 201);
      case "confirmation_required":
        return jsonResponse(
          { status: "confirmation_required", message: CONFIRMATION_REQUIRED_MESSAGE },
          202,
        );
      case "rate_limited":
        return apiError(
          429,
          "rate_limited",
          "Too many attempts. Wait a moment and try again.",
        );
      case "unavailable":
      default:
        return apiError(503, "auth_unavailable", AUTH_UNAVAILABLE_MESSAGE);
    }
  });
}

/** POST /api/auth/login */
export async function handleLogin(
  request: Request,
  deps: AuthEndpointDeps,
): Promise<Response> {
  const method = requireMethod(request, ["POST"]);
  if (method) return guardResponse(method);
  if (!isAuthConfigured(deps.env)) return notConfigured();

  const origin = requireSameOrigin(request);
  if (origin) return guardResponse(origin);

  const contentType = requireJsonContentType(request);
  if (contentType) return guardResponse(contentType);

  const credentials = await readCredentials(request);
  if (!credentials.ok) return credentials.response;

  return withClient(deps, async (client) => {
    const outcome = await signInWithPassword(client, credentials.value);

    switch (outcome.kind) {
      case "signed_in":
        return jsonResponse({ status: "signed_in", user: outcome.user }, 200);
      case "rate_limited":
        return apiError(
          429,
          "rate_limited",
          "Too many attempts. Wait a moment and try again.",
        );
      case "invalid_credentials":
        // One generic message for unknown addresses, wrong passwords and
        // unconfirmed accounts alike.
        return apiError(401, "invalid_credentials", INVALID_CREDENTIALS_MESSAGE);
      case "unavailable":
      default:
        return apiError(503, "auth_unavailable", AUTH_UNAVAILABLE_MESSAGE);
    }
  });
}

/** POST /api/auth/logout */
export async function handleLogout(
  request: Request,
  deps: AuthEndpointDeps,
): Promise<Response> {
  const method = requireMethod(request, ["POST"]);
  if (method) return guardResponse(method);
  if (!isAuthConfigured(deps.env)) return notConfigured();

  const origin = requireSameOrigin(request);
  if (origin) return guardResponse(origin);

  const contentType = requireJsonContentType(request);
  if (contentType) return guardResponse(contentType);

  // Logout takes no body; drain a tiny one so the connection is not left half-read.
  await request.text().catch(() => "");

  return withClient(deps, async (client) => {
    const outcome = await signOutSession(client);
    if (outcome.kind === "unavailable") {
      return apiError(503, "sign_out_failed", AUTH_UNAVAILABLE_MESSAGE);
    }
    return jsonResponse({ status: "signed_out" }, 200);
  });
}

/** GET /api/me */
export async function handleMe(
  request: Request,
  deps: AuthEndpointDeps,
): Promise<Response> {
  const method = requireMethod(request, ["GET"]);
  if (method) return guardResponse(method);
  if (!isAuthConfigured(deps.env)) return notConfigured();

  return withClient(deps, async (client) => {
    const current = await getVerifiedUser(client);

    // A provider outage is not a sign-out: answer 503 so the client keeps the
    // identity it already verified instead of dropping it.
    if (current.kind === "unavailable") {
      return apiError(503, "auth_unavailable", AUTH_UNAVAILABLE_MESSAGE);
    }
    if (current.kind === "unauthenticated") {
      return apiError(401, "unauthenticated", UNAUTHENTICATED_MESSAGE);
    }

    return jsonResponse(
      {
        user: {
          id: current.user.id,
          email: current.user.email,
          displayName:
            current.user.displayName ?? deriveDisplayName(current.user.email ?? ""),
          // Read-only account age for the settings page; null when unknown.
          createdAt: current.profile?.created_at ?? null,
        },
      },
      200,
    );
  });
}
