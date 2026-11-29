/**
 * M10.4 — adapter from the Supabase server client to `EnquiryStore`.
 *
 * Server-only: imported exclusively by the enquiry route handlers.
 *
 * Every read is a plain table select that RLS filters by the caller's own JWT,
 * and every write calls a function that re-derives the caller's role from
 * auth.uid(). A service-role client would bypass all of that and is deliberately
 * absent, which is also why a public submission is not a table insert: it is one
 * narrow function that writes the enquiry and nothing else.
 *
 * Enquiries use exact-count pages. Related history is read to exhaustion for only
 * the enquiries on the requested page, so a fixed provider page cannot become an
 * unlabelled complete-history claim.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import type { EnquiryStore } from "./service";
import {
  PIPELINE_STATUSES,
  type EnquiryListOptions,
  type EnquirySubmission,
  type PipelineStatus,
} from "./validation";

/**
 * `customer` and `item` follow the two many-to-one foreign keys on enquiries,
 * so PostgREST nests the records the inbox needs in one round trip.
 */
export const ENQUIRY_COLUMNS = [
  "id",
  "business_id",
  "subject",
  "status",
  "source",
  "created_at",
  "updated_at",
  "first_response_at",
  "closed_at",
  "customer:business_customers ( id, display_name, contact_email, contact_phone )",
  "item:business_products ( id, name, item_type, description, price_minor_units, currency, is_available, archived_at )",
].join(", ");

export const ENQUIRY_MESSAGE_COLUMNS = [
  "id",
  "enquiry_id",
  "author_kind",
  "body",
  "recorded_internally",
  "created_at",
].join(", ");

export const ENQUIRY_LEAD_COLUMNS = [
  "id",
  "enquiry_id",
  "status",
  "value_minor_units",
  "currency",
  "converted_at",
  "updated_at",
].join(", ");

export const ENQUIRY_ACTIVITY_COLUMNS = [
  "id",
  "kind",
  "subject_type",
  "subject_id",
  "detail",
  "created_at",
].join(", ");

export const ENQUIRY_READ_BATCH_SIZE = 200;
export const ENQUIRY_MESSAGE_READ_BATCH_SIZE = 500;
export const ENQUIRY_ACTIVITY_READ_BATCH_SIZE = 500;

interface ProviderPage<T> {
  data: T[] | null;
  error: unknown;
  count?: number | null;
}

async function readAllPages<T>(
  batchSize: number,
  readPage: (offset: number, limit: number) => Promise<ProviderPage<T>>,
): Promise<{ data: T[] | null; error: unknown }> {
  const rows: T[] = [];
  let offset = 0;
  for (;;) {
    const result = await readPage(offset, batchSize);
    if (result.error) return { data: null, error: result.error };
    const page = result.data ?? [];
    rows.push(...page);
    offset += page.length;
    if (page.length < batchSize) break;
    if (typeof result.count === "number" && offset >= result.count) break;
  }
  return { data: rows, error: null };
}

/** The only parameters the public submission function accepts. */
export const SUBMIT_ENQUIRY_RPC_ARGS = [
  "p_business_handle",
  "p_subject",
  "p_message",
  "p_contact_name",
  "p_contact_email",
  "p_contact_phone",
  "p_product_id",
  "p_source",
] as const;

export function asEnquiryStore(client: SupabaseClient): EnquiryStore {
  return {
    async listEnquiries(businessId, options: EnquiryListOptions) {
      let query = client
        .from("enquiries")
        .select(ENQUIRY_COLUMNS, { count: "exact" })
        .eq("business_id", businessId);
      if (options.status) query = query.eq("status", options.status);
      const offset = (options.page - 1) * options.pageSize;
      const { data, error, count } = await query
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(offset, offset + options.pageSize - 1);
      return { data: data ?? null, error, count };
    },

    async listStatusCounts(businessId) {
      const results = await Promise.all(
        PIPELINE_STATUSES.map(async (status) => {
          const { count, error } = await client
            .from("enquiries")
            .select("id", { count: "exact", head: true })
            .eq("business_id", businessId)
            .eq("status", status);
          return { status, count, error };
        }),
      );
      const failed = results.find((result) => result.error)?.error;
      if (failed) return { data: null, error: failed };
      if (results.some((result) => !Number.isSafeInteger(result.count))) {
        return { data: null, error: null };
      }
      return {
        data: Object.fromEntries(
          results.map((result) => [result.status, result.count]),
        ),
        error: null,
      };
    },

    async listMessages(businessId, enquiryIds) {
      if (enquiryIds.length === 0) return { data: [], error: null };
      return readAllPages(ENQUIRY_MESSAGE_READ_BATCH_SIZE, async (offset, limit) =>
        client
          .from("enquiry_messages")
          .select(ENQUIRY_MESSAGE_COLUMNS, { count: "exact" })
          .eq("business_id", businessId)
          .in("enquiry_id", [...enquiryIds])
          .order("created_at", { ascending: true })
          .order("id", { ascending: true })
          .range(offset, offset + limit - 1),
      );
    },

    async listLeads(businessId, enquiryIds) {
      if (enquiryIds.length === 0) return { data: [], error: null };
      return readAllPages(ENQUIRY_READ_BATCH_SIZE, async (offset, limit) =>
        client
          .from("leads")
          .select(ENQUIRY_LEAD_COLUMNS, { count: "exact" })
          .eq("business_id", businessId)
          .in("enquiry_id", [...enquiryIds])
          .order("updated_at", { ascending: false })
          .order("id", { ascending: false })
          .range(offset, offset + limit - 1),
      );
    },

    async listActivity(businessId, enquiryIds) {
      if (enquiryIds.length === 0) return { data: [], error: null };
      return readAllPages(ENQUIRY_ACTIVITY_READ_BATCH_SIZE, async (offset, limit) =>
        client
          .from("enquiry_activity")
          .select(ENQUIRY_ACTIVITY_COLUMNS, { count: "exact" })
          .eq("business_id", businessId)
          .in("subject_id", [...enquiryIds])
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .range(offset, offset + limit - 1),
      );
    },

    async reply(enquiryId, body) {
      const { data, error } = await client.rpc("reply_to_enquiry", {
        p_enquiry_id: enquiryId,
        p_body: body,
      });
      return { data: data ?? null, error };
    },

    async setEnquiryStatus(enquiryId, status: PipelineStatus) {
      const { data, error } = await client.rpc("update_enquiry_status", {
        p_enquiry_id: enquiryId,
        p_status: status,
      });
      return { data: data ?? null, error };
    },

    async setLeadStatus(leadId, status: PipelineStatus) {
      const { data, error } = await client.rpc("update_lead_status", {
        p_lead_id: leadId,
        p_status: status,
      });
      return { data: data ?? null, error };
    },

    async submit(submission: EnquirySubmission) {
      const { data, error } = await client.rpc("submit_enquiry", {
        p_business_handle: submission.businessHandle,
        p_subject: submission.subject,
        p_message: submission.message,
        p_contact_name: submission.contactName,
        p_contact_email: submission.contactEmail,
        p_contact_phone: submission.contactPhone,
        p_product_id: submission.productId,
        p_source: submission.source,
      });
      return { data: data ?? null, error };
    },
  };
}
