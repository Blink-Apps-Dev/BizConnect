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
 * The read limits bound one page of work for the demo; they are not quotas.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import type { EnquiryStore } from "./service";
import type { EnquirySubmission, PipelineStatus } from "./validation";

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

export const ENQUIRY_PAGE_SIZE = 200;
export const ENQUIRY_MESSAGE_PAGE_SIZE = 500;
export const ENQUIRY_ACTIVITY_PAGE_SIZE = 80;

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
    async listEnquiries(businessId) {
      const { data, error } = await client
        .from("enquiries")
        .select(ENQUIRY_COLUMNS)
        .eq("business_id", businessId)
        .order("created_at", { ascending: false })
        .limit(ENQUIRY_PAGE_SIZE);
      return { data: data ?? null, error };
    },

    async listMessages(businessId) {
      const { data, error } = await client
        .from("enquiry_messages")
        .select(ENQUIRY_MESSAGE_COLUMNS)
        .eq("business_id", businessId)
        .order("created_at", { ascending: true })
        .limit(ENQUIRY_MESSAGE_PAGE_SIZE);
      return { data: data ?? null, error };
    },

    async listLeads(businessId) {
      const { data, error } = await client
        .from("leads")
        .select(ENQUIRY_LEAD_COLUMNS)
        .eq("business_id", businessId)
        .order("updated_at", { ascending: false })
        .limit(ENQUIRY_PAGE_SIZE);
      return { data: data ?? null, error };
    },

    async listActivity(businessId) {
      const { data, error } = await client
        .from("enquiry_activity")
        .select(ENQUIRY_ACTIVITY_COLUMNS)
        .eq("business_id", businessId)
        .order("created_at", { ascending: false })
        .limit(ENQUIRY_ACTIVITY_PAGE_SIZE);
      return { data: data ?? null, error };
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
