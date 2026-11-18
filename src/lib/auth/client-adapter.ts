/**
 * M10.2B.2 — adapter from the Supabase server client to `AuthClient`.
 *
 * Server-only: it is imported exclusively by `src/app/api/**\/route.ts`, never
 * by a Client Component. It narrows each Supabase result to plain data so the
 * endpoint layer never touches a session object, a provider error or a token.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import type { AuthClient, ProfileRow } from "./service";

const PROFILE_COLUMNS =
  "user_id, display_name, handle, locale, created_at, updated_at";

export function asAuthClient(client: SupabaseClient): AuthClient {
  return {
    async signUp(input) {
      const { data, error } = await client.auth.signUp({
        email: input.email,
        password: input.password,
        options: input.options,
      });
      return {
        data: { user: data.user, session: data.session },
        error,
      };
    },

    async signInWithPassword(input) {
      const { data, error } = await client.auth.signInWithPassword({
        email: input.email,
        password: input.password,
      });
      return {
        data: { user: data.user, session: data.session },
        error,
      };
    },

    async signOut() {
      // "local" clears this browser's session without revoking every other
      // device's refresh token.
      const { error } = await client.auth.signOut({ scope: "local" });
      return { error };
    },

    async getUser() {
      // getUser() revalidates the token with Supabase Auth; getSession() would
      // only decode the cookie and is not proof of identity.
      const { data, error } = await client.auth.getUser();
      return { data: { user: data.user }, error };
    },

    async getProfile(userId) {
      const { data, error } = await client
        .from("user_profiles")
        .select(PROFILE_COLUMNS)
        .eq("user_id", userId)
        .maybeSingle<ProfileRow>();
      return { data: data ?? null, error };
    },

    async ensureProfile() {
      const { error } = await client.rpc("ensure_user_profile");
      return { error };
    },
  };
}
