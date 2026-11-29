/**
 * M10.2C.1 — adapter from the Supabase server client to `BusinessStore`.
 *
 * Server-only: imported exclusively by `src/app/api/businesses/route.ts`.
 *
 * The user-scoped SSR client runs with the visitor's own JWT, so RLS is active
 * on every read (`is_business_member`) and the create RPC executes as that user,
 * with `auth.uid()` inside the database function deciding ownership. A
 * service-role client would bypass both guarantees and is deliberately absent.
 *
 * `listOwned` filters by the verified user id as well as the RLS predicate:
 * even if a policy were widened, this client can only name its own memberships.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import type { BusinessStore } from "./service";

export const OWNED_BUSINESS_COLUMNS = [
  "business_id",
  "role",
  "status",
  "businesses ( id, name, status, created_at, business_profiles ( handle, category, tagline, city, region, country_code, currency ) )",
].join(", ");

/** The only parameters the profile update function accepts. No owner or role. */
export const UPDATE_BUSINESS_PROFILE_ARGS = [
  "p_business_id",
  "p_name",
  "p_category",
  "p_description",
  "p_city",
  "p_region",
  "p_country_code",
  "p_currency",
] as const;

/** The only parameters the create function accepts. There is no owner field. */
export const CREATE_BUSINESS_ARGS = ["p_name", "p_category", "p_description"] as const;

export function asBusinessStore(client: SupabaseClient): BusinessStore {
  return {
    async listOwned(userId) {
      const memberships: unknown[] = [];
      const pageSize = 200;
      let offset = 0;
      for (;;) {
        const { data, error, count } = await client
          .from("business_memberships")
          .select(OWNED_BUSINESS_COLUMNS, { count: "exact" })
          .eq("user_id", userId)
          .eq("role", "owner")
          .eq("status", "active")
          .order("created_at", { ascending: true })
          .order("business_id", { ascending: true })
          .range(offset, offset + pageSize - 1);
        if (error) return { data: null, error };
        const page = data ?? [];
        memberships.push(...page);
        offset += page.length;
        if (page.length < pageSize) break;
        if (typeof count === "number" && offset >= count) break;
      }
      return { data: memberships, error: null };
    },

    async create(input) {
      const { data, error } = await client.rpc("create_business", {
        p_name: input.name,
        p_category: input.category,
        p_description: input.description,
      });
      return { data: data ?? null, error };
    },

    async accountLimit() {
      const { data, error } = await client.rpc("business_account_limit");
      return { data: data ?? null, error };
    },

    async updateProfile(businessId, input) {
      const { data, error } = await client.rpc("update_business_profile", {
        p_business_id: businessId,
        p_name: input.name,
        p_category: input.category,
        p_description: input.description,
        p_city: input.city,
        p_region: input.region,
        p_country_code: input.countryCode,
        p_currency: input.currency,
      });
      return { data: data ?? null, error };
    },
  };
}
