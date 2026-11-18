/**
 * M10.2B.2 — authentication state machine.
 *
 * The React provider is a thin wrapper around this reducer, so the loading,
 * sign-in, sign-out and failure transitions can be tested without a DOM. The
 * state holds only public identity data: never a token, session object or
 * provider credential.
 */

export type AuthMode = "local" | "supabase";

export type AuthStatus = "loading" | "authenticated" | "anonymous" | "error";

export interface AuthUserSummary {
  id: string;
  email: string | null;
  displayName: string | null;
  /** ISO timestamp of the personal profile row, when the server supplied it. */
  createdAt?: string | null;
}

export interface AuthState {
  status: AuthStatus;
  user: AuthUserSummary | null;
  error: string | null;
}

export const INITIAL_AUTH_STATE: AuthState = {
  status: "loading",
  user: null,
  error: null,
};

export type AuthEvent =
  | { type: "loading" }
  | { type: "resolved"; user: AuthUserSummary | null }
  | { type: "failed"; message: string }
  | { type: "reported"; message: string }
  | { type: "profile_updated"; displayName: string }
  | { type: "dismiss_error" }
  | { type: "signed_out" };

export function authReducer(state: AuthState, event: AuthEvent): AuthState {
  switch (event.type) {
    case "loading":
      // Keep a known user visible while a background refresh runs.
      return { ...state, status: state.user ? "authenticated" : "loading", error: null };

    case "resolved":
      return event.user
        ? { status: "authenticated", user: event.user, error: null }
        : { status: "anonymous", user: null, error: null };

    case "failed":
      // A failed refresh must not silently promote or demote a user: keep the
      // last verified identity, surface the error and offer a retry.
      return state.user
        ? { status: "authenticated", user: state.user, error: event.message }
        : { status: "error", user: null, error: event.message };

    case "reported":
      // A form-level error (wrong password, unavailable service) with no state change.
      return { ...state, error: event.message };

    case "profile_updated":
      // Only an already-authenticated user can have a profile to update; a
      // stray event must not create an identity out of nothing.
      return state.user
        ? { ...state, user: { ...state.user, displayName: event.displayName } }
        : state;

    case "dismiss_error":
      return {
        status: state.status === "error" && !state.user ? "anonymous" : state.status,
        user: state.user,
        error: null,
      };

    case "signed_out":
      return { status: "anonymous", user: null, error: null };

    default:
      return state;
  }
}
