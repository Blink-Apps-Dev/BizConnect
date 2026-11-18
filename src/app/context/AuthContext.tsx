"use client";

/**
 * M10.2B.2 — account session context.
 *
 * The provider is a thin wrapper around `authReducer`: it performs same-origin
 * `fetch` calls to the auth endpoints and stores only the public user summary
 * returned by them. No token, session object or provider payload is ever kept
 * in React state, localStorage or sessionStorage — the session itself lives in
 * HttpOnly-ish Supabase cookies managed by the server.
 *
 * In `local` mode nothing is fetched and the shipped localStorage demo runs
 * exactly as before; `status` is simply anonymous.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  type ReactNode,
} from "react";

import {
  INITIAL_AUTH_STATE,
  authReducer,
  type AuthMode,
  type AuthState,
  type AuthUserSummary,
} from "@/lib/auth/state";
import { normaliseEmail, validateCredentials } from "@/lib/auth/validation";

export const MOCK_AUTH_DISABLED_MESSAGE =
  "Authentication is not enabled in demo mode.";
export const MOCK_PROFILE_DISABLED_MESSAGE =
  "Profile editing is not available in demo mode.";

export interface AuthActionResult {
  ok: boolean;
  status?: "signed_in" | "confirmation_required" | "signed_out";
  message?: string;
  fields?: { field: string; message: string }[];
}

interface AuthContextValue extends AuthState {
  authMode: AuthMode;
  signIn(input: { email: string; password: string }): Promise<AuthActionResult>;
  signUp(input: { email: string; password: string }): Promise<AuthActionResult>;
  signOut(): Promise<AuthActionResult>;
  updateDisplayName(displayName: string): Promise<AuthActionResult>;
  refresh(): Promise<void>;
  dismissError(): void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const GENERIC_ERROR = "Something went wrong. Please try again.";

interface ErrorPayload {
  error?: { code?: string; message?: string; fields?: { field: string; message: string }[] };
}

function readJson(payload: unknown): Record<string, unknown> | null {
  if (payload === null || typeof payload !== "object" || Array.isArray(payload)) return null;
  return payload as Record<string, unknown>;
}

function readUser(payload: unknown): AuthUserSummary | null {
  const record = readJson(payload);
  const user = readJson(record?.user);
  if (!user || typeof user.id !== "string") return null;
  return {
    id: user.id,
    email: typeof user.email === "string" ? user.email : null,
    displayName: typeof user.displayName === "string" ? user.displayName : null,
    createdAt: typeof user.createdAt === "string" ? user.createdAt : null,
  };
}

function readError(payload: unknown): { message: string; fields?: AuthActionResult["fields"] } | null {
  const body = readJson(payload) as ErrorPayload | null;
  const error = readJson(body?.error);
  if (!error) return null;
  const message = typeof error.message === "string" ? error.message : GENERIC_ERROR;
  const fields = Array.isArray(error.fields)
    ? error.fields.filter(
        (field): field is { field: string; message: string } =>
          readJson(field) !== null &&
          typeof (field as { field?: unknown }).field === "string" &&
          typeof (field as { message?: unknown }).message === "string",
      )
    : undefined;
  return { message, fields };
}

async function postJson(path: string, body: unknown): Promise<Response> {
  return fetch(path, {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(body),
  });
}

export function AuthProvider({
  authMode,
  children,
}: {
  authMode: AuthMode;
  children: ReactNode;
}) {
  const [state, dispatch] = useReducer(authReducer, INITIAL_AUTH_STATE);

  const refresh = useCallback(async () => {
    if (authMode !== "supabase") {
      dispatch({ type: "resolved", user: null });
      return;
    }

    dispatch({ type: "loading" });

    try {
      const response = await fetch("/api/me", {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
        headers: { accept: "application/json" },
      });

      // A verified "no session" answer is an ordinary anonymous state, not a
      // failure. Only a 5xx / unavailable provider keeps `error` status, so an
      // outage never silently signs the visitor out.
      if (response.status === 401) {
        dispatch({ type: "resolved", user: null });
        return;
      }

      const payload: unknown = await response.json().catch(() => null);

      if (!response.ok) {
        dispatch({
          type: "failed",
          message:
            readError(payload)?.message ??
            "Could not verify your session. Please try again.",
        });
        return;
      }

      dispatch({ type: "resolved", user: readUser(payload) });
    } catch {
      dispatch({
        type: "failed",
        message: "Could not reach the server. Check your connection and try again.",
      });
    }
  }, [authMode]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const signIn = useCallback(
    async (input: { email: string; password: string }): Promise<AuthActionResult> => {
      if (authMode !== "supabase") {
        return { ok: false, message: MOCK_AUTH_DISABLED_MESSAGE };
      }

      const validation = validateCredentials(input);
      if (!validation.ok) {
        return {
          ok: false,
          message: "Check the highlighted fields.",
          fields: validation.errors,
        };
      }

      try {
        const response = await postJson("/api/auth/login", {
          email: normaliseEmail(validation.value.email),
          password: validation.value.password,
        });
        const payload: unknown = await response.json().catch(() => null);

        if (response.ok) {
          const user = readUser(payload);
          if (user) {
            dispatch({ type: "resolved", user });
            return { ok: true, status: "signed_in" };
          }
        }

        const error = readError(payload);
        const message = error?.message ?? "Email or password is incorrect.";
        dispatch({ type: "reported", message });
        return { ok: false, message, fields: error?.fields };
      } catch {
        dispatch({ type: "reported", message: GENERIC_ERROR });
        return { ok: false, message: GENERIC_ERROR };
      }
    },
    [authMode],
  );

  const signUp = useCallback(
    async (input: { email: string; password: string }): Promise<AuthActionResult> => {
      if (authMode !== "supabase") {
        return { ok: false, message: MOCK_AUTH_DISABLED_MESSAGE };
      }

      const validation = validateCredentials(input);
      if (!validation.ok) {
        return {
          ok: false,
          message: "Check the highlighted fields.",
          fields: validation.errors,
        };
      }

      try {
        const response = await postJson("/api/auth/signup", {
          email: normaliseEmail(validation.value.email),
          password: validation.value.password,
        });
        const payload: unknown = await response.json().catch(() => null);

        if (response.status === 202) {
          dispatch({ type: "resolved", user: null });
          return {
            ok: true,
            status: "confirmation_required",
            message: "Check your inbox to confirm your email address, then sign in.",
          };
        }

        if (response.ok) {
          const user = readUser(payload);
          if (user) {
            dispatch({ type: "resolved", user });
            return { ok: true, status: "signed_in" };
          }
        }

        const error = readError(payload);
        const message = error?.message ?? GENERIC_ERROR;
        dispatch({ type: "reported", message });
        return { ok: false, message, fields: error?.fields };
      } catch {
        dispatch({ type: "reported", message: GENERIC_ERROR });
        return { ok: false, message: GENERIC_ERROR };
      }
    },
    [authMode],
  );

  /**
   * Saves the display name through the authenticated profile endpoint. The
   * server derives the row identity from the session, so only the new name is
   * sent. Nothing is written to local or session storage.
   */
  const updateDisplayName = useCallback(
    async (displayName: string): Promise<AuthActionResult> => {
      if (authMode !== "supabase") {
        return { ok: false, message: MOCK_PROFILE_DISABLED_MESSAGE };
      }

      try {
        const response = await fetch("/api/profile", {
          method: "PATCH",
          credentials: "same-origin",
          cache: "no-store",
          headers: { "content-type": "application/json", accept: "application/json" },
          body: JSON.stringify({ displayName }),
        });
        const payload: unknown = await response.json().catch(() => null);

        if (response.ok) {
          const profile = readJson(readJson(payload)?.profile);
          const saved =
            typeof profile?.displayName === "string" ? profile.displayName : null;
          if (saved !== null) {
            dispatch({ type: "profile_updated", displayName: saved });
            return { ok: true, message: "Display name saved." };
          }
        }

        if (response.status === 401) {
          dispatch({ type: "resolved", user: null });
        }

        const error = readError(payload);
        const message = error?.message ?? GENERIC_ERROR;
        dispatch({ type: "reported", message });
        return { ok: false, message, fields: error?.fields };
      } catch {
        dispatch({ type: "reported", message: GENERIC_ERROR });
        return { ok: false, message: GENERIC_ERROR };
      }
    },
    [authMode],
  );

  const signOut = useCallback(async (): Promise<AuthActionResult> => {
    if (authMode !== "supabase") {
      dispatch({ type: "signed_out" });
      return { ok: true, status: "signed_out" };
    }

    try {
      const response = await postJson("/api/auth/logout", {});
      if (response.ok) {
        dispatch({ type: "signed_out" });
        return { ok: true, status: "signed_out" };
      }

      const payload: unknown = await response.json().catch(() => null);
      const message = readError(payload)?.message ?? "Sign out failed. Please try again.";
      dispatch({ type: "reported", message });
      return { ok: false, message };
    } catch {
      const message = "Could not reach the server. Please try again.";
      dispatch({ type: "reported", message });
      return { ok: false, message };
    }
  }, [authMode]);

  const value = useMemo<AuthContextValue>(
    () => ({
      ...state,
      authMode,
      signIn,
      signUp,
      signOut,
      updateDisplayName,
      refresh,
      dismissError: () => dispatch({ type: "dismiss_error" }),
    }),
    [state, authMode, signIn, signUp, signOut, updateDisplayName, refresh],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within AuthProvider");
  return context;
}
