/**
 * M10.2B.3 — route-access policy.
 *
 * One pure decision function answers a single question for middleware and for
 * tests: given the auth mode, the request and the classified session, may this
 * request continue?
 *
 * Keeping it pure means the redirect rules, the loop guard and the open
 * redirect guard are all executable in a Node test with no Next.js runtime,
 * no browser and no Supabase project.
 *
 * Rules:
 *   - `AUTH_MODE=local` is never gated; the shipped demo is unchanged.
 *   - Public: the sign-in page, the auth endpoints (signup/login/logout), the
 *     session probe `/api/me` (which itself answers 401/503), and anonymous
 *     `POST /api/enquiries` submissions.
 *   - Everything else is private. Page GET/HEAD requests redirect to the
 *     sign-in page; any other request is denied with a non-sensitive 401.
 *   - An unavailable auth provider is a 503, never a sign-out.
 */

import type { AuthMode } from "../supabase/config";
import { UNAUTHENTICATED_MESSAGE } from "./responses";
import type { SessionStatus } from "./session";

export const LOGIN_PATH = "/login";
export const NEXT_PARAM = "next";
/** Upper bound for a `next` target, so a redirect cannot be used as a payload. */
export const MAX_NEXT_LENGTH = 512;
const AUTH_API_PREFIX = "/api/auth";
const SESSION_PROBE_PATH = "/api/me";
const PUBLIC_ENQUIRY_PATH = "/api/enquiries";
const SAFE_BASE_ORIGIN = "https://bizconnect.invalid";
const REDIRECT_METHODS = new Set(["GET", "HEAD"]);

export { UNAUTHENTICATED_MESSAGE };
export const SESSION_UNAVAILABLE_MESSAGE =
  "We could not verify your session right now. Please try again.";

export type DenyCode = "unauthenticated" | "auth_unavailable";

export type RouteAccessDecision =
  | { action: "allow" }
  | { action: "redirect"; location: string }
  | { action: "deny"; status: 401 | 503; code: DenyCode; message: string; api: boolean };

export interface RouteAccessInput {
  authMode: AuthMode;
  method: string;
  pathname: string;
  /** Query string, with or without the leading `?`. */
  search?: string;
  session: SessionStatus;
}

/** Strips query/hash, forces a leading slash and trailing slashes away. */
export function normalisePathname(pathname: string): string {
  const raw = typeof pathname === "string" ? pathname : "";
  const withoutQuery = raw.split("?")[0].split("#")[0];
  const withLeadingSlash = withoutQuery.startsWith("/") ? withoutQuery : `/${withoutQuery}`;
  if (withLeadingSlash === "/") return "/";
  const trimmed = withLeadingSlash.replace(/\/+$/, "");
  return trimmed.length > 0 ? trimmed : "/";
}

export function isApiPath(pathname: string): boolean {
  return normalisePathname(pathname).startsWith("/api/");
}

/**
 * Paths reachable without a session.
 *
 * `/api/me` is deliberately public at the routing layer: it is the identity
 * probe the client uses before it knows whether anyone is signed in, and its
 * handler answers `401 unauthenticated` (or `503 auth_unavailable`) itself.
 */
export function isPublicPath(pathname: string): boolean {
  const path = normalisePathname(pathname);
  if (path === LOGIN_PATH) return true;
  if (path === AUTH_API_PREFIX || path.startsWith(`${AUTH_API_PREFIX}/`)) return true;
  if (path === SESSION_PROBE_PATH) return true;
  return false;
}

/** Only the exact anonymous submission verb bypasses the session gate. */
export function isPublicEnquiryPost(pathname: string, method: string): boolean {
  return normalisePathname(pathname) === PUBLIC_ENQUIRY_PATH &&
    (method || "").toUpperCase() === "POST";
}

export function isProtectedPath(pathname: string): boolean {
  return !isPublicPath(pathname);
}

function readSearch(search: string | undefined): string {
  if (typeof search !== "string" || search.length === 0) return "";
  return search.startsWith("?") ? search : `?${search}`;
}

/**
 * Reads the `next` parameter without throwing on a malformed query string.
 */
export function readNextParam(search: string | undefined): string | null {
  const query = readSearch(search);
  if (query.length === 0) return null;
  try {
    return new URLSearchParams(query.slice(1)).get(NEXT_PARAM);
  } catch {
    return null;
  }
}

/**
 * Validates a post-login destination.
 *
 * Only a same-origin application page path is accepted. Protocol-relative
 * values, absolute URLs, backslash tricks, control characters, API endpoints
 * and the sign-in page itself all collapse to `/`, so the parameter cannot be
 * used for an open redirect and cannot bounce the visitor back into a loop.
 */
export function safeNextPath(candidate: unknown): string {
  if (typeof candidate !== "string") return "/";

  const value = candidate.trim();
  if (value.length === 0 || value.length > MAX_NEXT_LENGTH) return "/";
  if (!value.startsWith("/") || value.startsWith("//")) return "/";
  if (value.includes("\\")) return "/";
  if (/[\u0000-\u001f\u007f]/.test(value)) return "/";

  let parsed: URL;
  try {
    parsed = new URL(value, SAFE_BASE_ORIGIN);
  } catch {
    return "/";
  }

  if (parsed.origin !== SAFE_BASE_ORIGIN) return "/";
  if (!parsed.pathname.startsWith("/") || parsed.pathname.startsWith("//")) return "/";

  const path = normalisePathname(parsed.pathname);
  if (path === LOGIN_PATH) return "/";
  if (isApiPath(path)) return "/";

  return `${parsed.pathname}${parsed.search}${parsed.hash}`;
}

/** `/login` for the default destination, otherwise `/login?next=…`. */
export function buildLoginLocation(target: string): string {
  const safe = safeNextPath(target);
  if (safe === "/") return LOGIN_PATH;
  return `${LOGIN_PATH}?${NEXT_PARAM}=${encodeURIComponent(safe)}`;
}

export function decideRouteAccess(input: RouteAccessInput): RouteAccessDecision {
  // The shipped local demo is never gated: no session exists in this mode.
  if (input.authMode !== "supabase") return { action: "allow" };

  const path = normalisePathname(input.pathname);
  const method = (input.method || "GET").toUpperCase();
  const search = readSearch(input.search);
  const api = isApiPath(path);

  if (isPublicPath(path) || isPublicEnquiryPost(path, method)) {
    // An authenticated visitor has no business on the sign-in page; send them
    // to a validated destination instead. `safeNextPath` never returns
    // `/login`, so this cannot create a redirect loop.
    if (
      path === LOGIN_PATH &&
      !api &&
      input.session === "authenticated" &&
      REDIRECT_METHODS.has(method)
    ) {
      const target = safeNextPath(readNextParam(search));
      if (target !== LOGIN_PATH) return { action: "redirect", location: target };
    }

    return { action: "allow" };
  }

  // A provider outage must never be reported as a signed-out visitor.
  if (input.session === "unavailable") {
    return {
      action: "deny",
      status: 503,
      code: "auth_unavailable",
      message: SESSION_UNAVAILABLE_MESSAGE,
      api,
    };
  }

  if (input.session === "authenticated") return { action: "allow" };

  // A page visit gets the sign-in page and comes back afterwards; any other
  // method (a future server action or form post) is refused outright, because
  // redirecting a state-changing request is unsafe.
  if (!api && REDIRECT_METHODS.has(method)) {
    return {
      action: "redirect",
      location: buildLoginLocation(`${path}${search}`),
    };
  }

  return {
    action: "deny",
    status: 401,
    code: "unauthenticated",
    message: UNAUTHENTICATED_MESSAGE,
    api,
  };
}
