/**
 * M10.4 — the Business Inbox and lead pipeline.
 *
 * Covers enquiry validation, the migration's shape and privileges, row parsing
 * and thread assembly, the four service operations, every route handler's status
 * and error mapping, the rule-based draft assistant, and structural checks on the
 * screens that use them.
 *
 * All of it runs through pure handlers with a fake store and a fake session: no
 * Next.js runtime, no browser, no Supabase project and nothing is ever sent.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";

import {
  BUSINESS_HANDLE_MAX_LENGTH,
  ENQUIRY_LIMIT_PER_WINDOW,
  ENQUIRY_RATE_WINDOW_MINUTES,
  ENQUIRY_SOURCES,
  ENQUIRY_BODY_LIMIT_BYTES,
  MESSAGE_MAX_LENGTH,
  MESSAGE_MIN_LENGTH,
  PIPELINE_STATUS_LABELS,
  PIPELINE_STATUSES,
  REPLY_MAX_LENGTH,
  STATUS_BODY_LIMIT_BYTES,
  SUBJECT_MAX_LENGTH,
  isBusinessHandle,
  isEnquiryId,
  isPipelineStatus,
  normalisePipelineStatus,
  parseEnquiryListQuery,
  validateContactEmail,
  validateContactName,
  validateContactPhone,
  validateEnquiryMessage,
  validateEnquirySubject,
  validateEnquirySubmission,
  validateReplyBody,
  validateReplyInput,
  validateStatusInput,
  type EnquiryListOptions,
} from "../src/lib/enquiries/validation";
import {
  allowedTransitions,
  assembleThreads,
  changeEnquiryStatus,
  changeLeadStatus,
  classifyEnquiryError,
  countStatuses,
  emptyStatusCounts,
  isOpenForReply,
  loadPipeline,
  parseEnquiry,
  parseEnquiryActivity,
  parseEnquiryCustomer,
  parseEnquiryItem,
  parseEnquiryLead,
  parseEnquiryLeads,
  parseEnquiryMessages,
  parseEnquiries,
  pipelineStatuses,
  replyToEnquiry,
  submitEnquiry,
  type EnquiryStore,
  type EnquiryThread,
} from "../src/lib/enquiries/service";
import {
  ENQUIRY_ACTIVITY_COLUMNS,
  ENQUIRY_COLUMNS,
  ENQUIRY_LEAD_COLUMNS,
  ENQUIRY_MESSAGE_COLUMNS,
  SUBMIT_ENQUIRY_RPC_ARGS,
  asEnquiryStore,
} from "../src/lib/enquiries/client-adapter";
import {
  BUSINESS_HANDLE_NOT_FOUND_MESSAGE,
  ENQUIRY_NOT_FOUND_MESSAGE,
  ENQUIRY_NOT_PERMITTED_MESSAGE,
  ENQUIRY_RATE_LIMITED_MESSAGE,
  PIPELINE_NOT_CONFIGURED_MESSAGE,
  REPLY_DUPLICATE_MESSAGE,
  TRANSITION_BLOCKED_MESSAGE,
  handleEnquiries,
  handleEnquiryReply,
  handleEnquiryStatus,
  handleLeadStatus,
  handlePublicEnquiry,
  type EnquiryEndpointDeps,
} from "../src/lib/enquiries/endpoints";
import {
  DRAFT_ENGINE_LABEL,
  buildEnquiryDraft,
  draftExplanation,
  draftIsUseful,
} from "../src/lib/enquiries/drafting";
import { formatMinorUnits } from "../src/lib/catalog/validation";
import type { AuthClient, AuthErrorLike, AuthUser } from "../src/lib/auth/service";
import { decideRouteAccess } from "../src/lib/auth/guard";
import { updateSession } from "../src/lib/supabase/middleware";
import type { EnquiryItem } from "../src/lib/enquiries/service";

const REPO_ROOT = path.resolve(__dirname, "..", "..");
const ORIGIN = "https://bizconnect.test";
const SUPABASE_ENV = {
  AUTH_MODE: "supabase",
  NEXT_PUBLIC_SUPABASE_URL: "https://example-project.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_placeholder_for_tests",
};

const BIZ_A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const BIZ_B = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const ENQ_1 = "11111111-1111-1111-1111-111111111111";
const ENQ_2 = "22222222-2222-2222-2222-222222222222";
const CUSTOMER_1 = "33333333-3333-3333-3333-333333333333";
const PRODUCT_1 = "44444444-4444-4444-4444-444444444444";
const MESSAGE_1 = "55555555-5555-5555-5555-555555555555";
const MESSAGE_2 = "66666666-6666-6666-6666-666666666666";
const MESSAGE_3 = "77777777-7777-7777-7777-777777777777";
const LEAD_1 = "88888888-8888-8888-8888-888888888888";
const LEAD_2 = "99999999-9999-9999-9999-999999999999";

/* ------------------------------------------------------------------ */
/* Rows                                                               */
/* ------------------------------------------------------------------ */

function enquiryRow(overrides: Record<string, unknown> = {}) {
  return {
    id: ENQ_1,
    business_id: BIZ_A,
    subject: "Price for the cotton tote",
    status: "new",
    source: "business_page",
    created_at: "2026-11-20T09:00:00.000Z",
    updated_at: "2026-11-20T09:00:00.000Z",
    first_response_at: null,
    closed_at: null,
    customer: {
      id: CUSTOMER_1,
      display_name: "Priya Sharma",
      contact_email: "priya@example.com",
      contact_phone: "+91 98765 43210",
    },
    item: {
      id: PRODUCT_1,
      name: "Cotton tote bag",
      item_type: "product",
      description: "Heavy cotton, screen printed.",
      price_minor_units: 125050,
      currency: "INR",
      is_available: true,
      archived_at: null,
    },
    ...overrides,
  };
}

function messageRow(overrides: Record<string, unknown> = {}) {
  return {
    id: MESSAGE_1,
    enquiry_id: ENQ_1,
    author_kind: "customer",
    body: "Hello, what would 50 pieces cost?",
    recorded_internally: true,
    created_at: "2026-11-20T09:00:00.000Z",
    ...overrides,
  };
}

function leadRow(overrides: Record<string, unknown> = {}) {
  return {
    id: LEAD_1,
    enquiry_id: ENQ_1,
    status: "new",
    value_minor_units: 125050,
    currency: "INR",
    converted_at: null,
    updated_at: "2026-11-20T09:30:00.000Z",
    ...overrides,
  };
}

function activityRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "aaaaaaaa-0000-0000-0000-000000000001",
    kind: "enquiry_received",
    subject_type: "enquiry",
    subject_id: ENQ_1,
    detail: "Price for the cotton tote",
    created_at: "2026-11-20T09:00:00.000Z",
    ...overrides,
  };
}

/* ------------------------------------------------------------------ */
/* Fakes                                                              */
/* ------------------------------------------------------------------ */

class FakeAuthClient implements AuthClient {
  getUserResponse: { data: { user: AuthUser | null }; error: AuthErrorLike | null } = {
    data: { user: { id: "user-1", email: "owner@example.com" } },
    error: null,
  };

  async signUp() {
    return { data: { user: null, session: null }, error: null };
  }
  async signInWithPassword() {
    return { data: { user: null, session: null }, error: null };
  }
  async signOut() {
    return { error: null };
  }
  async getUser() {
    return this.getUserResponse;
  }
  async getProfile() {
    return { data: null, error: null };
  }
  async ensureProfile() {
    return { error: null };
  }
}

class FakeEnquiryStore implements EnquiryStore {
  enquiriesResponse: { data: unknown; error: unknown } = { data: [], error: null };
  enquiryCount: number | null | undefined = undefined;
  statusCountsResponse: { data: unknown; error: unknown } | null = null;
  messagesResponse: { data: unknown; error: unknown } = { data: [], error: null };
  leadsResponse: { data: unknown; error: unknown } = { data: [], error: null };
  activityResponse: { data: unknown; error: unknown } = { data: [], error: null };
  replyResponse: { data: unknown; error: unknown } = { data: [messageRow()], error: null };
  statusResponse: { data: unknown; error: unknown } = {
    data: [enquiryRow({ status: "in_progress" })],
    error: null,
  };
  leadStatusResponse: { data: unknown; error: unknown } = {
    data: [leadRow({ status: "converted", converted_at: "2026-11-20T10:00:00.000Z" })],
    error: null,
  };
  submitResponse: { data: unknown; error: unknown } = {
    data: [{ enquiry_id: ENQ_1, status: "new" }],
    error: null,
  };

  listCalls: string[] = [];
  listOptions: EnquiryListOptions | null = null;
  historyEnquiryIds: string[][] = [];
  replyCalls: { enquiryId: string; body: string }[] = [];
  enquiryStatusCalls: { enquiryId: string; status: string }[] = [];
  leadStatusCalls: { leadId: string; status: string }[] = [];
  submitCalls: unknown[] = [];
  throwOn: string | null = null;

  private maybeThrow(name: string) {
    if (this.throwOn === name) throw new Error("network down");
  }

  async listEnquiries(businessId: string, options: EnquiryListOptions) {
    this.maybeThrow("listEnquiries");
    this.listOptions = options;
    this.listCalls.push(`enquiries:${businessId}`);
    return {
      ...this.enquiriesResponse,
      count: this.enquiryCount === undefined
        ? (Array.isArray(this.enquiriesResponse.data) ? this.enquiriesResponse.data.length : null)
        : this.enquiryCount,
    };
  }
  async listStatusCounts(businessId: string) {
    this.listCalls.push(`counts:${businessId}`);
    if (this.statusCountsResponse) return this.statusCountsResponse;
    const counts = { new: 0, in_progress: 0, converted: 0, closed: 0 };
    for (const enquiry of parseEnquiries(this.enquiriesResponse.data)) {
      counts[enquiry.status] += 1;
    }
    return { data: counts, error: null };
  }
  async listMessages(businessId: string, enquiryIds: readonly string[]) {
    this.historyEnquiryIds.push([...enquiryIds]);
    this.listCalls.push(`messages:${businessId}`);
    return this.messagesResponse;
  }
  async listLeads(businessId: string, enquiryIds: readonly string[]) {
    this.historyEnquiryIds.push([...enquiryIds]);
    this.listCalls.push(`leads:${businessId}`);
    return this.leadsResponse;
  }
  async listActivity(businessId: string, enquiryIds: readonly string[]) {
    this.historyEnquiryIds.push([...enquiryIds]);
    this.listCalls.push(`activity:${businessId}`);
    return this.activityResponse;
  }
  async reply(enquiryId: string, body: string) {
    this.maybeThrow("reply");
    this.replyCalls.push({ enquiryId, body });
    return this.replyResponse;
  }
  async setEnquiryStatus(enquiryId: string, status: any) {
    this.enquiryStatusCalls.push({ enquiryId, status });
    return this.statusResponse;
  }
  async setLeadStatus(leadId: string, status: any) {
    this.leadStatusCalls.push({ leadId, status });
    return this.leadStatusResponse;
  }
  async submit(submission: any) {
    this.maybeThrow("submit");
    this.submitCalls.push(submission);
    return this.submitResponse;
  }
}

function deps(
  auth: AuthClient,
  enquiries: EnquiryStore,
  env: Record<string, string | undefined> = SUPABASE_ENV,
): EnquiryEndpointDeps {
  return { env, createClient: async () => ({ auth, enquiries }) };
}

interface RequestOptions {
  body?: unknown;
  raw?: string;
  omitOrigin?: boolean;
  omitContentType?: boolean;
}

function apiRequest(urlPath: string, method: string, options: RequestOptions = {}): Request {
  const headers = new Headers();
  headers.set("host", "bizconnect.test");
  if (!options.omitOrigin) headers.set("origin", ORIGIN);
  if (!options.omitContentType) headers.set("content-type", "application/json");

  const upper = method.toUpperCase();
  const body =
    upper === "GET" || upper === "HEAD"
      ? undefined
      : options.raw ?? JSON.stringify(options.body ?? {});

  return new Request(`${ORIGIN}${urlPath}`, { method: upper, headers, body });
}

function readSource(relative: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relative), "utf8");
}

/** The per-field validators return a discriminated result; tests read one side. */
function fieldValue(result: unknown): string {
  const narrow = result as { ok: boolean; value?: string; error?: string };
  assert.equal(narrow.ok, true, narrow.error ?? "field unexpectedly rejected");
  return narrow.value ?? "";
}

function fieldError(result: unknown): string {
  const narrow = result as { ok: boolean; value?: string; error?: string };
  assert.equal(narrow.ok, false, "field unexpectedly accepted");
  return narrow.error ?? "";
}

function exists(relative: string): boolean {
  return fs.existsSync(path.join(REPO_ROOT, relative));
}

const VALID_SUBMISSION = {
  businessHandle: "bloom-boutique",
  subject: "Price for the cotton tote",
  message: "Hello, what would 50 pieces cost?",
  contactName: "Priya Sharma",
  contactEmail: "priya@example.com",
  contactPhone: "+91 98765 43210",
};

function threadFor(
  enquiryOverrides: Record<string, unknown>,
  messages: Record<string, unknown>[] = [],
  lead: Record<string, unknown> | null = null,
  activity: Record<string, unknown>[] = [],
): EnquiryThread {
  const enquiry = parseEnquiry(enquiryRow(enquiryOverrides));
  assert.ok(enquiry);
  return {
    enquiry,
    messages: parseEnquiryMessages(messages),
    lead: lead === null ? null : parseEnquiryLead(lead),
    activity: parseEnquiryActivity(activity),
  };
}

/* ------------------------------------------------------------------ */
/* 1. Validation                                                      */
/* ------------------------------------------------------------------ */

describe("enquiry validation — the pipeline ladder", () => {
  it("carries exactly the four documented stages", () => {
    assert.deepEqual([...PIPELINE_STATUSES], ["new", "in_progress", "converted", "closed"]);
    assert.equal(PIPELINE_STATUS_LABELS.new, "New");
    assert.equal(PIPELINE_STATUS_LABELS.in_progress, "In progress");
    assert.equal(PIPELINE_STATUS_LABELS.converted, "Converted");
    assert.equal(PIPELINE_STATUS_LABELS.closed, "Closed");
  });

  it("accepts only the sources the database CHECK allows", () => {
    assert.deepEqual(
      [...ENQUIRY_SOURCES],
      ["public_form", "marketplace", "catalogue", "business_page"],
    );
  });

  it("mirrors the rate limit the migration enforces", () => {
    assert.equal(ENQUIRY_RATE_WINDOW_MINUTES, 10);
    assert.equal(ENQUIRY_LIMIT_PER_WINDOW, 3);
  });

  it("normalises a status token the way the form sends it", () => {
    assert.equal(normalisePipelineStatus(" In Progress "), "in_progress");
    assert.equal(normalisePipelineStatus("CONVERTED"), "converted");
    assert.equal(normalisePipelineStatus("won"), null);
    assert.equal(normalisePipelineStatus(42), null);
    assert.equal(isPipelineStatus("closed"), true);
    assert.equal(isPipelineStatus("reopened"), false);
  });

  it("bounds enquiry list pages and accepts only known stage filters", () => {
    assert.deepEqual(parseEnquiryListQuery(""), {
      ok: true,
      value: { page: 1, pageSize: 50, status: null },
    });
    assert.deepEqual(parseEnquiryListQuery("?page=2&pageSize=25&status=in_progress"), {
      ok: true,
      value: { page: 2, pageSize: 25, status: "in_progress" },
    });
    for (const search of ["page=0", "page=-1", "page=1.5", "pageSize=0", "pageSize=101", "status=paid"]) {
      assert.equal(parseEnquiryListQuery(search).ok, false, search);
    }
    assert.equal(parseEnquiryListQuery(`page=${Number.MAX_SAFE_INTEGER}&pageSize=100`).ok, false);
  });

  it("recognises ids as uuids and handles by pattern", () => {
    assert.equal(isEnquiryId(ENQ_1), true);
    assert.equal(isEnquiryId("not-an-id"), false);
    assert.equal(isBusinessHandle("bloom-boutique"), true);
    assert.equal(isBusinessHandle("Bloom Boutique"), false);
    assert.equal(isBusinessHandle(`x`.repeat(BUSINESS_HANDLE_MAX_LENGTH + 1)), false);
  });

  it("requires a real subject and message", () => {
    assert.equal(fieldValue(validateEnquirySubject("  Cotton   tote  ")), "Cotton tote");
    assert.match(fieldError(validateEnquirySubject("x")), /at least 2/);
    assert.match(fieldError(validateEnquirySubject("y".repeat(SUBJECT_MAX_LENGTH + 1))), /140/);
    assert.match(fieldError(validateEnquiryMessage("")), /Write your question/);
    assert.match(fieldError(validateEnquiryMessage("hi")), new RegExp(String(MESSAGE_MIN_LENGTH)));
    assert.match(fieldError(validateEnquiryMessage("z".repeat(MESSAGE_MAX_LENGTH + 1))), /4000/);
  });

  it("collapses reply whitespace the way the database stores it, but keeps the limit", () => {
    assert.equal(fieldValue(validateReplyBody("  Yes   \n we can.  ")), "Yes we can.");
    assert.match(fieldError(validateReplyBody("   ")), /before recording/);
    assert.match(fieldError(validateReplyBody("a".repeat(REPLY_MAX_LENGTH + 1))), /4000/);
  });

  it("validates the contact fields against the customer CHECKs", () => {
    assert.equal(fieldValue(validateContactEmail(" Priya@Example.com ")), "priya@example.com");
    assert.match(fieldError(validateContactEmail("")), /email/);
    assert.match(fieldError(validateContactEmail("priya@localhost")), /valid email/);
    assert.equal(fieldValue(validateContactName(undefined)), "");
    assert.match(fieldError(validateContactName("n".repeat(121))), /120/);
    assert.equal(fieldValue(validateContactPhone("")), "");
    assert.equal(fieldValue(validateContactPhone("+91 98765 43210")), "+91 98765 43210");
    assert.match(fieldError(validateContactPhone("call me maybe")), /digits/);
  });
});

describe("enquiry validation — submission payloads", () => {
  it("accepts a complete enquiry and defaults the source", () => {
    const result = validateEnquirySubmission(VALID_SUBMISSION);
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.value.businessHandle, "bloom-boutique");
    assert.equal(result.value.source, "public_form");
    assert.equal(result.value.productId, null);
    assert.equal(result.value.contactPhone, "+91 98765 43210");
  });

  it("lowercases a handle a customer typed with capitals", () => {
    const result = validateEnquirySubmission({ ...VALID_SUBMISSION, businessHandle: "Bloom-Boutique" });
    assert.equal(result.ok && result.value.businessHandle, "bloom-boutique");
  });

  it("refuses an unknown field instead of writing it", () => {
    const result = validateEnquirySubmission({ ...VALID_SUBMISSION, status: "converted" });
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.code, "unsupported_field");
    assert.deepEqual(result.errors.map((error) => error.field), ["status"]);
  });

  it("names the email, subject and message fields when they fail", () => {
    const result = validateEnquirySubmission({
      ...VALID_SUBMISSION,
      contactEmail: "nope",
      subject: "x",
      message: "",
    });
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.code, "invalid_input");
    assert.deepEqual(
      result.errors.map((error) => error.field).sort(),
      ["contactEmail", "message", "subject"],
    );
  });

  it("only accepts a uuid as the referenced item", () => {
    const good = validateEnquirySubmission({ ...VALID_SUBMISSION, productId: PRODUCT_1 });
    assert.equal(good.ok && good.value.productId, PRODUCT_1);

    const bad = validateEnquirySubmission({ ...VALID_SUBMISSION, productId: "1" });
    assert.equal(bad.ok, false);
    if (bad.ok) return;
    assert.deepEqual(bad.errors.map((error) => error.field), ["productId"]);

    const blank = validateEnquirySubmission({ ...VALID_SUBMISSION, productId: "" });
    assert.equal(blank.ok && blank.value.productId, null);
  });

  it("refuses an invented source", () => {
    const result = validateEnquirySubmission({ ...VALID_SUBMISSION, source: "spam" });
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.deepEqual(result.errors.map((error) => error.field), ["source"]);
  });

  it("treats a non-object as an invalid body, not a crash", () => {
    for (const input of [null, undefined, 42, "text", []]) {
      const result = validateEnquirySubmission(input);
      assert.equal(result.ok, false);
    }
  });

  it("only allows the reply body, and only the status", () => {
    assert.deepEqual(validateReplyInput({ body: "Sure." }), { ok: true, value: { body: "Sure." } });
    const extra = validateReplyInput({ body: "Sure.", enquiryId: ENQ_1 });
    assert.equal(extra.ok, false);
    if (extra.ok) return;
    assert.equal(extra.code, "unsupported_field");
    assert.equal(extra.message, "Only the reply body can be sent.");

    assert.equal(validateStatusInput({ status: "converted" }).ok, true);
    const both = validateStatusInput({ status: "converted", businessId: BIZ_A });
    assert.equal(both.ok, false);
    if (both.ok) return;
    assert.deepEqual(both.errors.map((error) => error.field), ["businessId"]);

    const unknown = validateStatusInput({ status: "won" });
    assert.equal(unknown.ok, false);
    if (unknown.ok) return;
    assert.match(unknown.message, /New, In progress, Converted, Closed/);
  });
});

/* ------------------------------------------------------------------ */
/* 2. Row parsing                                                     */
/* ------------------------------------------------------------------ */

describe("enquiry service — row parsing", () => {
  it("reads the embedded customer and item in one row", () => {
    const enquiry = parseEnquiry(enquiryRow());
    assert.ok(enquiry);
    assert.equal(enquiry.businessId, BIZ_A);
    assert.equal(enquiry.status, "new");
    assert.equal(enquiry.customer?.displayName, "Priya Sharma");
    assert.equal(enquiry.item?.priceMinorUnits, 125050);
    assert.equal(enquiry.firstResponseAt, null);
  });

  it("reads bigint money as a number or a string, and never coerces a float", () => {
    assert.equal(parseEnquiryItem({ id: PRODUCT_1, price_minor_units: "9950" })?.priceMinorUnits, 9950);
    assert.equal(parseEnquiryItem({ id: PRODUCT_1, price_minor_units: 9950 })?.priceMinorUnits, 9950);
    // A value that is not a whole number of minor units is never rounded into a
    // price: the migration stores bigint with a CHECK, so only 0 can be read.
    assert.equal(parseEnquiryItem({ id: PRODUCT_1, price_minor_units: "12.5" })?.priceMinorUnits, 0);
    assert.equal(parseEnquiryItem({ id: PRODUCT_1, price_minor_units: -1 })?.priceMinorUnits, 0);
    assert.equal(parseEnquiryItem({ id: PRODUCT_1, price_minor_units: "1e9" })?.priceMinorUnits, 0);
  });

  it("refuses a row that cannot be a thread", () => {
    assert.equal(parseEnquiry(null), null);
    assert.equal(parseEnquiry({ id: "" }), null);
    assert.equal(parseEnquiryCustomer({}), null);
    assert.deepEqual(parseEnquiries({ not: "an array" }), []);
    assert.deepEqual(parseEnquiryMessages("x"), []);
    assert.equal(parseEnquiryLead({ id: "" }), null);
  });

  it("keeps a money-free item readable and a status token honest", () => {
    const enquiry = parseEnquiry(enquiryRow({ status: "sideways", item: null }));
    assert.equal(enquiry?.status, "new");
    assert.equal(enquiry?.item, null);
  });

  it("defaults a missing activity kind and subject rather than dropping the entry", () => {
    const [entry] = parseEnquiryActivity([
      { id: "a", kind: undefined, subject_type: undefined, subject_id: ENQ_1, detail: null },
    ]);
    assert.equal(entry?.kind, "enquiry_received");
    assert.equal(entry?.subjectType, "enquiry");
    assert.equal(entry?.detail, "");
    assert.equal(parseEnquiryActivity([{ id: "", kind: "reply_recorded" }]).length, 0);
  });

  it("reads the recorded-internally flag exactly as stored", () => {
    const [message] = parseEnquiryMessages([
      messageRow({ recorded_internally: false }),
      messageRow({ id: MESSAGE_2, author_kind: "business", recorded_internally: true }),
    ]);
    assert.equal(message?.recordedInternally, false);
    assert.equal(message?.authorKind, "customer");
  });

  it("drops a message whose enquiry id is missing", () => {
    assert.deepEqual(parseEnquiryMessages([messageRow({ enquiry_id: "" })]), []);
  });
});

/* ------------------------------------------------------------------ */
/* 3. Error classification                                            */
/* ------------------------------------------------------------------ */

describe("enquiry service — provider error mapping", () => {
  const cases: [string, string, string][] = [
    ["not_permitted raise", "raised: not_permitted", "not_permitted"],
    ["rls refusal", "new row violates row-level security policy", "not_permitted"],
    ["unknown handle", "enquiry_business_not_found", "business_not_found"],
    ["closed business", "enquiry_business_closed", "business_closed"],
    ["foreign item", "enquiry_product_not_found", "product_not_found"],
    ["rate window", "enquiry_rate_limited", "rate_limited"],
    ["same subject twice", "duplicate_enquiry", "duplicate"],
    ["same reply twice", "duplicate_reply", "duplicate"],
    ["reply to a closed enquiry", "enquiry_not_open", "not_open"],
    ["illegal stage jump", "invalid_status_transition", "transition_blocked"],
    ["thread not visible", "enquiry_not_found", "not_found"],
    ["lead not visible", "lead_not_found", "not_found"],
    ["bad subject token", "invalid_enquiry_subject", "invalid"],
    ["empty reply", "invalid_reply_body", "invalid"],
  ];

  for (const [name, message, expected] of cases) {
    it(`maps ${name}`, () => {
      assert.equal(classifyEnquiryError({ message, code: null }), expected);
    });
  }

  it("falls back to sqlstate codes for the tokens it has no message for", () => {
    assert.equal(classifyEnquiryError({ message: "unique key", code: "23505" }), "duplicate");
    assert.equal(classifyEnquiryError({ message: "raised", code: "22023" }), "invalid");
    assert.equal(classifyEnquiryError({ message: "insufficient privilege", code: "42501" }), "unauthenticated");
    assert.equal(classifyEnquiryError("plain string"), "other");
    assert.equal(classifyEnquiryError(null), "other");
  });

  it("reads a role refusal as a permission problem, never as a lost session", () => {
    assert.equal(
      classifyEnquiryError({ message: "raised: not_permitted", code: "42501" }),
      "not_permitted",
    );
  });
});

/* ------------------------------------------------------------------ */
/* 4. Thread assembly                                                 */
/* ------------------------------------------------------------------ */

describe("enquiry service — thread assembly", () => {
  it("sorts messages oldest first and threads newest first", () => {
    const threads = assembleThreads(
      parseEnquiries([
        enquiryRow({ created_at: "2026-11-19T09:00:00.000Z" }),
        enquiryRow({ id: ENQ_2, created_at: "2026-11-21T09:00:00.000Z" }),
      ]),
      parseEnquiryMessages([
        messageRow({ id: MESSAGE_2, created_at: "2026-11-20T10:00:00.000Z" }),
        messageRow({ id: MESSAGE_1, created_at: "2026-11-20T09:00:00.000Z" }),
      ]),
      parseEnquiryLeads([]),
      parseEnquiryActivity([]),
    );

    assert.deepEqual(threads.map((thread) => thread.enquiry.id), [ENQ_2, ENQ_1]);
    const older = threads.find((thread) => thread.enquiry.id === ENQ_1);
    assert.deepEqual(older?.messages.map((message) => message.id), [MESSAGE_1, MESSAGE_2]);
  });

  it("keeps activity inside its own thread", () => {
    const threads = assembleThreads(
      parseEnquiries([enquiryRow(), enquiryRow({ id: ENQ_2, created_at: "2026-11-21T09:00:00.000Z" })]),
      parseEnquiryMessages([
        messageRow({ enquiry_id: ENQ_1 }),
        messageRow({ id: MESSAGE_3, enquiry_id: ENQ_2, created_at: "2026-11-21T09:00:00.000Z" }),
      ]),
      parseEnquiryLeads([leadRow({ enquiry_id: ENQ_1 })]),
      parseEnquiryActivity([
        activityRow({ id: "a1", subject_id: MESSAGE_3 }),
        activityRow({ id: "a2", subject_id: MESSAGE_1 }),
        activityRow({ id: "a3", subject_id: LEAD_1 }),
        activityRow({ id: "a4", subject_id: ENQ_2 }),
      ]),
    );

    const first = threads.find((thread) => thread.enquiry.id === ENQ_1);
    const second = threads.find((thread) => thread.enquiry.id === ENQ_2);
    assert.deepEqual(first?.activity.map((entry) => entry.id), ["a2", "a3"]);
    assert.deepEqual(second?.activity.map((entry) => entry.id), ["a1", "a4"]);
    assert.equal(first?.lead?.id, LEAD_1);
    assert.equal(second?.lead, null);
  });

  it("counts each stage once and leaves an empty pipeline at zero", () => {
    const threads = [
      threadFor({ status: "new" }),
      threadFor({ id: ENQ_2, status: "converted" }),
    ];
    assert.deepEqual(countStatuses(threads), {
      new: 1,
      in_progress: 0,
      converted: 1,
      closed: 0,
    });
    assert.deepEqual(emptyStatusCounts(), { new: 0, in_progress: 0, converted: 0, closed: 0 });
    assert.deepEqual(pipelineStatuses(), [...PIPELINE_STATUSES]);
  });

  it("mirrors exactly the transitions the database allows", () => {
    assert.deepEqual(allowedTransitions("new"), ["in_progress", "converted", "closed"]);
    assert.deepEqual(allowedTransitions("in_progress"), ["converted", "closed"]);
    assert.deepEqual(allowedTransitions("closed"), ["in_progress"]);
    assert.deepEqual(allowedTransitions("converted"), []);
    assert.equal(isOpenForReply("in_progress"), true);
    assert.equal(isOpenForReply("converted"), false);
    assert.equal(isOpenForReply("closed"), false);
  });
});

/* ------------------------------------------------------------------ */
/* 5. Operations                                                      */
/* ------------------------------------------------------------------ */

describe("enquiry service — reads", () => {
  it("returns the assembled pipeline for a business", async () => {
    const store = new FakeEnquiryStore();
    store.enquiriesResponse = { data: [enquiryRow()], error: null };
    store.messagesResponse = {
      data: [messageRow(), messageRow({ id: MESSAGE_2, author_kind: "business" })],
      error: null,
    };
    store.leadsResponse = { data: [leadRow()], error: null };
    store.activityResponse = { data: [activityRow()], error: null };

    const outcome = await loadPipeline(store, BIZ_A);
    assert.equal(outcome.kind, "ready");
    if (outcome.kind !== "ready") return;
    assert.equal(outcome.total, 1);
    assert.equal(outcome.threads[0]?.messages.length, 2);
    assert.equal(outcome.threads[0]?.lead?.status, "new");
    assert.deepEqual(outcome.counts, { new: 1, in_progress: 0, converted: 0, closed: 0 });
    assert.equal(store.listCalls.length, 5);
    assert.deepEqual(store.historyEnquiryIds, [
      [ENQ_1],
      [ENQ_1],
      [ENQ_1, MESSAGE_1, MESSAGE_2, LEAD_1],
    ]);
  });

  it("uses authoritative totals and scopes history to the requested page", async () => {
    const store = new FakeEnquiryStore();
    store.enquiriesResponse = { data: [enquiryRow()], error: null };
    store.enquiryCount = 125;
    store.statusCountsResponse = {
      data: { new: 100, in_progress: 20, converted: 5, closed: 0 },
      error: null,
    };
    const outcome = await loadPipeline(store, BIZ_A, {
      page: 2,
      pageSize: 50,
      status: "new",
    });
    assert.equal(outcome.kind, "ready");
    if (outcome.kind !== "ready") return;
    assert.equal(outcome.total, 125);
    assert.equal(outcome.page, 2);
    assert.equal(outcome.pageSize, 50);
    assert.equal(outcome.hasMore, true);
    assert.deepEqual(store.listOptions, { page: 2, pageSize: 50, status: "new" });
    assert.deepEqual(store.historyEnquiryIds, [[ENQ_1], [ENQ_1], [ENQ_1]]);
  });

  it("refuses a page whose exact count or global stage counts are unavailable", async () => {
    const missingCount = new FakeEnquiryStore();
    missingCount.enquiriesResponse = { data: [enquiryRow()], error: null };
    missingCount.enquiryCount = null;
    const noCount = await loadPipeline(missingCount, BIZ_A);
    assert.equal(noCount.kind, "unavailable");
    assert.deepEqual(missingCount.historyEnquiryIds, []);

    const badCounts = new FakeEnquiryStore();
    badCounts.statusCountsResponse = { data: { new: -1 }, error: null };
    assert.equal((await loadPipeline(badCounts, BIZ_A)).kind, "unavailable");
  });

  it("does not request history for an out-of-range page", async () => {
    const store = new FakeEnquiryStore();
    store.enquiryCount = 125;
    const outcome = await loadPipeline(store, BIZ_A, {
      page: 4,
      pageSize: 50,
      status: null,
    });
    assert.equal(outcome.kind, "ready");
    if (outcome.kind !== "ready") return;
    assert.deepEqual(outcome.threads, []);
    assert.equal(outcome.total, 125);
    assert.equal(outcome.hasMore, false);
    assert.deepEqual(store.historyEnquiryIds, []);
  });

  it("sends nothing when the business id is not a uuid", async () => {
    const store = new FakeEnquiryStore();
    const outcome = await loadPipeline(store, "droptable");
    assert.equal(outcome.kind, "unavailable");
    assert.deepEqual(store.listCalls, []);
  });

  it("reads an empty list as an empty pipeline, not an error", async () => {
    const outcome = await loadPipeline(new FakeEnquiryStore(), BIZ_A);
    assert.equal(outcome.kind, "ready");
    if (outcome.kind !== "ready") return;
    assert.deepEqual(outcome.threads, []);
    assert.equal(outcome.total, 0);
  });

  it("separates a lost session from an unavailable read", async () => {
    const session = new FakeEnquiryStore();
    session.enquiriesResponse = { data: null, error: { message: "jwt expired", code: "42501" } };
    assert.equal((await loadPipeline(session, BIZ_A)).kind, "unauthenticated");

    const failing = new FakeEnquiryStore();
    failing.enquiriesResponse = { data: [enquiryRow()], error: null };
    failing.messagesResponse = { data: null, error: { message: "connection closed", code: "08006" } };
    assert.equal((await loadPipeline(failing, BIZ_A)).kind, "unavailable");

    const thrown = new FakeEnquiryStore();
    thrown.throwOn = "listEnquiries";
    assert.equal((await loadPipeline(thrown, BIZ_A)).kind, "unavailable");
  });
});

describe("enquiry service — recording a reply", () => {
  it("passes the trimmed body to the database function", async () => {
    const store = new FakeEnquiryStore();
    const outcome = await replyToEnquiry(store, ENQ_1, { body: "  Yes, 50 pieces ship next week.  " });
    assert.equal(outcome.kind, "recorded");
    assert.deepEqual(store.replyCalls, [{ enquiryId: ENQ_1, body: "Yes, 50 pieces ship next week." }]);
    if (outcome.kind !== "recorded") return;
    assert.equal(outcome.enquiryId, ENQ_1);
    assert.equal(outcome.message.authorKind, "customer");
  });

  it("refuses an empty or invented body before any call", async () => {
    const store = new FakeEnquiryStore();
    const outcome = await replyToEnquiry(store, ENQ_1, { body: "   " });
    assert.equal(outcome.kind, "invalid");
    assert.deepEqual(store.replyCalls, []);
  });

  it("refuses a malformed enquiry id without calling the store", async () => {
    const store = new FakeEnquiryStore();
    assert.equal((await replyToEnquiry(store, "javascript:alert(1)", { body: "hi there" })).kind, "not_found");
    assert.deepEqual(store.replyCalls, []);
  });

  it("maps each database refusal onto its own outcome", async () => {
    const refusals: [string, string][] = [
      ["duplicate_reply", "duplicate"],
      ["enquiry_not_open", "not_open"],
      ["raised: not_permitted", "not_permitted"],
      ["enquiry_not_found", "not_found"],
      ["invalid_reply_body", "invalid"],
      ["connection closed", "unavailable"],
    ];

    for (const [message, expected] of refusals) {
      const store = new FakeEnquiryStore();
      store.replyResponse = { data: null, error: { message, code: null } };
      const outcome = await replyToEnquiry(store, ENQ_1, { body: "A reply." });
      assert.equal(outcome.kind, expected, message);
    }
  });

  it("treats a successful call with an unreadable row as unavailable", async () => {
    const store = new FakeEnquiryStore();
    store.replyResponse = { data: [{ id: "" }], error: null };
    assert.equal((await replyToEnquiry(store, ENQ_1, { body: "A reply." })).kind, "unavailable");

    const thrown = new FakeEnquiryStore();
    thrown.throwOn = "reply";
    assert.equal((await replyToEnquiry(thrown, ENQ_1, { body: "A reply." })).kind, "unavailable");
  });
});

describe("enquiry service — status changes", () => {
  it("moves an enquiry and returns the row the database wrote", async () => {
    const store = new FakeEnquiryStore();
    store.statusResponse = {
      data: [enquiryRow({ status: "in_progress", first_response_at: "2026-11-20T09:30:00.000Z" })],
      error: null,
    };
    const outcome = await changeEnquiryStatus(store, ENQ_1, { status: "In Progress" });
    assert.equal(outcome.kind, "updated");
    assert.deepEqual(store.enquiryStatusCalls, [{ enquiryId: ENQ_1, status: "in_progress" }]);
    if (outcome.kind !== "updated") return;
    assert.equal(outcome.enquiry.status, "in_progress");
    assert.equal(outcome.enquiry.firstResponseAt, "2026-11-20T09:30:00.000Z");
  });

  it("refuses an illegal transition the way the database does", async () => {
    const store = new FakeEnquiryStore();
    store.statusResponse = { data: null, error: { message: "invalid_status_transition", code: "22023" } };
    assert.equal((await changeEnquiryStatus(store, ENQ_1, { status: "new" })).kind, "transition_blocked");
  });

  it("refuses an invented status before the call", async () => {
    const store = new FakeEnquiryStore();
    const outcome = await changeEnquiryStatus(store, ENQ_1, { status: "won" });
    assert.equal(outcome.kind, "invalid");
    assert.deepEqual(store.enquiryStatusCalls, []);
  });

  it("moves a lead and reports its own refusals", async () => {
    const store = new FakeEnquiryStore();
    const outcome = await changeLeadStatus(store, LEAD_1, { status: "converted" });
    assert.equal(outcome.kind, "updated");
    assert.deepEqual(store.leadStatusCalls, [{ leadId: LEAD_1, status: "converted" }]);
    if (outcome.kind !== "updated") return;
    assert.equal(outcome.lead.status, "converted");
    assert.equal(outcome.lead.convertedAt, "2026-11-20T10:00:00.000Z");

    const notFound = new FakeEnquiryStore();
    notFound.leadStatusResponse = { data: null, error: { message: "lead_not_found", code: "P0002" } };
    assert.equal((await changeLeadStatus(notFound, LEAD_2, { status: "closed" })).kind, "not_found");

    const blocked = new FakeEnquiryStore();
    blocked.leadStatusResponse = { data: null, error: { message: "invalid_status_transition", code: "22023" } };
    assert.equal((await changeLeadStatus(blocked, LEAD_1, { status: "new" })).kind, "transition_blocked");

    assert.equal((await changeLeadStatus(new FakeEnquiryStore(), "x", { status: "new" })).kind, "not_found");
  });
});

describe("enquiry service — public submission", () => {
  it("sends the validated payload and returns the reference", async () => {
    const store = new FakeEnquiryStore();
    const outcome = await submitEnquiry(store, VALID_SUBMISSION);
    assert.equal(outcome.kind, "sent");
    if (outcome.kind !== "sent") return;
    assert.equal(outcome.enquiryId, ENQ_1);
    assert.equal(outcome.status, "new");
    assert.equal((store.submitCalls[0] as { businessHandle: string }).businessHandle, "bloom-boutique");
  });

  it("validates before any network call", async () => {
    const store = new FakeEnquiryStore();
    assert.equal((await submitEnquiry(store, { ...VALID_SUBMISSION, contactEmail: "nope" })).kind, "invalid");
    assert.equal(
      (await submitEnquiry(store, { ...VALID_SUBMISSION, businessHandle: "Bloom Boutique" })).kind,
      "invalid",
    );
    assert.deepEqual(store.submitCalls, []);
  });

  it("maps every public refusal the function can raise", async () => {
    const refusals: [string, string][] = [
      ["enquiry_business_not_found", "business_not_found"],
      ["enquiry_business_closed", "business_closed"],
      ["enquiry_product_not_found", "product_not_found"],
      ["enquiry_rate_limited", "rate_limited"],
      ["duplicate_enquiry", "duplicate"],
      ["invalid_enquiry_message", "invalid"],
      ["raised: not_permitted", "unauthenticated"],
      ["connection closed", "unavailable"],
    ];

    for (const [message, expected] of refusals) {
      const store = new FakeEnquiryStore();
      store.submitResponse = { data: null, error: { message, code: null } };
      const outcome = await submitEnquiry(store, VALID_SUBMISSION);
      assert.equal(outcome.kind, expected, message);
    }
  });

  it("refuses an unreadable or invented success row", async () => {
    const noId = new FakeEnquiryStore();
    noId.submitResponse = { data: [{ enquiry_id: "", status: "new" }], error: null };
    assert.equal((await submitEnquiry(noId, VALID_SUBMISSION)).kind, "unavailable");

    const fakeStatus = new FakeEnquiryStore();
    fakeStatus.submitResponse = { data: [{ enquiry_id: ENQ_1, status: "paid" }], error: null };
    assert.equal((await submitEnquiry(fakeStatus, VALID_SUBMISSION)).kind, "unavailable");

    const thrown = new FakeEnquiryStore();
    thrown.throwOn = "submit";
    assert.equal((await submitEnquiry(thrown, VALID_SUBMISSION)).kind, "unavailable");
  });
});

/* ------------------------------------------------------------------ */
/* 6. Route handlers                                                  */
/* ------------------------------------------------------------------ */

async function bodyOf(response: Response): Promise<Record<string, any>> {
  return (await response.json().catch(() => null)) as Record<string, any> | null ?? {};
}

describe("enquiry endpoints — session and configuration", () => {
  it("refuses every owner-side route when the deployment has no Supabase config", async () => {
    const store = new FakeEnquiryStore();
    const auth = new FakeAuthClient();
    const unconfigured = {};

    const responses = await Promise.all([
      handleEnquiries(apiRequest("/api/businesses/x/enquiries", "GET"), deps(auth, store, unconfigured), BIZ_A),
      handleEnquiryReply(apiRequest("/api/enquiries/x/reply", "POST", { body: { body: "hi" } }), deps(auth, store, unconfigured), ENQ_1),
      handleEnquiryStatus(apiRequest("/api/enquiries/x/status", "PATCH", { body: { status: "new" } }), deps(auth, store, unconfigured), ENQ_1),
      handleLeadStatus(apiRequest("/api/leads/x/status", "PATCH", { body: { status: "new" } }), deps(auth, store, unconfigured), LEAD_1),
      handlePublicEnquiry(apiRequest("/api/enquiries", "POST", { body: VALID_SUBMISSION }), deps(auth, store, unconfigured)),
    ]);

    for (const response of responses) {
      assert.equal(response.status, 503);
      const payload = await bodyOf(response);
      assert.equal(payload.error.code, "pipeline_not_configured");
      assert.equal(payload.error.message, PIPELINE_NOT_CONFIGURED_MESSAGE);
    }
    assert.deepEqual(store.listCalls, []);
    assert.deepEqual(store.submitCalls, []);
  });

  it("keeps a signed-out owner out but lets an anonymous customer through", async () => {
    const store = new FakeEnquiryStore();
    const auth = new FakeAuthClient();
    auth.getUserResponse = { data: { user: null }, error: { message: "invalid jwt" } as AuthErrorLike };

    const listed = await handleEnquiries(
      apiRequest(`/api/businesses/${BIZ_A}/enquiries`, "GET"),
      deps(auth, store),
      BIZ_A,
    );
    assert.equal(listed.status, 401);

    const replied = await handleEnquiryReply(
      apiRequest(`/api/enquiries/${ENQ_1}/reply`, "POST", { body: { body: "A reply." } }),
      deps(auth, store),
      ENQ_1,
    );
    assert.equal(replied.status, 401);
    assert.deepEqual(store.replyCalls, []);

    const publicDecision = decideRouteAccess({
      authMode: "supabase",
      method: "POST",
      pathname: "/api/enquiries",
      session: "anonymous",
    });
    assert.deepEqual(publicDecision, { action: "allow" });

    const submitted = await handlePublicEnquiry(
      apiRequest("/api/enquiries", "POST", { body: VALID_SUBMISSION }),
      deps(auth, store),
    );
    assert.equal(submitted.status, 201);
    assert.equal(store.submitCalls.length, 1);
  });

  it("carries an anonymous submission through middleware into the public handler", async () => {
    const keys = ["AUTH_MODE", "NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"] as const;
    const previous = keys.map((key) => [key, process.env[key]] as const);
    Object.assign(process.env, SUPABASE_ENV);
    try {
      const store = new FakeEnquiryStore();
      const request = new NextRequest(`${ORIGIN}/api/enquiries`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: ORIGIN },
        body: JSON.stringify(VALID_SUBMISSION),
      });
      const middleware = await updateSession(request);
      assert.equal(middleware.status, 200);
      assert.equal(middleware.headers.get("x-middleware-next"), "1");
      const response = await handlePublicEnquiry(request, deps(new FakeAuthClient(), store));
      assert.equal(response.status, 201);
      assert.equal(store.submitCalls.length, 1);

      const malformed = new NextRequest(`${ORIGIN}/api/enquiries`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: ORIGIN },
        body: "{broken",
      });
      assert.equal((await updateSession(malformed)).headers.get("x-middleware-next"), "1");
      const rejected = await handlePublicEnquiry(malformed, deps(new FakeAuthClient(), store));
      assert.equal(rejected.status, 400);
      assert.equal((await bodyOf(rejected)).error.code, "invalid_json");
      assert.equal(store.submitCalls.length, 1);
    } finally {
      for (const [key, value] of previous) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });

  it("rejects malformed public JSON after the route gate allows the POST", async () => {
    const store = new FakeEnquiryStore();
    const request = apiRequest("/api/enquiries", "POST", { raw: "{broken" });

    assert.deepEqual(
      decideRouteAccess({
        authMode: "supabase",
        method: request.method,
        pathname: "/api/enquiries",
        session: "anonymous",
      }),
      { action: "allow" },
    );

    const response = await handlePublicEnquiry(request, deps(new FakeAuthClient(), store));
    assert.equal(response.status, 400);
    assert.equal((await bodyOf(response)).error.code, "invalid_json");
    assert.deepEqual(store.submitCalls, []);
  });

  it("answers a broken client factory with a safe 503", async () => {
    const exploding: EnquiryEndpointDeps = {
      env: SUPABASE_ENV,
      createClient: async () => {
        throw new Error("no project url");
      },
    };
    const response = await handleEnquiries(
      apiRequest(`/api/businesses/${BIZ_A}/enquiries`, "GET"),
      exploding,
      BIZ_A,
    );
    assert.equal(response.status, 503);
    assert.equal((await bodyOf(response)).error.code, "auth_unavailable");
  });

  it("only accepts the documented verbs and advertises them", async () => {
    const store = new FakeEnquiryStore();
    const auth = new FakeAuthClient();

    const wrong = await handleEnquiries(
      apiRequest(`/api/businesses/${BIZ_A}/enquiries`, "DELETE"),
      deps(auth, store),
      BIZ_A,
    );
    assert.equal(wrong.status, 405);
    assert.equal(wrong.headers.get("allow"), "GET");

    const posted = await handleEnquiries(
      apiRequest(`/api/businesses/${BIZ_A}/enquiries`, "POST", { body: {} }),
      deps(auth, store),
      BIZ_A,
    );
    assert.equal(posted.status, 405);

    const patched = await handleEnquiryReply(
      apiRequest(`/api/enquiries/${ENQ_1}/reply`, "PATCH", { body: { body: "hi" } }),
      deps(auth, store),
      ENQ_1,
    );
    assert.equal(patched.status, 405);
    assert.equal(patched.headers.get("allow"), "POST");

    const getOnStatus = await handleLeadStatus(
      apiRequest(`/api/leads/${LEAD_1}/status`, "GET"),
      deps(auth, store),
      LEAD_1,
    );
    assert.equal(getOnStatus.status, 405);
    assert.equal(getOnStatus.headers.get("allow"), "PATCH");

    const getPublic = await handlePublicEnquiry(
      apiRequest("/api/enquiries", "GET"),
      deps(auth, store),
    );
    assert.equal(getPublic.status, 405);
  });

  it("rejects a cross-origin page and a non-JSON body before reading it", async () => {
    const store = new FakeEnquiryStore();
    const auth = new FakeAuthClient();

    const crossOrigin = await handleEnquiryReply(
      apiRequest(`/api/enquiries/${ENQ_1}/reply`, "POST", { body: { body: "hi" }, omitOrigin: true }),
      deps(auth, store),
      ENQ_1,
    );
    // Every write carries the origin check, so an Origin-less request is refused.
    assert.equal(crossOrigin.status, 403);
    assert.deepEqual(store.replyCalls, []);

    // The URL is this app's own route; only the Origin comes from elsewhere.
    const foreign = new Request(`${ORIGIN}/api/enquiries/${ENQ_1}/reply`, {
      method: "POST",
      headers: { origin: "https://evil.example", "content-type": "application/json" },
      body: JSON.stringify({ body: "hi" }),
    });
    const refused = await handleEnquiryReply(foreign, deps(auth, store), ENQ_1);
    assert.equal(refused.status, 403);
    assert.equal((await bodyOf(refused)).error.code, "untrusted_origin");

    const form = new Request(`${ORIGIN}/api/enquiries`, {
      method: "POST",
      headers: { origin: ORIGIN, "content-type": "text/plain" },
      body: "hello",
    });
    const wrongType = await handlePublicEnquiry(form, deps(auth, store));
    assert.equal(wrongType.status, 415);
    assert.deepEqual(store.submitCalls, []);
  });

  it("caps the body size the handlers will read", async () => {
    const store = new FakeEnquiryStore();
    const auth = new FakeAuthClient();

    const huge = await handlePublicEnquiry(
      apiRequest("/api/enquiries", "POST", { raw: `{"message":"${"x".repeat(ENQUIRY_BODY_LIMIT_BYTES + 10)}"}` }),
      deps(auth, store),
    );
    assert.equal(huge.status, 413);
    assert.equal((await bodyOf(huge)).error.code, "payload_too_large");

    const hugeStatus = await handleEnquiryStatus(
      apiRequest(`/api/enquiries/${ENQ_1}/status`, "PATCH", {
        raw: `{"status":"${"y".repeat(STATUS_BODY_LIMIT_BYTES + 10)}"}`,
      }),
      deps(auth, store),
      ENQ_1,
    );
    assert.equal(hugeStatus.status, 413);
    assert.deepEqual(store.enquiryStatusCalls, []);

    const broken = await handleEnquiryStatus(
      apiRequest(`/api/enquiries/${ENQ_1}/status`, "PATCH", { raw: "{oops" }),
      deps(auth, store),
      ENQ_1,
    );
    assert.equal(broken.status, 400);
  });
});

describe("enquiry endpoints — responses", () => {
  it("returns the thread list with counts for a member", async () => {
    const store = new FakeEnquiryStore();
    store.enquiriesResponse = { data: [enquiryRow()], error: null };
    store.messagesResponse = { data: [messageRow()], error: null };
    store.leadsResponse = { data: [leadRow()], error: null };
    store.activityResponse = { data: [activityRow()], error: null };

    const response = await handleEnquiries(
      apiRequest(`/api/businesses/${BIZ_A}/enquiries`, "GET"),
      deps(new FakeAuthClient(), store),
      BIZ_A,
    );
    assert.equal(response.status, 200);
    const payload = await bodyOf(response);
    assert.equal(payload.total, 1);
    assert.equal(payload.page, 1);
    assert.equal(payload.pageSize, 50);
    assert.equal(payload.hasMore, false);
    assert.deepEqual(payload.counts, { new: 1, in_progress: 0, converted: 0, closed: 0 });
    assert.equal(payload.threads[0].messages[0].body, "Hello, what would 50 pieces cost?");
    assert.equal(payload.threads[0].enquiry.item.priceMinorUnits, 125050);
  });

  it("rejects invalid list controls before reading the store", async () => {
    const store = new FakeEnquiryStore();
    for (const search of ["page=0", "pageSize=101", "status=paid", "page=9007199254740991&pageSize=100"]) {
      const response = await handleEnquiries(
        apiRequest(`/api/businesses/${BIZ_A}/enquiries?${search}`, "GET"),
        deps(new FakeAuthClient(), store),
        BIZ_A,
      );
      assert.equal(response.status, 400);
      assert.equal((await bodyOf(response)).error.code, "invalid_request");
    }
    assert.deepEqual(store.listCalls, []);
  });

  it("passes server-side stage and page controls to the service", async () => {
    const store = new FakeEnquiryStore();
    const response = await handleEnquiries(
      apiRequest(`/api/businesses/${BIZ_A}/enquiries?page=2&pageSize=25&status=closed`, "GET"),
      deps(new FakeAuthClient(), store),
      BIZ_A,
    );
    assert.equal(response.status, 200);
    assert.deepEqual(store.listOptions, { page: 2, pageSize: 25, status: "closed" });
  });

  it("treats a malformed business id as not found rather than a query", async () => {
    const store = new FakeEnquiryStore();
    const response = await handleEnquiries(
      apiRequest("/api/businesses/../../etc/enquiries", "GET"),
      deps(new FakeAuthClient(), store),
      "../../etc",
    );
    assert.equal(response.status, 404);
    assert.equal((await bodyOf(response)).error.code, "business_not_found");
    assert.deepEqual(store.listCalls, []);
  });

  it("separates an empty pipeline from a failure", async () => {
    const auth = new FakeAuthClient();
    const empty = await handleEnquiries(
      apiRequest(`/api/businesses/${BIZ_A}/enquiries`, "GET"),
      deps(auth, new FakeEnquiryStore()),
      BIZ_A,
    );
    assert.equal(empty.status, 200);
    assert.equal((await bodyOf(empty)).threads.length, 0);

    const failing = new FakeEnquiryStore();
    failing.enquiriesResponse = { data: [enquiryRow()], error: null };
    failing.activityResponse = { data: null, error: { message: "timeout", code: null } };
    const failed = await handleEnquiries(
      apiRequest(`/api/businesses/${BIZ_A}/enquiries`, "GET"),
      deps(auth, failing),
      BIZ_A,
    );
    assert.equal(failed.status, 503);
    assert.equal((await bodyOf(failed)).error.code, "enquiries_unavailable");
  });

  it("confirms a recorded reply with the row and a 201", async () => {
    const store = new FakeEnquiryStore();
    store.replyResponse = {
      data: [messageRow({ id: MESSAGE_2, author_kind: "business", body: "Yes, 50 pieces ship next week." })],
      error: null,
    };
    const response = await handleEnquiryReply(
      apiRequest(`/api/enquiries/${ENQ_1}/reply`, "POST", { body: { body: "Yes, 50 pieces ship next week." } }),
      deps(new FakeAuthClient(), store),
      ENQ_1,
    );
    assert.equal(response.status, 201);
    const payload = await bodyOf(response);
    assert.equal(payload.message.authorKind, "business");
    assert.equal(payload.message.recordedInternally, true);
  });

  it("answers a field failure with the fields that failed", async () => {
    const store = new FakeEnquiryStore();
    const response = await handleEnquiryReply(
      apiRequest(`/api/enquiries/${ENQ_1}/reply`, "POST", { body: { body: "   ", other: 1 } }),
      deps(new FakeAuthClient(), store),
      ENQ_1,
    );
    assert.equal(response.status, 422);
    const payload = await bodyOf(response);
    assert.equal(payload.error.code, "unsupported_field");
    assert.deepEqual(payload.error.fields.map((field: { field: string }) => field.field), ["other"]);
  });

  it("uses distinct conflict codes for a repeat, a closed thread and a blocked stage", async () => {
    const auth = new FakeAuthClient();

    const repeat = new FakeEnquiryStore();
    repeat.replyResponse = { data: null, error: { message: "duplicate_reply", code: null } };
    const repeatResponse = await handleEnquiryReply(
      apiRequest(`/api/enquiries/${ENQ_1}/reply`, "POST", { body: { body: "Same words again." } }),
      deps(auth, repeat),
      ENQ_1,
    );
    assert.equal(repeatResponse.status, 409);
    assert.equal((await bodyOf(repeatResponse)).error.message, REPLY_DUPLICATE_MESSAGE);

    const closed = new FakeEnquiryStore();
    closed.replyResponse = { data: null, error: { message: "enquiry_not_open", code: null } };
    const closedResponse = await handleEnquiryReply(
      apiRequest(`/api/enquiries/${ENQ_1}/reply`, "POST", { body: { body: "A fresh reply." } }),
      deps(auth, closed),
      ENQ_1,
    );
    assert.equal(closedResponse.status, 409);
    assert.equal((await bodyOf(closedResponse)).error.code, "enquiry_not_open");

    const blocked = new FakeEnquiryStore();
    blocked.statusResponse = { data: null, error: { message: "invalid_status_transition", code: "22023" } };
    const blockedResponse = await handleEnquiryStatus(
      apiRequest(`/api/enquiries/${ENQ_1}/status`, "PATCH", { body: { status: "new" } }),
      deps(auth, blocked),
      ENQ_1,
    );
    assert.equal(blockedResponse.status, 409);
    assert.equal((await bodyOf(blockedResponse)).error.message, TRANSITION_BLOCKED_MESSAGE);
  });

  it("keeps a role refusal at 403 and a foreign thread at 404", async () => {
    const auth = new FakeAuthClient();

    const viewer = new FakeEnquiryStore();
    viewer.statusResponse = { data: null, error: { message: "raised: not_permitted", code: "42501" } };
    const forbidden = await handleEnquiryStatus(
      apiRequest(`/api/enquiries/${ENQ_1}/status`, "PATCH", { body: { status: "closed" } }),
      deps(auth, viewer),
      ENQ_1,
    );
    assert.equal(forbidden.status, 403);
    assert.equal((await bodyOf(forbidden)).error.message, ENQUIRY_NOT_PERMITTED_MESSAGE);

    const foreign = new FakeEnquiryStore();
    foreign.statusResponse = { data: null, error: { message: "enquiry_not_found", code: "P0002" } };
    const missing = await handleEnquiryStatus(
      apiRequest(`/api/enquiries/${ENQ_1}/status`, "PATCH", { body: { status: "closed" } }),
      deps(auth, foreign),
      ENQ_1,
    );
    assert.equal(missing.status, 404);
    assert.equal((await bodyOf(missing)).error.message, ENQUIRY_NOT_FOUND_MESSAGE);

    const foreignLead = new FakeEnquiryStore();
    foreignLead.leadStatusResponse = { data: null, error: { message: "lead_not_found", code: "P0002" } };
    const missingLead = await handleLeadStatus(
      apiRequest(`/api/leads/${LEAD_1}/status`, "PATCH", { body: { status: "converted" } }),
      deps(auth, foreignLead),
      LEAD_1,
    );
    assert.equal(missingLead.status, 404);
    assert.equal((await bodyOf(missingLead)).error.code, "lead_not_found");
  });

  it("returns the row the database wrote for a lead change", async () => {
    const store = new FakeEnquiryStore();
    const response = await handleLeadStatus(
      apiRequest(`/api/leads/${LEAD_1}/status`, "PATCH", { body: { status: "converted" } }),
      deps(new FakeAuthClient(), store),
      LEAD_1,
    );
    assert.equal(response.status, 200);
    assert.equal((await bodyOf(response)).lead.status, "converted");
  });

  it("publishes only a reference on the public route", async () => {
    const store = new FakeEnquiryStore();
    const response = await handlePublicEnquiry(
      apiRequest("/api/enquiries", "POST", { body: VALID_SUBMISSION }),
      deps(new FakeAuthClient(), store),
    );
    assert.equal(response.status, 201);
    const payload = await bodyOf(response);
    assert.deepEqual(Object.keys(payload).sort(), ["enquiryId", "status"]);
    assert.equal(payload.enquiryId, ENQ_1);
  });

  it("says a business cannot be reached without leaking what it looked like", async () => {
    const auth = new FakeAuthClient();

    const unknown = new FakeEnquiryStore();
    unknown.submitResponse = { data: null, error: { message: "enquiry_business_not_found", code: "P0002" } };
    const unknownResponse = await handlePublicEnquiry(
      apiRequest("/api/enquiries", "POST", { body: VALID_SUBMISSION }),
      deps(auth, unknown),
    );
    assert.equal(unknownResponse.status, 404);
    assert.equal((await bodyOf(unknownResponse)).error.message, BUSINESS_HANDLE_NOT_FOUND_MESSAGE);

    const closed = new FakeEnquiryStore();
    closed.submitResponse = { data: null, error: { message: "enquiry_business_closed", code: "22023" } };
    const closedResponse = await handlePublicEnquiry(
      apiRequest("/api/enquiries", "POST", { body: VALID_SUBMISSION }),
      deps(auth, closed),
    );
    assert.equal(closedResponse.status, 409);

    const throttled = new FakeEnquiryStore();
    throttled.submitResponse = { data: null, error: { message: "enquiry_rate_limited", code: "22023" } };
    const throttledResponse = await handlePublicEnquiry(
      apiRequest("/api/enquiries", "POST", { body: VALID_SUBMISSION }),
      deps(auth, throttled),
    );
    assert.equal(throttledResponse.status, 429);
    assert.equal((await bodyOf(throttledResponse)).error.message, ENQUIRY_RATE_LIMITED_MESSAGE);

    const dup = new FakeEnquiryStore();
    dup.submitResponse = { data: null, error: { message: "duplicate_enquiry", code: "23505" } };
    const dupResponse = await handlePublicEnquiry(
      apiRequest("/api/enquiries", "POST", { body: VALID_SUBMISSION }),
      deps(auth, dup),
    );
    assert.equal(dupResponse.status, 409);
    assert.equal((await bodyOf(dupResponse)).error.code, "enquiry_duplicate");

    const badItem = new FakeEnquiryStore();
    badItem.submitResponse = { data: null, error: { message: "enquiry_product_not_found", code: "22023" } };
    const badItemResponse = await handlePublicEnquiry(
      apiRequest("/api/enquiries", "POST", { body: VALID_SUBMISSION }),
      deps(auth, badItem),
    );
    assert.equal(badItemResponse.status, 404);
    assert.equal((await bodyOf(badItemResponse)).error.code, "product_not_found");
  });

  it("never echoes provider text back to the browser", async () => {
    const store = new FakeEnquiryStore();
    store.submitResponse = { data: null, error: { message: "secret detail from pg", code: null } };
    const response = await handlePublicEnquiry(
      apiRequest("/api/enquiries", "POST", { body: VALID_SUBMISSION }),
      deps(new FakeAuthClient(), store),
    );
    assert.equal(response.status, 503);
    const text = await response.text();
    assert.doesNotMatch(text, /secret detail/);
  });
});

/* ------------------------------------------------------------------ */
/* 7. The draft assistant                                             */
/* ------------------------------------------------------------------ */

function item(overrides: Partial<EnquiryItem> = {}): EnquiryItem {
  return {
    id: PRODUCT_1,
    name: "Cotton tote bag",
    itemType: "product",
    description: "Heavy cotton, screen printed.",
    priceMinorUnits: 125050,
    currency: "INR",
    isAvailable: true,
    archivedAt: null,
    ...overrides,
  };
}

describe("enquiry drafting — grounded, rule-based, never a claim", () => {
  it("is labelled as deterministic, not as a model", () => {
    assert.match(DRAFT_ENGINE_LABEL, /rule-based/i);
    assert.doesNotMatch(DRAFT_ENGINE_LABEL, /gpt|llm|ai model/i);
  });

  it("quotes the stored price for a price question", () => {
    const draft = buildEnquiryDraft({
      subject: "Price for the cotton tote",
      message: "How much is the cotton tote bag?",
      item: item(),
      customerName: "Priya Sharma",
      businessName: "Bloom Boutique",
    });
    assert.equal(draft.grounded, true);
    assert.equal(draft.intent, "price");
    assert.match(draft.body, /Hi Priya!/);
    assert.equal(draft.body.includes(formatMinorUnits(125050, "INR")), true);
    assert.equal(draft.requiresOwnerReview, true);
    assert.equal(draft.escalationReason, null);
  });

  it("lists the rows it wrote from so the owner can audit the draft", () => {
    const draft = buildEnquiryDraft({
      subject: "Stock check",
      message: "Is the cotton tote still in stock?",
      item: item(),
      customerName: undefined,
      businessName: "Bloom Boutique",
    });
    assert.equal(draft.intent, "stock");
    assert.deepEqual(draft.sourceLabels, [
      "Catalogue item — Cotton tote bag",
      "Enquiry — Stock check",
    ]);
    assert.match(draft.body, /listed as available/i);
    assert.match(draft.body, /Hi there!/);
  });

  it("will not promise an item the catalogue says is unavailable", () => {
    const draft = buildEnquiryDraft({
      subject: "Price",
      message: "What is the price of the cotton tote bag?",
      item: item({ isAvailable: false }),
      businessName: "Bloom Boutique",
    });
    assert.match(draft.body, /marked unavailable/i);
    assert.doesNotMatch(draft.body, /keep one aside for you right now/i);
  });

  it("escalates a topic this schema has no policy rows for", () => {
    const draft = buildEnquiryDraft({
      subject: "Delivery time",
      message: "How long does delivery to Pune take?",
      item: item(),
      businessName: "Bloom Boutique",
    });
    assert.equal(draft.grounded, false);
    assert.match(draft.escalationReason ?? "", /delivery/);
    assert.match(draft.body, /I don't have a confirmed/i);
    assert.doesNotMatch(draft.body, /\d+ (days|weeks)/i);
  });

  it("escalates a complaint or a bulk demand to a person", () => {
    const refund = buildEnquiryDraft({
      subject: "Damaged item",
      message: "The tote arrived damaged, I want a refund.",
      item: item(),
      businessName: "Bloom Boutique",
    });
    assert.equal(refund.grounded, false);
    assert.match(refund.escalationReason ?? "", /Refund|damaged/i);
    assert.match(refund.body, /passed your message to Bloom Boutique/);

    const bulk = buildEnquiryDraft({
      subject: "Wholesale order",
      message: "Do you do bulk pricing for 200 pieces?",
      item: item(),
      businessName: "Bloom Boutique",
    });
    assert.match(bulk.escalationReason ?? "", /Bulk|wholesale/i);
    assert.doesNotMatch(bulk.body, /20%|10%|per unit at ₹/);
  });

  it("asks which item rather than guessing when none is attached", () => {
    const draft = buildEnquiryDraft({
      subject: "Price?",
      message: "How much for the bag?",
      item: null,
      businessName: "Bloom Boutique",
    });
    assert.equal(draft.grounded, false);
    assert.match(draft.escalationReason ?? "", /No catalogue item/);
    assert.match(draft.body, /which item/);
  });

  it("escalates when the only stored price is unusable", () => {
    const draft = buildEnquiryDraft({
      subject: "Price",
      message: "Price of the tote bag?",
      item: item({ priceMinorUnits: Number.NaN }),
      businessName: "Bloom Boutique",
    });
    assert.equal(draft.grounded, false);
    assert.match(draft.escalationReason ?? "", /no usable price/i);
  });

  it("explains itself and offers nothing for a finished enquiry", () => {
    const grounded = buildEnquiryDraft({
      subject: "Price",
      message: "How much is the tote bag?",
      item: item(),
      businessName: "Bloom Boutique",
    });
    assert.match(draftExplanation(grounded), /catalogue data/);

    const escalated = buildEnquiryDraft({
      subject: "Payment",
      message: "Can I pay by UPI?",
      item: item(),
      businessName: "Bloom Boutique",
    });
    assert.match(draftExplanation(escalated), /instead of guessing/);

    assert.equal(draftIsUseful(grounded, "converted"), false);
    assert.equal(draftIsUseful(grounded, "closed"), false);
    assert.equal(draftIsUseful(grounded, "new"), true);
  });

  it("stays deterministic: the same enquiry drafts the same words", () => {
    const input = {
      subject: "Price for the cotton tote",
      message: "What does the cotton tote bag cost?",
      item: item(),
      businessName: "Bloom Boutique",
      customerName: "Priya",
    };
    assert.deepEqual(buildEnquiryDraft(input), buildEnquiryDraft(input));
  });

  it("never claims a message was delivered", () => {
    const draft = buildEnquiryDraft({
      subject: "Price",
      message: "Price of the cotton tote bag?",
      item: item(),
      businessName: "Bloom Boutique",
    });
    for (const body of [draft.body, draftExplanation(draft)]) {
      assert.doesNotMatch(body, /\b(sent|emailed|whatsapped|delivered)\b/i);
    }
  });
});

/* ------------------------------------------------------------------ */
/* 8. Client adapter                                                  */
/* ------------------------------------------------------------------ */

describe("enquiry client adapter", () => {
  it("reads through the two foreign keys instead of extra round trips", () => {
    assert.equal(
      ENQUIRY_COLUMNS.includes("customer:business_customers ( id, display_name, contact_email, contact_phone )"),
      true,
    );
    assert.equal(
      ENQUIRY_COLUMNS.includes("item:business_products ( id, name, item_type, description, price_minor_units, currency, is_available, archived_at )"),
      true,
    );
    assert.match(ENQUIRY_MESSAGE_COLUMNS, /recorded_internally/);
    assert.match(ENQUIRY_LEAD_COLUMNS, /value_minor_units/);
    assert.match(ENQUIRY_ACTIVITY_COLUMNS, /subject_id/);
  });

  it("sends exactly the parameters the public function declares", () => {
    assert.deepEqual(
      [...SUBMIT_ENQUIRY_RPC_ARGS],
      [
        "p_business_handle",
        "p_subject",
        "p_message",
        "p_contact_name",
        "p_contact_email",
        "p_contact_phone",
        "p_product_id",
        "p_source",
      ],
    );
    assert.doesNotMatch(SUBMIT_ENQUIRY_RPC_ARGS.join(","), /p_business_id|p_status|p_owner/);
  });

  it("reads long message, lead and activity histories beyond a provider page", async () => {
    const counts: Record<string, number> = {
      enquiry_messages: 501,
      leads: 201,
      enquiry_activity: 125,
    };
    const ranges: Record<string, string[]> = {};
    const client = {
      from(table: string) {
        const query = {
          select() { return query; },
          eq() { return query; },
          in() { return query; },
          order() { return query; },
          range(from: number, to: number) {
            (ranges[table] ??= []).push(`${from}-${to}`);
            const count = counts[table] ?? 0;
            const data = Array.from({ length: Math.max(0, Math.min(to - from + 1, count - from)) }, (_, index) => ({
              id: `${table}-${from + index}`,
              enquiry_id: ENQ_1,
              subject_id: ENQ_1,
            }));
            return Promise.resolve({ data, error: null, count });
          },
        };
        return query;
      },
    };
    const store = asEnquiryStore(client as never);
    const [messages, leads, activity] = await Promise.all([
      store.listMessages(BIZ_A, [ENQ_1]),
      store.listLeads(BIZ_A, [ENQ_1]),
      store.listActivity(BIZ_A, [ENQ_1]),
    ]);
    assert.equal((messages.data as unknown[]).length, 501);
    assert.equal((leads.data as unknown[]).length, 201);
    assert.equal((activity.data as unknown[]).length, 125);
    assert.deepEqual(ranges.enquiry_messages, ["0-499", "500-999"]);
    assert.deepEqual(ranges.leads, ["0-199", "200-399"]);
    assert.deepEqual(ranges.enquiry_activity, ["0-499"]);
  });

  it("routes each operation to the function that enforces it", async () => {
    const calls: { label: string; args: unknown }[] = [];
    const client = {
      from(table: string) {
        const query = {
          select() {
            return query;
          },
          eq(column: string, value: string) {
            calls.push({ label: `${table}:${column}=${value}`, args: null });
            return query;
          },
          order() {
            return query;
          },
          in() {
            return query;
          },
          range(from: number, to: number) {
            calls.push({ label: `${table}:range=${from}-${to}`, args: null });
            return { data: [], error: null, count: 0 };
          },
          then(resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) {
            return Promise.resolve({ data: [], error: null, count: 0 }).then(resolve, reject);
          },
        };
        return query;
      },
      async rpc(name: string, args: Record<string, unknown>) {
        calls.push({ label: name, args });
        return { data: [], error: null };
      },
    };

    const store = asEnquiryStore(client as never);
    await store.listEnquiries(BIZ_A, { page: 1, pageSize: 50, status: null });
    await store.reply(ENQ_1, "A reply.");
    await store.setEnquiryStatus(ENQ_1, "closed");
    await store.setLeadStatus(LEAD_1, "converted");
    await store.submit({
      businessHandle: "bloom-boutique",
      subject: "Price",
      message: "How much?",
      contactName: "",
      contactEmail: "priya@example.com",
      contactPhone: "",
      productId: null,
      source: "public_form",
    });

    assert.equal(calls[0]?.label, `enquiries:business_id=${BIZ_A}`);
    assert.equal(calls[1]?.label, "enquiries:range=0-49");
    assert.deepEqual(calls[2]?.args, { p_enquiry_id: ENQ_1, p_body: "A reply." });
    assert.deepEqual(calls[3]?.args, { p_enquiry_id: ENQ_1, p_status: "closed" });
    assert.deepEqual(calls[4]?.args, { p_lead_id: LEAD_1, p_status: "converted" });
    assert.deepEqual(calls[5]?.args, {
      p_business_handle: "bloom-boutique",
      p_subject: "Price",
      p_message: "How much?",
      p_contact_name: "",
      p_contact_email: "priya@example.com",
      p_contact_phone: "",
      p_product_id: null,
      p_source: "public_form",
    });
  });
});

/* ------------------------------------------------------------------ */
/* 9. Migration and privileges                                        */
/* ------------------------------------------------------------------ */

const MIGRATION = "supabase/migrations/20261121120000_enquiry_pipeline.sql";

describe("enquiry migration", () => {
  it("is one ordered file with a matching pgTAP suite", () => {
    assert.equal(exists(MIGRATION), true);
    assert.equal(exists("supabase/tests/007_enquiry_pipeline.test.sql"), true);
    const files = fs
      .readdirSync(path.join(REPO_ROOT, "supabase/migrations"))
      .filter((name) => /^\d{14}_/.test(name))
      .sort();
    // M10.5 adds the financial ledger as the file immediately after this one.
    // History is only ever appended to, so the two stay in this order.
    assert.deepEqual(files.slice(-2), [
      path.basename(MIGRATION),
      "20261122120000_financial_records.sql",
    ]);
  });

  it("creates the five business-scoped tables and one shared enum", () => {
    const sql = readSource(MIGRATION);
    for (const table of [
      "business_customers",
      "enquiries",
      "enquiry_messages",
      "leads",
      "enquiry_activity",
    ]) {
      assert.match(sql, new RegExp(`create table if not exists public\\.${table}`));
      assert.match(sql, new RegExp(`alter table public\\.${table} enable row level security`));
      // FORCE RLS would apply to the table owner too, which the public
      // submission function needs in order to write at all.
      assert.doesNotMatch(sql, new RegExp(`alter table public\\.${table} force row level security`));
      assert.match(sql, new RegExp(`revoke all on table public\\.${table} from anon, authenticated`));
    }
    assert.match(sql, /create type public\.pipeline_status as enum \('new', 'in_progress', 'converted', 'closed'\)/);
  });

  it("reuses the catalogue instead of duplicating product or customer rows", () => {
    const sql = readSource(MIGRATION);
    assert.match(
      sql,
      /product_id uuid references public\.business_products \(id\) on delete set null/,
    );
    assert.match(sql, /customer_id uuid not null references public\.business_customers \(id\)/);
    assert.match(sql, /enquiry_id uuid not null references public\.enquiries \(id\)/);
    assert.match(sql, /constraint leads_enquiry_unique unique \(enquiry_id\)/);
    assert.match(
      sql,
      /create unique index if not exists business_customers_business_email_key\s+on public\.business_customers \(business_id, lower\(contact_email\)\)/,
    );
    assert.doesNotMatch(sql, /create table if not exists public\.products/);
    assert.doesNotMatch(sql, /create table if not exists public\.customers\b/);
  });

  it("stores money as integer minor units and nothing as a float", () => {
    const sql = readSource(MIGRATION);
    assert.match(sql, /value_minor_units bigint not null default 0/);
    assert.match(sql, /value_minor_units >= 0 and value_minor_units <= 100000000000/);
    assert.doesNotMatch(sql, /\b(numeric|double precision)\b/i);
    assert.match(sql, /Integer minor units \(e\.g\. paise\)\. Never a floating-point amount\./);
  });

  it("grants only the columns each role needs and no delete anywhere", () => {
    const sql = readSource(MIGRATION);
    assert.match(sql, /grant select on public\.enquiries to authenticated/);
    assert.match(sql, /grant update \(status, first_response_at, closed_at\)\s+on public\.enquiries to authenticated/);
    assert.match(sql, /grant insert \(id, business_id, actor_user_id, kind, subject_type, subject_id, detail\)\s+on public\.enquiry_activity to authenticated/);
    assert.match(sql, /grant update \(status, converted_at\)\s+on public\.leads to authenticated/);
    assert.doesNotMatch(sql, /grant delete/i);
    assert.doesNotMatch(sql, /\bfor delete\b/i);
    assert.doesNotMatch(sql, /grant insert on public\.enquiries to (anon|authenticated)/);
    assert.doesNotMatch(sql, /grant insert .*business_customers/i);
    assert.doesNotMatch(sql, /service_role/i);
    // No policy may open these tables to anon.
    assert.doesNotMatch(sql, /to anon[\s\S]{0,120}using \(true\)/);
    assert.doesNotMatch(sql, /using \(true\)/);
  });

  it("scopes every policy to membership or staff", () => {
    const sql = readSource(MIGRATION);
    assert.match(sql, /create or replace function public\.is_business_staff/);
    assert.match(sql, /enquiries_select_member[\s\S]{0,200}is_business_member\(business_id\)/);
    assert.match(sql, /enquiry_messages_insert_staff[\s\S]{0,220}is_business_staff\(business_id\)/);
    assert.match(sql, /leads_update_staff[\s\S]{0,220}is_business_staff\(business_id\)/);
    assert.match(sql, /create policy/);
  });

  it("keeps writes as the caller so RLS stays the enforcement point", () => {
    const sql = readSource(MIGRATION);
    for (const fn of ["reply_to_enquiry", "update_enquiry_status", "update_lead_status"]) {
      assert.match(
        sql,
        new RegExp(`create or replace function public\\.${fn}[\\s\\S]{0,400}security invoker`),
      );
    }
    assert.doesNotMatch(sql, /create or replace function public\.reply_to_enquiry[\s\S]{0,400}security definer/);
  });

  it("makes the public submission the single, narrow definer exception", () => {
    const sql = readSource(MIGRATION);
    assert.match(
      sql,
      /create or replace function public\.submit_enquiry\([\s\S]{0,700}security definer/,
    );
    assert.match(
      sql,
      /grant execute on function public\.submit_enquiry\([^)]*\)\s+to anon, authenticated/,
    );
    assert.match(
      sql,
      /revoke all on function public\.submit_enquiry\([^)]*\)\s+from public, anon, authenticated/,
    );
    // anon is granted execute on exactly one function: nothing else widens it.
    const anonGrants = sql.match(/grant execute on function[\s\S]{0,200}?\bto anon\b/g) ?? [];
    assert.equal(anonGrants.length, 1);
    assert.match(sql, /return query select v_enquiry\.id, v_enquiry\.status::text/);
  });

  it("enforces the abuse limits inside the database", () => {
    const sql = readSource(MIGRATION);
    assert.match(sql, /enquiry_rate_limited/);
    assert.match(sql, /duplicate_enquiry/);
    assert.match(sql, /interval '10 minutes'/);
    assert.match(sql, /enquiry_business_closed/);
    assert.match(sql, /enquiry_product_not_found/);
  });

  it("never converts on a reply and always records meaningful changes", () => {
    const sql = readSource(MIGRATION);
    const replyBody = sql.slice(
      sql.indexOf("create or replace function public.reply_to_enquiry"),
      sql.indexOf("create or replace function public.update_enquiry_status"),
    );
    assert.match(replyBody, /if v_enquiry\.status = 'new' then/);
    assert.match(replyBody, /set status = 'in_progress'/);
    // The only mention of conversion is the refusal: a reply never converts.
    assert.match(
      replyBody,
      /if v_enquiry\.status in \('closed', 'converted'\) then\s+raise exception 'enquiry_not_open'/,
    );
    assert.doesNotMatch(replyBody, /set status = 'converted'/);
    assert.match(replyBody, /insert into public\.leads/);
    assert.match(replyBody, /'lead_created'/);
    assert.match(replyBody, /'reply_recorded'/);
    assert.match(replyBody, /coalesce\(p\.price_minor_units, 0\)/);
    assert.match(sql, /'enquiry_status_changed'/);
    assert.match(sql, /format\('%s -> %s', v_previous, v_next\)/);
    assert.match(sql, /recorded_internally boolean not null default true/);
  });

  it("adds a customer to the business, not to a second customer store", () => {
    const sql = readSource(MIGRATION);
    assert.match(
      sql,
      /insert into public\.business_customers[\s\S]{0,320}on conflict \(business_id, lower\(contact_email\)\)\s+do update/,
    );
  });
});

/* ------------------------------------------------------------------ */
/* 10. pgTAP suite                                                    */
/* ------------------------------------------------------------------ */

describe("enquiry pgTAP suite", () => {
  const SUITE = "supabase/tests/007_enquiry_pipeline.test.sql";

  it("runs inside one rolled-back transaction", () => {
    const sql = readSource(SUITE);
    assert.match(sql, /create extension if not exists pgtap with schema extensions/);
    assert.match(sql, /set local search_path = public, extensions/);
    assert.match(sql, /select plan\(\d+\);/);
    assert.match(sql, /select \* from finish\(\);/);
    assert.match(sql, /^rollback;$/m);
  });

  it("proves the isolation and permission cases the brief asks for", () => {
    const sql = readSource(SUITE);
    assert.match(sql, /set local role authenticated/);
    assert.match(sql, /reset role/);
    assert.match(sql, /has_table_privilege/);
    assert.match(sql, /has_column_privilege/);
    assert.match(sql, /has_function_privilege/);
    assert.match(sql, /pg_policies/);
    assert.match(sql, /not has_table_privilege\('anon'/);
    // Another business's records must come back as zero rows, not as an error.
    assert.match(sql, /authenticate_as\('b222/);
    assert.match(sql, /another business owner cannot see these enquiries/);
    assert.match(sql, /another business owner cannot read this conversation history/);
    assert.match(sql, /select count\(\*\)::int from public\.enquiries e/);
    assert.match(sql, /enquiry_rate_limited/);
    assert.match(sql, /duplicate_reply/);
    assert.match(sql, /invalid_status_transition/);
    assert.match(sql, /throws_ok/);
  });

  it("covers each documented pipeline behaviour", () => {
    const sql = readSource(SUITE);
    for (const label of [
      "submit_enquiry",
      "reply_to_enquiry",
      "update_enquiry_status",
      "update_lead_status",
      "business_customers",
      "enquiry_activity",
    ]) {
      assert.ok(sql.includes(label), `${label} is not exercised`);
    }
    assert.equal((sql.match(/select plan\(/g) ?? []).length, 1);
  });
});

/* ------------------------------------------------------------------ */
/* 11. Screens                                                        */
/* ------------------------------------------------------------------ */

const PANEL = "src/app/components/enquiries/EnquiryPipelinePanel.tsx";
const COMPOSER = "src/app/components/enquiries/EnquiryComposer.tsx";
const LIVE = "src/app/components/enquiries/LiveEnquiriesSection.tsx";

describe("enquiry screens", () => {
  it("mounts exactly five enquiry routes", () => {
    for (const route of [
      "src/app/api/businesses/[businessId]/enquiries/route.ts",
      "src/app/api/enquiries/route.ts",
      "src/app/api/enquiries/[enquiryId]/reply/route.ts",
      "src/app/api/enquiries/[enquiryId]/status/route.ts",
      "src/app/api/leads/[leadId]/status/route.ts",
    ]) {
      assert.equal(exists(route), true, route);
      const source = readSource(route);
      assert.match(source, /export const dynamic = "force-dynamic"/);
      assert.match(source, /createSupabaseServerClient/);
      assert.doesNotMatch(source, /createServerClient|createClient\(\)/);
    }
  });

  it("reads the pipeline and writes through the documented endpoints", () => {
    const source = readSource(PANEL);
    assert.match(source, /fetch\(`\/api\/businesses\/\$\{businessId\}\/enquiries\?\$\{query\}`/);
    assert.match(source, /fetch\(`\/api\/enquiries\/\$\{thread\.enquiry\.id\}\/reply`/);
    assert.match(source, /method: "POST"/);
    assert.match(source, /fetch\(`\/api\/enquiries\/\$\{enquiry\.id\}\/status`/);
    assert.match(source, /method: "PATCH"/);
    assert.match(source, /fetch\(`\/api\/leads\/\$\{lead\.id\}\/status`/);
    assert.match(source, /credentials: "same-origin"/);
    assert.match(source, /cache: "no-store"/);
  });

  it("pages and filters on the server without calling a partial list complete", () => {
    const source = readSource(PANEL);
    assert.match(source, /URLSearchParams\(\{ page: String\(page\), pageSize: "50" \}\)/);
    assert.match(source, /query\.set\("status", targetFilter\)/);
    assert.match(source, /aria-label="Enquiry pages"/);
    assert.match(source, /Showing \$\{\(state\.page - 1\) \* state\.pageSize \+ 1\}/);
    assert.match(source, /Lead pipeline — this page/);
    assert.match(source, /All \{thread\.messages\.length\} message/);
    assert.match(source, /Activity — full history/);
    assert.doesNotMatch(source, /state\.threads\.filter\(\(thread\) => thread\.enquiry\.status === filter\)/);
  });

  it("shows loading, empty, error and success states", () => {
    const source = readSource(PANEL);
    assert.match(source, /status: "loading"/);
    assert.match(source, /status: "unavailable"/);
    assert.match(source, /aria-busy="true"/);
    assert.match(source, /No enquiries yet/);
    assert.match(source, /No enquiries on this page/);
    assert.match(source, /role="alert"/);
    assert.match(source, /role="status"/);
    assert.match(source, /Try again/);
  });

  it("labels the four stages and refuses to imply a send", () => {
    const source = readSource(PANEL);
    assert.match(source, /new: "New"/);
    assert.match(source, /in_progress: "In progress"/);
    assert.match(source, /converted: "Converted"/);
    assert.match(source, /closed: "Closed"/);
    assert.match(source, /Recorded in BizConnect only/);
    assert.match(source, /DRAFT_ENGINE_LABEL/);
    assert.doesNotMatch(source, /Reply sent/);
    assert.doesNotMatch(source, /message was sent/);
    assert.doesNotMatch(source, /WhatsApp|Instagram DM/);
  });

  it("makes the lead pipeline visible without a second inbox", () => {
    const panel = readSource(PANEL);
    assert.match(panel, /LeadPipelineStrip/);
    assert.match(panel, /A lead opens when the first reply is recorded/);

    const inbox = readSource("src/app/components/views/InboxView.tsx");
    assert.match(inbox, /InboxSourceSwitch/);
    assert.match(inbox, /LiveEnquiriesSection/);
    assert.match(inbox, /Demo workspace/);
    assert.match(inbox, /Live business/);
    assert.equal(
      (inbox.match(/export function InboxView/g) ?? []).length,
      1,
      "the Inbox must stay a single surface",
    );
  });

  it("degrades honestly when there is no account or no configuration", () => {
    const live = readSource(LIVE);
    assert.match(live, /authMode !== "supabase"/);
    assert.match(live, /AUTH_MODE=supabase/);
    assert.match(live, /Sign in to see stored enquiries/);
    assert.match(live, /You do not own a business yet/);
    assert.match(live, /key=\{selected\.id\}/);
    assert.match(live, /EnquiryPipelinePanel/);
    // Nothing is invented to fill an empty or unreachable pipeline: this screen
    // never reaches into the seeded demo workspace state.
    assert.doesNotMatch(live, /useWorkspace|WorkspaceProvider|buildSeed|demoEnquiries/);
  });

  it("sends the customer form to the session-free route only", () => {
    const composer = readSource(COMPOSER);
    assert.match(composer, /fetch\("\/api\/enquiries"/);
    assert.match(composer, /method: "POST"/);
    assert.match(composer, /validateEnquirySubmission/);
    assert.match(composer, /businessHandle/);
    assert.match(composer, /source: "business_page"/);
    assert.match(composer, /reference/i);
    // The browser chooses nothing about tenancy or lifecycle: only the handle,
    // the text, the contact and an optional item id leave the form.
    assert.match(composer, /body: JSON\.stringify\(validation\.value\)/);
    assert.doesNotMatch(composer, /body: JSON\.stringify\(\{[\s\S]{0,200}(businessId|status|owner)/);
    assert.doesNotMatch(composer, /\/api\/businesses\/\$\{businessId\}\/enquiries/);
    assert.match(composer, /Nothing was emailed or messaged to anyone/);
  });

  it("reaches the composer from the business screen through its handle", () => {
    const view = readSource("src/app/components/views/BusinessView.tsx");
    assert.match(view, /\{ id: "enquiries", label: "Enquiries" \}/);
    assert.match(view, /EnquiryComposer/);
    assert.match(view, /businessHandle=\{business\.handle\}/);
    assert.match(view, /No enquiry address yet/);
  });

  it("keeps the assistant free of invented facts", () => {
    const drafting = readSource("src/lib/enquiries/drafting.ts");
    assert.match(drafting, /import \{ detectIntent \} from "\.\.\/ai\/intent"/);
    assert.match(drafting, /UNANSWERABLE_TOPICS/);
    assert.doesNotMatch(drafting, /fetch\(|await /);
    assert.doesNotMatch(drafting, /generateDeterministicReply/);
    // Prices come from stored minor units, formatted with string arithmetic.
    assert.match(drafting, /formatMinorUnits\(item\.priceMinorUnits, item\.currency\)/);
  });
});

/* ------------------------------------------------------------------ */
/* 12. No regression against the demo workspace                       */
/* ------------------------------------------------------------------ */

describe("enquiry pipeline coexistence", () => {
  it("leaves the seeded demo CRM wording and routes untouched", () => {
    const leads = readSource("src/app/components/views/LeadsView.tsx");
    assert.match(leads, /WorkspaceTabs/);
    const storage = readSource("src/lib/workspace/storage.ts");
    assert.match(storage, /bizconnect\.workspace\.v/);
    const agents = readSource("src/lib/domain/types.ts");
    assert.match(agents, /Recorded in BizConnect only/);
  });

  it("does not add a dependency or change the test script", () => {
    const packageJson = JSON.parse(readSource("package.json")) as Record<string, any>;
    assert.match(packageJson.scripts.test, /node --test/);
    assert.deepEqual(Object.keys(packageJson.dependencies).sort(), [
      "@supabase/ssr",
      "@supabase/supabase-js",
      "clsx",
      "framer-motion",
      "lucide-react",
      "next",
      "react",
      "react-dom",
      "tailwind-merge",
    ]);
    assert.doesNotMatch(
      JSON.stringify(packageJson).toLowerCase(),
      /supabase-js-mock|pg-tap|jest|vitest|playwright|puppeteer/,
    );
  });
});
