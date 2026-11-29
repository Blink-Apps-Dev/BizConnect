/**
 * M10.4 — enquiry and lead-pipeline service.
 *
 * Same shape as the committed catalogue service: a small structural
 * `EnquiryStore` instead of a `SupabaseClient`, so every outcome can be
 * exercised with a fake store and no network.
 *
 * Tenancy rules this layer depends on:
 *
 *   * the business id is a lookup key taken from the URL, never authorization;
 *     RLS filters the reads and the mutation functions re-derive the caller's
 *     role from auth.uid();
 *   * a foreign business id returns an empty list rather than an error, so the
 *     API cannot be used to probe which businesses exist;
 *   * a public submission travels through `submit_enquiry()` and identifies the
 *     business by its handle only.
 *
 * Database messages are matched because the migration raises stable tokens;
 * nothing from the provider reaches the browser verbatim.
 */

import { rowToMinorUnits } from "../catalog/validation";
import { isUuid } from "../businesses/validation";
import {
  isEnquiryId,
  isLeadId,
  isPipelineStatus,
  PIPELINE_STATUSES,
  validateEnquirySubmission,
  validateReplyInput,
  validateStatusInput,
  type EnquiryFieldError,
  type EnquiryListOptions,
  type EnquirySubmission,
  type PipelineStatus,
} from "./validation";

/* ------------------------------------------------------------------ */
/* Rows                                                               */
/* ------------------------------------------------------------------ */

export interface EnquiryCustomer {
  id: string;
  displayName: string;
  contactEmail: string;
  contactPhone: string;
}

/** The catalogue item an enquiry is about, when the customer named one. */
export interface EnquiryItem {
  id: string;
  name: string;
  itemType: string;
  description: string;
  priceMinorUnits: number;
  currency: string;
  isAvailable: boolean;
  archivedAt: string | null;
}

export interface EnquiryRecord {
  id: string;
  businessId: string;
  subject: string;
  status: PipelineStatus;
  source: string;
  createdAt: string | null;
  updatedAt: string | null;
  firstResponseAt: string | null;
  closedAt: string | null;
  customer: EnquiryCustomer | null;
  item: EnquiryItem | null;
}

export interface EnquiryMessage {
  id: string;
  enquiryId: string;
  authorKind: "customer" | "business";
  body: string;
  recordedInternally: boolean;
  createdAt: string | null;
}

export interface EnquiryLead {
  id: string;
  enquiryId: string;
  status: PipelineStatus;
  valueMinorUnits: number;
  currency: string;
  convertedAt: string | null;
  updatedAt: string | null;
}

export interface EnquiryActivityEntry {
  id: string;
  kind: string;
  subjectType: string;
  subjectId: string;
  detail: string;
  createdAt: string | null;
}

/** One enquiry with its history, ready to render. */
export interface EnquiryThread {
  enquiry: EnquiryRecord;
  messages: EnquiryMessage[];
  lead: EnquiryLead | null;
  activity: EnquiryActivityEntry[];
}

/* ------------------------------------------------------------------ */
/* Store                                                              */
/* ------------------------------------------------------------------ */

export interface EnquiryReadResult {
  data: unknown;
  error: unknown;
  count?: number | null;
}

export interface EnquiryStore {
  listEnquiries(
    businessId: string,
    options: EnquiryListOptions,
  ): Promise<EnquiryReadResult>;
  listStatusCounts(businessId: string): Promise<EnquiryReadResult>;
  listMessages(businessId: string, enquiryIds: readonly string[]): Promise<EnquiryReadResult>;
  listLeads(businessId: string, enquiryIds: readonly string[]): Promise<EnquiryReadResult>;
  listActivity(businessId: string, enquiryIds: readonly string[]): Promise<EnquiryReadResult>;
  reply(
    enquiryId: string,
    body: string,
  ): Promise<{ data: unknown; error: unknown }>;
  setEnquiryStatus(
    enquiryId: string,
    status: PipelineStatus,
  ): Promise<{ data: unknown; error: unknown }>;
  setLeadStatus(
    leadId: string,
    status: PipelineStatus,
  ): Promise<{ data: unknown; error: unknown }>;
  submit(
    submission: EnquirySubmission,
  ): Promise<{ data: unknown; error: unknown }>;
}

/* ------------------------------------------------------------------ */
/* Outcome types                                                      */
/* ------------------------------------------------------------------ */

export type ReadFailure = "unauthenticated" | "unavailable";

export type PipelineOutcome =
  | {
      kind: "ready";
      threads: EnquiryThread[];
      counts: Record<PipelineStatus, number>;
      total: number;
      page: number;
      pageSize: number;
      hasMore: boolean;
    }
  | { kind: ReadFailure };

export type EnquiryMutationFailure =
  | "invalid_input"
  | "unsupported_field"
  | "not_permitted"
  | "not_found"
  | "duplicate"
  | "not_open"
  | "transition_blocked"
  | "unauthenticated"
  | "unavailable";

/** The refusals a mutation can report without a field-level message. */
export type PipelineFailureKind = Exclude<
  EnquiryMutationFailure,
  "invalid_input" | "unsupported_field"
>;

export interface FieldFailure {
  code: "invalid_input" | "unsupported_field";
  message: string;
  errors: EnquiryFieldError[];
}

export type ReplyOutcome =
  | { kind: "recorded"; message: EnquiryMessage; enquiryId: string }
  | ({ kind: "invalid" } & FieldFailure)
  | { kind: PipelineFailureKind };

export type EnquiryStatusOutcome =
  | { kind: "updated"; enquiry: EnquiryRecord }
  | ({ kind: "invalid" } & FieldFailure)
  | { kind: PipelineFailureKind };

export type LeadStatusOutcome =
  | { kind: "updated"; lead: EnquiryLead }
  | ({ kind: "invalid" } & FieldFailure)
  | { kind: PipelineFailureKind };

export type SubmitOutcome =
  | { kind: "sent"; enquiryId: string; status: PipelineStatus }
  | ({ kind: "invalid" } & FieldFailure)
  | {
      kind:
        | "business_not_found"
        | "business_closed"
        | "product_not_found"
        | "duplicate"
        | "rate_limited"
        | "unauthenticated"
        | "unavailable";
    };

/* ------------------------------------------------------------------ */
/* Parsing                                                            */
/* ------------------------------------------------------------------ */

function asRecord(input: unknown): Record<string, unknown> | null {
  if (input === null || typeof input !== "object" || Array.isArray(input)) return null;
  return input as Record<string, unknown>;
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function toIsoOrNull(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value : null;
}

function toStatus(value: unknown): PipelineStatus {
  return isPipelineStatus(value) ? value : "new";
}

export function parseEnquiryCustomer(row: unknown): EnquiryCustomer | null {
  const record = asRecord(row);
  if (!record) return null;
  const id = asString(record.id);
  if (id.length === 0) return null;
  return {
    id,
    displayName: asString(record.display_name),
    contactEmail: asString(record.contact_email),
    contactPhone: asString(record.contact_phone),
  };
}

export function parseEnquiryItem(row: unknown): EnquiryItem | null {
  const record = asRecord(row);
  if (!record) return null;
  const id = asString(record.id);
  if (id.length === 0) return null;
  const priceMinorUnits = rowToMinorUnits(record.price_minor_units) ?? 0;
  return {
    id,
    name: asString(record.name, "Catalogue item"),
    itemType: asString(record.item_type, "product"),
    description: asString(record.description),
    priceMinorUnits,
    currency: asString(record.currency, "INR"),
    isAvailable: record.is_available !== false,
    archivedAt: toIsoOrNull(record.archived_at),
  };
}

export function parseEnquiry(row: unknown): EnquiryRecord | null {
  const record = asRecord(row);
  if (!record) return null;
  const id = asString(record.id);
  if (id.length === 0) return null;
  return {
    id,
    businessId: asString(record.business_id),
    subject: asString(record.subject, "Untitled enquiry"),
    status: toStatus(record.status),
    source: asString(record.source, "public_form"),
    createdAt: toIsoOrNull(record.created_at),
    updatedAt: toIsoOrNull(record.updated_at),
    firstResponseAt: toIsoOrNull(record.first_response_at),
    closedAt: toIsoOrNull(record.closed_at),
    customer: parseEnquiryCustomer(record.customer),
    item: parseEnquiryItem(record.item),
  };
}

export function parseEnquiries(data: unknown): EnquiryRecord[] {
  if (!Array.isArray(data)) return [];
  const rows: EnquiryRecord[] = [];
  for (const row of data) {
    const parsed = parseEnquiry(row);
    if (parsed) rows.push(parsed);
  }
  return rows;
}

export function parseEnquiryMessages(data: unknown): EnquiryMessage[] {
  if (!Array.isArray(data)) return [];
  const rows: EnquiryMessage[] = [];
  for (const row of data) {
    const record = asRecord(row);
    if (!record) continue;
    const id = asString(record.id);
    const enquiryId = asString(record.enquiry_id);
    if (id.length === 0 || enquiryId.length === 0) continue;
    rows.push({
      id,
      enquiryId,
      authorKind: record.author_kind === "customer" ? "customer" : "business",
      body: asString(record.body),
      recordedInternally: record.recorded_internally !== false,
      createdAt: toIsoOrNull(record.created_at),
    });
  }
  return rows;
}

export function parseEnquiryLead(row: unknown): EnquiryLead | null {
  const record = asRecord(row);
  if (!record) return null;
  const id = asString(record.id);
  const enquiryId = asString(record.enquiry_id);
  if (id.length === 0 || enquiryId.length === 0) return null;
  return {
    id,
    enquiryId,
    status: toStatus(record.status),
    valueMinorUnits: rowToMinorUnits(record.value_minor_units) ?? 0,
    currency: asString(record.currency, "INR"),
    convertedAt: toIsoOrNull(record.converted_at),
    updatedAt: toIsoOrNull(record.updated_at),
  };
}

export function parseEnquiryLeads(data: unknown): EnquiryLead[] {
  if (!Array.isArray(data)) return [];
  const rows: EnquiryLead[] = [];
  for (const row of data) {
    const parsed = parseEnquiryLead(row);
    if (parsed) rows.push(parsed);
  }
  return rows;
}

export function parseEnquiryActivity(data: unknown): EnquiryActivityEntry[] {
  if (!Array.isArray(data)) return [];
  const rows: EnquiryActivityEntry[] = [];
  for (const row of data) {
    const record = asRecord(row);
    if (!record) continue;
    const id = asString(record.id);
    if (id.length === 0) continue;
    rows.push({
      id,
      kind: asString(record.kind, "enquiry_received"),
      subjectType: asString(record.subject_type, "enquiry"),
      subjectId: asString(record.subject_id),
      detail: asString(record.detail),
      createdAt: toIsoOrNull(record.created_at),
    });
  }
  return rows;
}

/** The mutation functions return one row; PostgREST sends an array. */
function firstRecord(data: unknown): Record<string, unknown> | null {
  if (Array.isArray(data)) return asRecord(data[0]);
  return asRecord(data);
}

/* ------------------------------------------------------------------ */
/* Error classification                                               */
/* ------------------------------------------------------------------ */

export type EnquiryFailure =
  | "not_permitted"
  | "not_found"
  | "duplicate"
  | "not_open"
  | "transition_blocked"
  | "business_not_found"
  | "business_closed"
  | "product_not_found"
  | "rate_limited"
  | "invalid"
  | "unauthenticated"
  | "other";

/**
 * Maps a provider error onto the tokens the migration raises. Order matters: a
 * role refusal also arrives as 42501, so the message is matched first and only
 * an unexplained 42501 is read as a missing session.
 */
export function classifyEnquiryError(error: unknown): EnquiryFailure {
  const record = asRecord(error);
  if (!record) return "other";

  const code = asString(record.code);
  const message = asString(record.message).toLowerCase();

  if (message.includes("not_permitted")) return "not_permitted";
  if (message.includes("row-level security")) return "not_permitted";
  if (message.includes("enquiry_business_not_found")) return "business_not_found";
  if (message.includes("enquiry_business_closed")) return "business_closed";
  if (message.includes("enquiry_product_not_found")) return "product_not_found";
  if (message.includes("enquiry_rate_limited")) return "rate_limited";
  if (message.includes("duplicate_enquiry") || message.includes("duplicate_reply")) {
    return "duplicate";
  }
  if (message.includes("enquiry_not_open")) return "not_open";
  if (message.includes("invalid_status_transition")) return "transition_blocked";
  if (message.includes("enquiry_not_found") || message.includes("lead_not_found")) {
    return "not_found";
  }
  if (message.includes("invalid_enquiry_") || message.includes("invalid_reply_body")) {
    return "invalid";
  }
  if (code === "22023") return "invalid";
  if (code === "23505") return "duplicate";
  if (code === "42501") return "unauthenticated";
  return "other";
}

function readFailure(error: unknown): ReadFailure {
  const failure = classifyEnquiryError(error);
  if (failure === "unauthenticated") return "unauthenticated";
  return "unavailable";
}

function fieldFailure(
  validation: { ok: false; code: "invalid_input" | "unsupported_field"; message: string; errors: EnquiryFieldError[] },
) {
  return { kind: "invalid", code: validation.code, message: validation.message, errors: validation.errors } as const;
}

/** Turns a provider error into the outcome kind a mutation reports. */
function classifyMutation(error: unknown): PipelineFailureKind | "invalid" {
  switch (classifyEnquiryError(error)) {
    case "not_permitted":
      return "not_permitted";
    case "not_found":
    case "product_not_found":
      return "not_found";
    case "duplicate":
      return "duplicate";
    case "not_open":
      return "not_open";
    case "transition_blocked":
      return "transition_blocked";
    case "invalid":
      return "invalid";
    case "unauthenticated":
      return "unauthenticated";
    default:
      return "unavailable";
  }
}

/* ------------------------------------------------------------------ */
/* Pipeline assembly                                                  */
/* ------------------------------------------------------------------ */

export function emptyStatusCounts(): Record<PipelineStatus, number> {
  return { new: 0, in_progress: 0, converted: 0, closed: 0 };
}

export function countStatuses(threads: EnquiryThread[]): Record<PipelineStatus, number> {
  const counts = emptyStatusCounts();
  for (const thread of threads) counts[thread.enquiry.status] += 1;
  return counts;
}

export function parseStatusCounts(data: unknown): Record<PipelineStatus, number> | null {
  const record = asRecord(data);
  if (!record) return null;
  const counts = emptyStatusCounts();
  for (const status of PIPELINE_STATUSES) {
    const value = record[status];
    if (!Number.isSafeInteger(value) || (value as number) < 0) return null;
    counts[status] = value as number;
  }
  return counts;
}

function byCreatedAtDesc(a: { createdAt: string | null }, b: { createdAt: string | null }): number {
  const left = Date.parse(a.createdAt ?? "") || 0;
  const right = Date.parse(b.createdAt ?? "") || 0;
  return right - left;
}

/**
 * Joins the four business-scoped reads into threads. Newest first, messages in
 * reading order, and each thread keeps only its own history rows.
 */
export function assembleThreads(
  enquiries: EnquiryRecord[],
  messages: EnquiryMessage[],
  leads: EnquiryLead[],
  activity: EnquiryActivityEntry[],
): EnquiryThread[] {
  const byEnquiry = new Map<string, EnquiryMessage[]>();
  for (const message of messages) {
    const bucket = byEnquiry.get(message.enquiryId);
    if (bucket) bucket.push(message);
    else byEnquiry.set(message.enquiryId, [message]);
  }

  const leadByEnquiry = new Map<string, EnquiryLead>();
  for (const lead of leads) {
    if (!leadByEnquiry.has(lead.enquiryId)) leadByEnquiry.set(lead.enquiryId, lead);
  }

  const threads: EnquiryThread[] = [];
  for (const enquiry of enquiries) {
    const threadMessages = (byEnquiry.get(enquiry.id) ?? []).slice().sort((a, b) => {
      const left = Date.parse(a.createdAt ?? "") || 0;
      const right = Date.parse(b.createdAt ?? "") || 0;
      return left - right;
    });
    // Activity is matched inside this thread only: an entry about another
    // enquiry's message must not appear here because some earlier thread
    // happened to mention it.
    const threadMessageIds = new Set(threadMessages.map((message) => message.id));
    const lead = leadByEnquiry.get(enquiry.id) ?? null;

    threads.push({
      enquiry,
      messages: threadMessages,
      lead,
      activity: activity.filter(
        (entry) =>
          entry.subjectId === enquiry.id ||
          threadMessageIds.has(entry.subjectId) ||
          (lead !== null && entry.subjectId === lead.id),
      ),
    });
  }

  return threads.sort((a, b) => byCreatedAtDesc(a.enquiry, b.enquiry));
}

/**
 * The transitions the database allows, mirrored so the UI can offer exactly the
 * controls that would work. The server stays the authority: an impossible
 * change is refused there even if a stale screen offers it.
 */
export function allowedTransitions(status: PipelineStatus): PipelineStatus[] {
  switch (status) {
    case "new":
      return ["in_progress", "converted", "closed"];
    case "in_progress":
      return ["converted", "closed"];
    case "closed":
      return ["in_progress"];
    case "converted":
    default:
      return [];
  }
}

export function isOpenForReply(status: PipelineStatus): boolean {
  return status === "new" || status === "in_progress";
}

export function pipelineStatuses(): PipelineStatus[] {
  return [...PIPELINE_STATUSES];
}

/* ------------------------------------------------------------------ */
/* Operations                                                         */
/* ------------------------------------------------------------------ */

export async function loadPipeline(
  store: EnquiryStore,
  businessId: string,
  options: EnquiryListOptions = { page: 1, pageSize: 50, status: null },
): Promise<PipelineOutcome> {
  // A malformed id is not a probe: nothing is requested and nothing is leaked.
  if (!isUuid(businessId)) return { kind: "unavailable" };

  try {
    const [enquiries, statusCounts] = await Promise.all([
      store.listEnquiries(businessId, options),
      store.listStatusCounts(businessId),
    ]);

    for (const result of [enquiries, statusCounts]) {
      if (result.error) return { kind: readFailure(result.error) };
    }
    if (!Number.isSafeInteger(enquiries.count) || (enquiries.count as number) < 0) {
      return { kind: "unavailable" };
    }
    const counts = parseStatusCounts(statusCounts.data);
    if (!counts) return { kind: "unavailable" };

    const records = parseEnquiries(enquiries.data);
    if (!Array.isArray(enquiries.data) || (enquiries.count as number) < enquiries.data.length) {
      return { kind: "unavailable" };
    }
    let messages: EnquiryMessage[] = [];
    let leads: EnquiryLead[] = [];
    let activity: EnquiryActivityEntry[] = [];

    if (records.length > 0) {
      const enquiryIds = records.map((enquiry) => enquiry.id);
      const [messageRows, leadRows] = await Promise.all([
        store.listMessages(businessId, enquiryIds),
        store.listLeads(businessId, enquiryIds),
      ]);
      for (const result of [messageRows, leadRows]) {
        if (result.error) return { kind: readFailure(result.error) };
        if (!Array.isArray(result.data)) return { kind: "unavailable" };
      }
      messages = parseEnquiryMessages(messageRows.data);
      leads = parseEnquiryLeads(leadRows.data);
      const activitySubjectIds = [
        ...enquiryIds,
        ...messages.map((message) => message.id),
        ...leads.map((lead) => lead.id),
      ];
      const activityRows = await store.listActivity(businessId, activitySubjectIds);
      if (activityRows.error) return { kind: readFailure(activityRows.error) };
      if (!Array.isArray(activityRows.data)) return { kind: "unavailable" };
      activity = parseEnquiryActivity(activityRows.data);
    }

    const threads = assembleThreads(records, messages, leads, activity);
    const total = enquiries.count as number;
    return {
      kind: "ready",
      threads,
      counts,
      total,
      page: options.page,
      pageSize: options.pageSize,
      hasMore: options.page * options.pageSize < total,
    };
  } catch {
    return { kind: "unavailable" };
  }
}

export async function replyToEnquiry(
  store: EnquiryStore,
  enquiryId: string,
  input: unknown,
): Promise<ReplyOutcome> {
  if (!isEnquiryId(enquiryId)) return { kind: "not_found" };

  const validation = validateReplyInput(input);
  if (!validation.ok) return fieldFailure(validation);

  let result: { data: unknown; error: unknown };
  try {
    result = await store.reply(enquiryId, validation.value.body);
  } catch {
    return { kind: "unavailable" };
  }

  if (result.error) {
    const failure = classifyMutation(result.error);
    if (failure === "invalid") {
      return {
        kind: "invalid",
        code: "invalid_input",
        message: "Check the reply text and try again.",
        errors: [],
      };
    }
    return { kind: failure };
  }

  const row = firstRecord(result.data);
  if (!row) return { kind: "unavailable" };
  const [message] = parseEnquiryMessages([row]);
  if (!message) return { kind: "unavailable" };
  return { kind: "recorded", message, enquiryId };
}

export async function changeEnquiryStatus(
  store: EnquiryStore,
  enquiryId: string,
  input: unknown,
): Promise<EnquiryStatusOutcome> {
  if (!isEnquiryId(enquiryId)) return { kind: "not_found" };

  const validation = validateStatusInput(input);
  if (!validation.ok) {
    return { kind: "invalid", code: validation.code, message: validation.message, errors: validation.errors };
  }

  let result: { data: unknown; error: unknown };
  try {
    result = await store.setEnquiryStatus(enquiryId, validation.value.status);
  } catch {
    return { kind: "unavailable" };
  }

  if (result.error) {
    const failure = classifyMutation(result.error);
    if (failure === "invalid") {
      return {
        kind: "invalid",
        code: "invalid_input",
        message: "That status change was refused. Reload the enquiry and try again.",
        errors: [],
      };
    }
    return { kind: failure };
  }

  const enquiry = parseEnquiry(firstRecord(result.data));
  if (!enquiry) return { kind: "unavailable" };

  // Converting also writes the lead in the same database call; the caller
  // reloads the pipeline rather than this response carrying a second read.
  return { kind: "updated", enquiry };
}

export async function changeLeadStatus(
  store: EnquiryStore,
  leadId: string,
  input: unknown,
): Promise<LeadStatusOutcome> {
  if (!isLeadId(leadId)) return { kind: "not_found" };

  const validation = validateStatusInput(input);
  if (!validation.ok) {
    return { kind: "invalid", code: validation.code, message: validation.message, errors: validation.errors };
  }

  let result: { data: unknown; error: unknown };
  try {
    result = await store.setLeadStatus(leadId, validation.value.status);
  } catch {
    return { kind: "unavailable" };
  }

  if (result.error) {
    const failure = classifyMutation(result.error);
    if (failure === "invalid") {
      return {
        kind: "invalid",
        code: "invalid_input",
        message: "That lead status change was refused. Reload the enquiry and try again.",
        errors: [],
      };
    }
    return { kind: failure };
  }

  const lead = parseEnquiryLead(firstRecord(result.data));
  if (!lead) return { kind: "unavailable" };
  return { kind: "updated", lead };
}

export async function submitEnquiry(
  store: EnquiryStore,
  input: unknown,
): Promise<SubmitOutcome> {
  const validation = validateEnquirySubmission(input);
  if (!validation.ok) {
    return { kind: "invalid", code: validation.code, message: validation.message, errors: validation.errors };
  }

  let result: { data: unknown; error: unknown };
  try {
    result = await store.submit(validation.value);
  } catch {
    return { kind: "unavailable" };
  }

  if (result.error) {
    switch (classifyEnquiryError(result.error)) {
      case "business_not_found":
        return { kind: "business_not_found" };
      case "business_closed":
        return { kind: "business_closed" };
      case "product_not_found":
        return { kind: "product_not_found" };
      case "rate_limited":
        return { kind: "rate_limited" };
      case "duplicate":
        return { kind: "duplicate" };
      case "not_permitted":
      case "unauthenticated":
        return { kind: "unauthenticated" };
      case "invalid":
        return {
          kind: "invalid",
          code: "invalid_input",
          message: "Check the enquiry details and try again.",
          errors: [],
        };
      default:
        return { kind: "unavailable" };
    }
  }

  const row = firstRecord(result.data);
  const enquiryId = asString(row?.enquiry_id ?? row?.id);
  const statusValue = asString(row?.status, "new");
  if (enquiryId.length === 0 || !isPipelineStatus(statusValue)) return { kind: "unavailable" };

  return { kind: "sent", enquiryId, status: statusValue };
}
