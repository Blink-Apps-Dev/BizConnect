/**
 * M10.2C.2 — adapter from the Supabase server client to `CatalogStore`.
 *
 * Server-only: imported exclusively by the three catalogue route handlers.
 *
 * The user-scoped SSR client runs with the visitor's own JWT. Reads are filtered
 * by the business id and then by the `business_products_select_member` policy;
 * both mutations call a function that re-derives the caller's role from
 * auth.uid(). A service-role client would bypass all three checks and is
 * deliberately absent.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import type { CatalogStore } from "./service";

export const PRODUCT_COLUMNS = [
  "id",
  "business_id",
  "name",
  "description",
  "item_type",
  "price_minor_units",
  "currency",
  "is_available",
  "archived_at",
  "created_at",
  "updated_at",
].join(", ");

/** The only parameters the create function accepts. No owner or role field. */
export const CREATE_PRODUCT_RPC_ARGS = [
  "p_business_id",
  "p_name",
  "p_description",
  "p_item_type",
  "p_price_minor_units",
  "p_currency",
  "p_is_available",
] as const;

/** The update function adds the item id and the archive flag. */
export const UPDATE_PRODUCT_RPC_ARGS = [
  ...CREATE_PRODUCT_RPC_ARGS,
  "p_product_id",
  "p_archived",
] as const;

export function asCatalogStore(client: SupabaseClient): CatalogStore {
  return {
    async list(businessId) {
      const products: unknown[] = [];
      const pageSize = 200;
      let offset = 0;
      for (;;) {
        const { data, error, count } = await client
          .from("business_products")
          .select(PRODUCT_COLUMNS, { count: "exact" })
          .eq("business_id", businessId)
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .range(offset, offset + pageSize - 1);
        if (error) return { data: null, error };
        const page = data ?? [];
        products.push(...page);
        offset += page.length;
        if (page.length < pageSize) break;
        if (typeof count === "number" && offset >= count) break;
      }
      return { data: products, error: null };
    },

    async create(businessId, input) {
      const { data, error } = await client.rpc("create_business_product", {
        p_business_id: businessId,
        p_name: input.name,
        p_description: input.description,
        p_item_type: input.itemType,
        p_price_minor_units: input.priceMinorUnits,
        p_currency: input.currency,
        p_is_available: input.isAvailable,
      });
      return { data: data ?? null, error };
    },

    async update(businessId, productId, input) {
      const { data, error } = await client.rpc("update_business_product", {
        p_business_id: businessId,
        p_product_id: productId,
        p_name: input.name,
        p_description: input.description,
        p_item_type: input.itemType,
        p_price_minor_units: input.priceMinorUnits,
        p_currency: input.currency,
        p_is_available: input.isAvailable,
        p_archived: input.archived,
      });
      return { data: data ?? null, error };
    },
  };
}
