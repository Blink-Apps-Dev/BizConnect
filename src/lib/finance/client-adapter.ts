/**
 * M10.5 — adapter from the Supabase server client to `FinancialStore`.
 *
 * Server-only: imported exclusively by the finance route handlers.
 *
 * Every read is a plain table select that row level security filters by the
 * caller's own JWT, and the one write calls `record_financial_transaction`,
 * which re-derives the caller's role from `auth.uid()`. A service-role client
 * would bypass all of that and is deliberately absent.
 *
 * The limits bound one page of work for the demo; they are not quotas. A
 * business with more ledger rows than `FINANCIAL_READ_LIMIT` sees the newest
 * ones, which is why the period picker exists rather than an infinite list.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { FINANCIAL_READ_LIMIT } from "./validation";
import type { FinancialInput } from "./types";
import type { FinancialStore } from "./service";

export const FINANCIAL_RECORD_COLUMNS = [
  "id",
  "business_id",
  "kind",
  "amount_minor_units",
  "currency",
  "occurred_on",
  "title",
  "product_id",
  "lead_id",
  "category",
  "note",
  "created_at",
].join(", ");

export const FINANCIAL_PRODUCT_COLUMNS = [
  "id",
  "name",
  "price_minor_units",
  "currency",
  "archived_at",
].join(", ");

export const FINANCIAL_ENQUIRY_REF_COLUMNS = ["id", "product_id"].join(", ");

export const FINANCIAL_LEAD_REF_COLUMNS = [
  "id",
  "enquiry_id",
  "status",
  "product_id",
  "currency",
  "converted_at",
].join(", ");

/** Pipeline reads are page-sized, not the ledger: they only feed comparisons. */
export const FINANCIAL_REF_PAGE_SIZE = 200;

/** The only parameters the recording function accepts. */
export const RECORD_FINANCIAL_RPC_ARGS = [
  "p_business_id",
  "p_kind",
  "p_amount_minor_units",
  "p_currency",
  "p_occurred_on",
  "p_title",
  "p_product_id",
  "p_lead_id",
  "p_category",
  "p_note",
] as const;

/** The whole RPC parameter list, in declaration order. */
export const FINANCIAL_RPC_SIGNATURE = [
  "uuid",
  "text",
  "bigint",
  "text",
  "date",
  "text",
  "uuid",
  "uuid",
  "text",
  "text",
] as const;

export function asFinancialStore(client: SupabaseClient): FinancialStore {
  return {
    async listRecords(businessId) {
      const { data, error } = await client
        .from("financial_transactions")
        .select(FINANCIAL_RECORD_COLUMNS)
        .eq("business_id", businessId)
        .order("occurred_on", { ascending: false })
        .order("id", { ascending: false })
        .limit(FINANCIAL_READ_LIMIT);
      return { data: data ?? null, error };
    },

    async listProducts(businessId) {
      const { data, error } = await client
        .from("business_products")
        .select(FINANCIAL_PRODUCT_COLUMNS)
        .eq("business_id", businessId)
        .order("name", { ascending: true })
        .limit(FINANCIAL_REF_PAGE_SIZE);
      return { data: data ?? null, error };
    },

    async listEnquiryRefs(businessId) {
      const { data, error } = await client
        .from("enquiries")
        .select(FINANCIAL_ENQUIRY_REF_COLUMNS)
        .eq("business_id", businessId)
        .order("created_at", { ascending: false })
        .limit(FINANCIAL_REF_PAGE_SIZE);
      return { data: data ?? null, error };
    },

    async listLeadRefs(businessId) {
      const { data, error } = await client
        .from("leads")
        .select(FINANCIAL_LEAD_REF_COLUMNS)
        .eq("business_id", businessId)
        .order("updated_at", { ascending: false })
        .limit(FINANCIAL_REF_PAGE_SIZE);
      return { data: data ?? null, error };
    },

    async record(businessId, input: FinancialInput) {
      const { data, error } = await client.rpc("record_financial_transaction", {
        p_business_id: businessId,
        p_kind: input.kind,
        p_amount_minor_units: input.amountMinorUnits,
        p_currency: input.currency,
        p_occurred_on: input.occurredOn,
        p_title: input.title,
        p_product_id: input.productId,
        p_lead_id: input.leadId,
        p_category: input.category,
        p_note: input.note,
      });
      return { data: data ?? null, error };
    },
  };
}
