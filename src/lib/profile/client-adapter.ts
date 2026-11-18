/**
 * M10.2B.4 — adapter from the Supabase server client to `ProfileStore`.
 *
 * Server-only: imported exclusively by `src/app/api/profile/route.ts`.
 *
 * The user-scoped SSR client runs with the visitor's own JWT, so RLS
 * (`user_id = auth.uid()`) and the column-level `update (display_name, ...)`
 * grant are both active. The explicit `.eq("user_id", userId)` is defence in
 * depth: even if a policy were accidentally widened, this client can only name
 * the row of the user it was created for.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import type { ProfileRecord, ProfileStore } from "./service";

export const PROFILE_COLUMNS =
  "user_id, display_name, handle, locale, created_at, updated_at";

export function asProfileStore(client: SupabaseClient): ProfileStore {
  return {
    async read(userId) {
      const { data, error } = await client
        .from("user_profiles")
        .select(PROFILE_COLUMNS)
        .eq("user_id", userId)
        .maybeSingle<ProfileRecord>();
      return { data: data ?? null, error };
    },

    async ensure() {
      const { error } = await client.rpc("ensure_user_profile");
      return { error };
    },

    async update(userId, patch) {
      // Only display_name is writable through this adapter; the type of `patch`
      // keeps a caller from smuggling another column into the update.
      const { data, error } = await client
        .from("user_profiles")
        .update(patch)
        .eq("user_id", userId)
        .select(PROFILE_COLUMNS)
        .maybeSingle<ProfileRecord>();
      return { data: data ?? null, error };
    },
  };
}
