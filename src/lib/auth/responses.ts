/**
 * M10.2B.2 — safe JSON responses.
 *
 * Every auth response is uncacheable and carries only a status, a code and a
 * human message. Access tokens, refresh tokens and provider payloads are never
 * serialised, so a response body can be shown in a UI or stored in a log
 * without leaking a credential.
 */

export const AUTH_NO_STORE = "no-store, max-age=0";

export const AUTH_UNAVAILABLE_MESSAGE =
  "Authentication is temporarily unavailable. Please try again shortly.";
export const INVALID_CREDENTIALS_MESSAGE = "Email or password is incorrect.";
export const UNAUTHENTICATED_MESSAGE = "Sign in to continue.";
export const CONFIRMATION_REQUIRED_MESSAGE =
  "Check your inbox to confirm your email address, then sign in.";

export interface ApiFieldError {
  field: string;
  message: string;
}

export function jsonResponse(
  body: unknown,
  status = 200,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": AUTH_NO_STORE,
      pragma: "no-cache",
      ...headers,
    },
  });
}

export function apiError(
  status: number,
  code: string,
  message: string,
  options: { fields?: ApiFieldError[]; headers?: Record<string, string> } = {},
): Response {
  return jsonResponse(
    {
      error: {
        code,
        message,
        ...(options.fields ? { fields: options.fields } : {}),
      },
    },
    status,
    options.headers,
  );
}
