/**
 * M10.4 — enquiry and lead-pipeline input rules.
 *
 * These limits mirror the migration (20261121120000_enquiry_pipeline.sql)
 * exactly: the database is the authority and re-checks everything, so a client
 * that skips this module still cannot write an invalid row. Validating first is
 * what turns a database error code into a field-level message the form can
 * show.
 *
 * The status vocabulary is shared by enquiries and leads on purpose — one
 * ladder, four states, no second meaning for "closed".
 */

import { isUuid, normaliseBusinessText } from "../businesses/validation";

/** The four lifecycle states the milestone defines. */
export const PIPELINE_STATUSES = ["new", "in_progress", "converted", "closed"] as const;
export type PipelineStatus = (typeof PIPELINE_STATUSES)[number];

export const PIPELINE_STATUS_LABELS: Record<PipelineStatus, string> = {
  new: "New",
  in_progress: "In progress",
  converted: "Converted",
  closed: "Closed",
};

/** Where an enquiry came from; matches the database CHECK list. */
export const ENQUIRY_SOURCES = [
  "public_form",
  "marketplace",
  "catalogue",
  "business_page",
] as const;
export type EnquirySource = (typeof ENQUIRY_SOURCES)[number];

export const ENQUIRY_SOURCE_LABELS: Record<EnquirySource, string> = {
  public_form: "Enquiry form",
  marketplace: "Marketplace",
  catalogue: "Catalogue",
  business_page: "Business page",
};

export const SUBJECT_MIN_LENGTH = 2;
export const SUBJECT_MAX_LENGTH = 140;
export const MESSAGE_MIN_LENGTH = 4;
export const MESSAGE_MAX_LENGTH = 4_000;
export const REPLY_MIN_LENGTH = 1;
export const REPLY_MAX_LENGTH = 4_000;
export const CONTACT_NAME_MAX_LENGTH = 120;
export const CONTACT_PHONE_MAX_LENGTH = 20;
export const BUSINESS_HANDLE_MIN_LENGTH = 2;
export const BUSINESS_HANDLE_MAX_LENGTH = 50;

/** The database refuses more than three enquiries per address per window. */
export const ENQUIRY_RATE_WINDOW_MINUTES = 10;
export const ENQUIRY_LIMIT_PER_WINDOW = 3;

export const ENQUIRY_BODY_LIMIT_BYTES = 8_192;
export const REPLY_BODY_LIMIT_BYTES = 8_192;
export const STATUS_BODY_LIMIT_BYTES = 512;

export const DEFAULT_ENQUIRY_PAGE_SIZE = 50;
export const MAX_ENQUIRY_PAGE_SIZE = 100;

export interface EnquiryListOptions {
  page: number;
  pageSize: number;
  status: PipelineStatus | null;
}

export type EnquiryListQueryResult =
  | { ok: true; value: EnquiryListOptions }
  | { ok: false; message: string };

function positiveInteger(value: string | null, fallback: number): number | null {
  if (value === null) return fallback;
  if (!/^[1-9]\d*$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

/** Parses the public list controls without letting an offset overflow. */
export function parseEnquiryListQuery(search: string): EnquiryListQueryResult {
  const query = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const page = positiveInteger(query.get("page"), 1);
  const pageSize = positiveInteger(query.get("pageSize"), DEFAULT_ENQUIRY_PAGE_SIZE);
  if (page === null || pageSize === null || pageSize > MAX_ENQUIRY_PAGE_SIZE) {
    return {
      ok: false,
      message: `Use a positive page number and a pageSize between 1 and ${MAX_ENQUIRY_PAGE_SIZE}.`,
    };
  }
  if (!Number.isSafeInteger((page - 1) * pageSize)) {
    return { ok: false, message: "That page number is too large." };
  }

  const statusValue = query.get("status");
  if (statusValue === null || statusValue === "" || statusValue === "all") {
    return { ok: true, value: { page, pageSize, status: null } };
  }
  if (!isPipelineStatus(statusValue)) {
    return { ok: false, message: "Choose a known enquiry stage." };
  }
  return { ok: true, value: { page, pageSize, status: statusValue } };
}

/** Mirrors `contact_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'`. */
export const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
/** Mirrors the customer phone CHECK, which allows an empty value. */
export const PHONE_PATTERN = /^$|^[+0-9 ()\-.]{6,20}$/;
/** Mirrors `business_profiles.handle`. */
export const HANDLE_PATTERN = /^[a-z0-9][a-z0-9._-]{1,49}$/;

export const SUBMIT_ENQUIRY_FIELDS = [
  "businessHandle",
  "subject",
  "message",
  "contactName",
  "contactEmail",
  "contactPhone",
  "productId",
  "source",
] as const;

export const REPLY_FIELDS = ["body"] as const;
export const STATUS_FIELDS = ["status"] as const;

export interface EnquiryFieldError {
  field: string;
  message: string;
}

export interface EnquirySubmission {
  businessHandle: string;
  subject: string;
  message: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  productId: string | null;
  source: EnquirySource;
}

export type EnquiryInputValidation =
  | { ok: true; value: EnquirySubmission }
  | {
      ok: false;
      code: "invalid_input" | "unsupported_field";
      message: string;
      errors: EnquiryFieldError[];
    };

export type ReplyValidation =
  | { ok: true; value: { body: string } }
  | {
      ok: false;
      code: "invalid_input" | "unsupported_field";
      message: string;
      errors: EnquiryFieldError[];
    };

export type StatusValidation =
  | { ok: true; value: { status: PipelineStatus } }
  | {
      ok: false;
      code: "invalid_input" | "unsupported_field";
      message: string;
      errors: EnquiryFieldError[];
    };

function asRecord(input: unknown): Record<string, unknown> | null {
  if (input === null || typeof input !== "object" || Array.isArray(input)) return null;
  return input as Record<string, unknown>;
}

type FieldResult = { ok: true; value: string } | { ok: false; error: string };

/** Collapses runs of whitespace, as `btrim(regexp_replace(..., '\s+', ' '))` does. */
export function normaliseEnquiryText(value: unknown): string {
  return normaliseBusinessText(typeof value === "string" ? value : String(value ?? ""));
}

export function isBusinessHandle(value: unknown): value is string {
  return typeof value === "string" && HANDLE_PATTERN.test(value);
}

export function isEnquiryId(value: unknown): value is string {
  return isUuid(value);
}

export function isLeadId(value: unknown): value is string {
  return isUuid(value);
}

export function isPipelineStatus(value: unknown): value is PipelineStatus {
  return typeof value === "string" && (PIPELINE_STATUSES as readonly string[]).includes(value);
}

export function normalisePipelineStatus(value: unknown): PipelineStatus | null {
  if (typeof value !== "string") return null;
  const candidate = value.trim().toLowerCase().replace(/[\s-]+/g, "_");
  return isPipelineStatus(candidate) ? candidate : null;
}

export function validateEnquirySubject(value: unknown): FieldResult {
  const normalised = normaliseEnquiryText(value);
  if (normalised.length === 0) return { ok: false, error: "Say what the enquiry is about." };
  if (normalised.length < SUBJECT_MIN_LENGTH) {
    return { ok: false, error: `Use at least ${SUBJECT_MIN_LENGTH} characters.` };
  }
  if (normalised.length > SUBJECT_MAX_LENGTH) {
    return { ok: false, error: `Use ${SUBJECT_MAX_LENGTH} characters or fewer.` };
  }
  return { ok: true, value: normalised };
}

export function validateEnquiryMessage(value: unknown): FieldResult {
  const normalised = normaliseEnquiryText(value);
  if (normalised.length === 0) return { ok: false, error: "Write your question." };
  if (normalised.length < MESSAGE_MIN_LENGTH) {
    return { ok: false, error: `Add a little more detail (${MESSAGE_MIN_LENGTH} characters or more).` };
  }
  if (normalised.length > MESSAGE_MAX_LENGTH) {
    return { ok: false, error: `Use ${MESSAGE_MAX_LENGTH} characters or fewer.` };
  }
  return { ok: true, value: normalised };
}

export function validateReplyBody(value: unknown): FieldResult {
  // Newlines are kept in a reply: the database collapses them into single
  // spaces when it stores the row.
  const normalised = typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
  if (normalised.length === 0) return { ok: false, error: "Write the reply before recording it." };
  if (normalised.length < REPLY_MIN_LENGTH) {
    return { ok: false, error: `Use at least ${REPLY_MIN_LENGTH} characters.` };
  }
  if (normalised.length > REPLY_MAX_LENGTH) {
    return { ok: false, error: `Use ${REPLY_MAX_LENGTH} characters or fewer.` };
  }
  return { ok: true, value: normalised };
}

export function validateContactEmail(value: unknown): FieldResult {
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (email.length === 0) return { ok: false, error: "Enter an email so the business can reply." };
  if (email.length > 254) return { ok: false, error: "That email address is too long." };
  if (!EMAIL_PATTERN.test(email)) return { ok: false, error: "Enter a valid email address." };
  return { ok: true, value: email };
}

export function validateContactName(value: unknown): FieldResult {
  const normalised = normaliseEnquiryText(value ?? "");
  if (normalised.length > CONTACT_NAME_MAX_LENGTH) {
    return { ok: false, error: `Use ${CONTACT_NAME_MAX_LENGTH} characters or fewer.` };
  }
  return { ok: true, value: normalised };
}

export function validateContactPhone(value: unknown): FieldResult {
  const phone = typeof value === "string" ? value.trim() : "";
  if (phone.length > CONTACT_PHONE_MAX_LENGTH) {
    return { ok: false, error: `Use ${CONTACT_PHONE_MAX_LENGTH} characters or fewer.` };
  }
  if (phone.length > 0 && !PHONE_PATTERN.test(phone)) {
    return { ok: false, error: "Enter a phone number using digits, spaces or + only." };
  }
  return { ok: true, value: phone };
}

function unsupported(keys: string[]): EnquiryInputValidation {
  return {
    ok: false,
    code: "unsupported_field",
    message: keys.length === 1
      ? `"${keys[0]}" is not a field this form can send.`
      : `These fields are not accepted: ${keys.join(", ")}.`,
    errors: keys.map((field) => ({ field, message: "This field cannot be sent." })),
  };
}

/**
 * Validates a customer enquiry submission.
 *
 * Nothing here can choose a business id, a status, an owner or a price: the
 * handle is the only tenancy input, and the database resolves it to a business
 * that is active before writing anything.
 */
export function validateEnquirySubmission(input: unknown): EnquiryInputValidation {
  const record = asRecord(input);
  if (!record) {
    return {
      ok: false,
      code: "invalid_input",
      message: "Send a JSON object with the enquiry details.",
      errors: [],
    };
  }

  const unknownKeys = Object.keys(record).filter(
    (key) => !(SUBMIT_ENQUIRY_FIELDS as readonly string[]).includes(key),
  );
  if (unknownKeys.length > 0) return unsupported(unknownKeys);

  const errors: EnquiryFieldError[] = [];

  const handle =
    typeof record.businessHandle === "string"
      ? record.businessHandle.trim().toLowerCase()
      : "";
  if (handle.length === 0) {
    errors.push({ field: "businessHandle", message: "Choose the business to ask." });
  } else if (handle.length < BUSINESS_HANDLE_MIN_LENGTH || handle.length > BUSINESS_HANDLE_MAX_LENGTH) {
    errors.push({ field: "businessHandle", message: "That business name is not usable." });
  } else if (!HANDLE_PATTERN.test(handle)) {
    errors.push({
      field: "businessHandle",
      message: "Use letters, numbers, dots, dashes or underscores only.",
    });
  }

  const subject = validateEnquirySubject(record.subject);
  if (!subject.ok) errors.push({ field: "subject", message: subject.error });

  const message = validateEnquiryMessage(record.message);
  if (!message.ok) errors.push({ field: "message", message: message.error });

  const contactName = validateContactName(record.contactName);
  if (!contactName.ok) errors.push({ field: "contactName", message: contactName.error });

  const contactEmail = validateContactEmail(record.contactEmail);
  if (!contactEmail.ok) errors.push({ field: "contactEmail", message: contactEmail.error });

  const contactPhone = validateContactPhone(record.contactPhone);
  if (!contactPhone.ok) errors.push({ field: "contactPhone", message: contactPhone.error });

  let productId: string | null = null;
  if (record.productId !== undefined && record.productId !== null && record.productId !== "") {
    if (isEnquiryId(record.productId)) {
      productId = record.productId;
    } else {
      errors.push({ field: "productId", message: "That item could not be recognised." });
    }
  }

  let source: EnquirySource = "public_form";
  if (record.source !== undefined && record.source !== null && record.source !== "") {
    const candidate =
      typeof record.source === "string" ? record.source.trim().toLowerCase() : "";
    if ((ENQUIRY_SOURCES as readonly string[]).includes(candidate)) {
      source = candidate as EnquirySource;
    } else {
      errors.push({ field: "source", message: "Choose a known enquiry source." });
    }
  }

  if (
    errors.length > 0 ||
    !subject.ok ||
    !message.ok ||
    !contactEmail.ok ||
    !contactName.ok ||
    !contactPhone.ok
  ) {
    return {
      ok: false,
      code: "invalid_input",
      message: errors[0]?.message ?? "Check the highlighted fields.",
      errors,
    };
  }

  return {
    ok: true,
    value: {
      businessHandle: handle,
      subject: subject.value,
      message: message.value,
      contactName: contactName.value,
      contactEmail: contactEmail.value,
      contactPhone: contactPhone.value,
      productId,
      source,
    },
  };
}

/** Validates the single field a reply request may carry. */
export function validateReplyInput(input: unknown): ReplyValidation {
  const record = asRecord(input);
  if (!record) {
    return {
      ok: false,
      code: "invalid_input",
      message: "Send a JSON object with the reply body.",
      errors: [],
    };
  }

  const unknownKeys = Object.keys(record).filter(
    (key) => !(REPLY_FIELDS as readonly string[]).includes(key),
  );
  if (unknownKeys.length > 0) {
    return {
      ok: false,
      code: "unsupported_field",
      message: "Only the reply body can be sent.",
      errors: unknownKeys.map((field) => ({ field, message: "This field cannot be sent." })),
    };
  }

  const body = validateReplyBody(record.body);
  if (!body.ok) {
    return {
      ok: false,
      code: "invalid_input",
      message: body.error,
      errors: [{ field: "body", message: body.error }],
    };
  }

  return { ok: true, value: { body: body.value } };
}

/** Validates a status change request for an enquiry or a lead. */
export function validateStatusInput(input: unknown): StatusValidation {
  const record = asRecord(input);
  if (!record) {
    return {
      ok: false,
      code: "invalid_input",
      message: "Send a JSON object with the new status.",
      errors: [],
    };
  }

  const unknownKeys = Object.keys(record).filter(
    (key) => !(STATUS_FIELDS as readonly string[]).includes(key),
  );
  if (unknownKeys.length > 0) {
    return {
      ok: false,
      code: "unsupported_field",
      message: "Only the status can be sent.",
      errors: unknownKeys.map((field) => ({ field, message: "This field cannot be sent." })),
    };
  }

  const status = normalisePipelineStatus(record.status);
  if (!status) {
    return {
      ok: false,
      code: "invalid_input",
      message: `Choose one of: ${PIPELINE_STATUSES.map((s) => PIPELINE_STATUS_LABELS[s]).join(", ")}.`,
      errors: [{ field: "status", message: "That is not a pipeline status." }],
    };
  }

  return { ok: true, value: { status } };
}
