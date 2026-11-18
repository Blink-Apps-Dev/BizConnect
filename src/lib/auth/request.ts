/**
 * M10.2B.2 — request guards for the auth endpoints.
 *
 * These are pure functions over the standard `Request` interface, so they run
 * identically in a Node route handler, on the edge runtime and in tests.
 *
 * Mutating auth endpoints are same-origin only. A browser always sends an
 * `Origin` header on a cross-origin or same-origin `POST`, so requiring it to
 * match the request host blocks cross-site form posts and fetch calls. Supabase
 * session cookies are `SameSite=Lax` as well, so the two defences are
 * independent.
 */

import { AUTH_BODY_LIMIT_BYTES } from "./validation";

export interface GuardFailure {
  status: number;
  code: string;
  message: string;
}

function firstHeaderValue(value: string | null): string {
  if (!value) return "";
  return value.split(",")[0].trim();
}

/** Returns a failure unless the request uses one of the allowed methods. */
export function requireMethod(request: Request, allowed: string[]): GuardFailure | null {
  const method = request.method.toUpperCase();
  if (allowed.includes(method)) return null;
  return {
    status: 405,
    code: "method_not_allowed",
    message: `Use ${allowed.join(" or ")} for this endpoint.`,
  };
}

export function requireJsonContentType(request: Request): GuardFailure | null {
  const contentType = (request.headers.get("content-type") ?? "").toLowerCase();
  if (contentType.startsWith("application/json")) return null;
  return {
    status: 415,
    code: "unsupported_media_type",
    message: "Send the request body as application/json.",
  };
}

/**
 * True only when the request carries a browser `Origin` that matches the host
 * this deployment was reached on. `Host` / `x-forwarded-host` are used because
 * `request.url` is frequently an internal address behind a proxy.
 */
export function isSameOriginRequest(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;

  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;

  const forwardedProto = firstHeaderValue(request.headers.get("x-forwarded-proto"));
  if (forwardedProto && parsed.protocol !== `${forwardedProto}:`) return false;

  const forwardedHost = firstHeaderValue(request.headers.get("x-forwarded-host"));
  const host = firstHeaderValue(request.headers.get("host"));
  const expectedHost = forwardedHost || host || new URL(request.url).host;

  return parsed.host.length > 0 && parsed.host === expectedHost;
}

export function requireSameOrigin(request: Request): GuardFailure | null {
  if (isSameOriginRequest(request)) return null;
  return {
    status: 403,
    code: "untrusted_origin",
    message: "This request did not come from BizConnect.",
  };
}

export interface JsonBodySuccess {
  ok: true;
  value: unknown;
}

export interface JsonBodyFailure {
  ok: false;
  failure: GuardFailure;
}

/**
 * Reads and parses a small JSON body. The declared length is checked before
 * reading, and the actual byte length is checked after, so a missing or lying
 * `Content-Length` cannot force a large allocation.
 *
 * `limitBytes` defaults to the credential limit; a narrower endpoint (the
 * profile update) passes its own smaller bound.
 */
export async function readJsonBody(
  request: Request,
  limitBytes: number = AUTH_BODY_LIMIT_BYTES,
): Promise<JsonBodySuccess | JsonBodyFailure> {
  const limit = Number.isFinite(limitBytes) && limitBytes >= 0 ? limitBytes : AUTH_BODY_LIMIT_BYTES;
  const declared = request.headers.get("content-length");
  if (declared !== null) {
    const declaredBytes = Number(declared);
    if (!Number.isFinite(declaredBytes) || declaredBytes < 0) {
      return {
        ok: false,
        failure: { status: 400, code: "invalid_request", message: "Invalid request body." },
      };
    }
    if (declaredBytes > limit) {
      return {
        ok: false,
        failure: { status: 413, code: "payload_too_large", message: "Request body is too large." },
      };
    }
  }

  let text: string;
  try {
    text = await request.text();
  } catch {
    return {
      ok: false,
      failure: { status: 400, code: "invalid_request", message: "Request body could not be read." },
    };
  }

  if (new TextEncoder().encode(text).length > limit) {
    return {
      ok: false,
      failure: { status: 413, code: "payload_too_large", message: "Request body is too large." },
    };
  }

  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return {
      ok: false,
      failure: { status: 400, code: "invalid_json", message: "Request body must be valid JSON." },
    };
  }
}
