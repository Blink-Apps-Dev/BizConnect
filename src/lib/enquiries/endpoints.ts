/**
 * M10.4 — route handlers for the enquiry pipeline.
 *
 *   GET   /api/businesses/[businessId]/enquiries
 *   POST  /api/enquiries/[enquiryId]/reply
 *   PATCH /api/enquiries/[enquiryId]/status
 *   PATCH /api/leads/[leadId]/status
 *   POST  /api/enquiries           (public: no session required)
 *
 * Plain `Request`/`Response` with the store injected, so every branch runs in
 * tests against a fake client. Identity for the owner-side handlers always
 * comes from `getVerifiedUser()`; the ids in the path are lookup keys and the
 * database decides whether the caller may touch them. The public handler has no
 * session by design — that is why it accepts only an enquiry body and can only
 * reach the one function that files it.
 */

import { inspectSupabaseConfig, type EnvLike } from "../supabase/config";
import {
  readJsonBody,
  requireJsonContentType,
  requireMethod,
  requireSameOrigin,
  type GuardFailure,
} from "../auth/request";
import {
  apiError,
  AUTH_UNAVAILABLE_MESSAGE,
  jsonResponse,
  UNAUTHENTICATED_MESSAGE,
} from "../auth/responses";
import { getVerifiedUser, type AuthClient } from "../auth/service";
import { isUuid } from "../businesses/validation";
import {
  changeEnquiryStatus,
  changeLeadStatus,
  loadPipeline,
  replyToEnquiry,
  submitEnquiry,
  type EnquiryStore,
} from "./service";
import {
  ENQUIRY_BODY_LIMIT_BYTES,
  REPLY_BODY_LIMIT_BYTES,
  STATUS_BODY_LIMIT_BYTES,
  parseEnquiryListQuery,
} from "./validation";

export interface EnquiryEndpointDeps {
  env: EnvLike;
  createClient: () => Promise<{ auth: AuthClient; enquiries: EnquiryStore }>;
}

export const ENQUIRY_LOAD_UNAVAILABLE_MESSAGE =
  "This business's enquiries could not be loaded. Please try again.";
export const ENQUIRY_WRITE_UNAVAILABLE_MESSAGE =
  "That change could not be saved. Please try again.";
export const ENQUIRY_NOT_PERMITTED_MESSAGE =
  "Only an owner, admin or agent of this business can reply or change a status.";
export const ENQUIRY_NOT_FOUND_MESSAGE =
  "That enquiry could not be found on your business.";
export const LEAD_NOT_FOUND_MESSAGE =
  "That lead could not be found on your business.";
export const REPLY_DUPLICATE_MESSAGE =
  "That reply has already been recorded for this enquiry.";
export const ENQUIRY_NOT_OPEN_MESSAGE =
  "This enquiry is converted or closed, so no further reply is needed.";
export const TRANSITION_BLOCKED_MESSAGE =
  "That status change is not allowed. The pipeline moves forward, and a closed enquiry can be reopened.";
export const PIPELINE_NOT_CONFIGURED_MESSAGE =
  "Enquiries are not enabled for this deployment.";
export const PUBLIC_ENQUIRY_UNAVAILABLE_MESSAGE =
  "Your enquiry could not be sent. Please try again.";
export const BUSINESS_HANDLE_NOT_FOUND_MESSAGE =
  "We could not find that business.";
export const BUSINESS_NOT_ACCEPTING_MESSAGE =
  "This business is not taking enquiries right now.";
export const ENQUIRY_PRODUCT_NOT_FOUND_MESSAGE =
  "That item is no longer listed by this business.";
export const ENQUIRY_RATE_LIMITED_MESSAGE =
  "You have sent several enquiries just now. Please try again in a few minutes.";
export const ENQUIRY_DUPLICATE_SUBMISSION_MESSAGE =
  "That question has already been sent. Please wait a few minutes before sending it again.";

export const ENQUIRY_LIST_METHODS = ["GET"];
export const ENQUIRY_REPLY_METHODS = ["POST"];
export const ENQUIRY_STATUS_METHODS = ["PATCH"];
export const LEAD_STATUS_METHODS = ["PATCH"];
export const PUBLIC_ENQUIRY_METHODS = ["POST"];

function guardResponse(failure: GuardFailure, allow?: string): Response {
  const headers: Record<string, string> = allow ? { allow } : {};
  return apiError(failure.status, failure.code, failure.message, { headers });
}

function notConfigured(): Response {
  return apiError(503, "pipeline_not_configured", PIPELINE_NOT_CONFIGURED_MESSAGE);
}

/**
 * Runs `handler` with a verified session. Reads are scoped by RLS, so a
 * business the caller does not belong to simply returns nothing rather than a
 * permission error that would confirm the id exists.
 */
async function withSession(
  deps: EnquiryEndpointDeps,
  handler: (store: EnquiryStore) => Promise<Response>,
): Promise<Response> {
  if (!inspectSupabaseConfig(deps.env).configured) return notConfigured();

  let clients: { auth: AuthClient; enquiries: EnquiryStore };
  try {
    clients = await deps.createClient();
  } catch {
    return apiError(503, "auth_unavailable", AUTH_UNAVAILABLE_MESSAGE);
  }

  try {
    const current = await getVerifiedUser(clients.auth);
    if (current.kind === "unavailable") {
      return apiError(503, "auth_unavailable", AUTH_UNAVAILABLE_MESSAGE);
    }
    if (current.kind === "unauthenticated") {
      return apiError(401, "unauthenticated", UNAUTHENTICATED_MESSAGE);
    }
    return await handler(clients.enquiries);
  } catch {
    return apiError(503, "auth_unavailable", AUTH_UNAVAILABLE_MESSAGE);
  }
}

/** The public handler needs a client but no session: anon may file an enquiry. */
async function withAnonStore(
  deps: EnquiryEndpointDeps,
  handler: (store: EnquiryStore) => Promise<Response>,
): Promise<Response> {
  if (!inspectSupabaseConfig(deps.env).configured) return notConfigured();

  let clients: { auth: AuthClient; enquiries: EnquiryStore };
  try {
    clients = await deps.createClient();
  } catch {
    return apiError(
      503,
      "enquiries_unavailable",
      PUBLIC_ENQUIRY_UNAVAILABLE_MESSAGE,
    );
  }

  try {
    return await handler(clients.enquiries);
  } catch {
    return apiError(503, "enquiries_unavailable", PUBLIC_ENQUIRY_UNAVAILABLE_MESSAGE);
  }
}

/** GET /api/businesses/[businessId]/enquiries */
export async function handleEnquiries(
  request: Request,
  deps: EnquiryEndpointDeps,
  businessId: string,
): Promise<Response> {
  const method = requireMethod(request, ENQUIRY_LIST_METHODS);
  if (method) return guardResponse(method, ENQUIRY_LIST_METHODS.join(", "));

  let search: string;
  try {
    search = new URL(request.url).search;
  } catch {
    return apiError(400, "invalid_request", "Choose a valid enquiry page.");
  }
  const options = parseEnquiryListQuery(search);
  if (!options.ok) return apiError(400, "invalid_request", options.message);

  return withSession(deps, async (enquiries) => {
    if (!isUuid(businessId)) {
      return apiError(404, "business_not_found", ENQUIRY_NOT_FOUND_MESSAGE);
    }

    const loaded = await loadPipeline(enquiries, businessId, options.value);
    if (loaded.kind !== "ready") {
      return loaded.kind === "unauthenticated"
        ? apiError(401, "unauthenticated", UNAUTHENTICATED_MESSAGE)
        : apiError(503, "enquiries_unavailable", ENQUIRY_LOAD_UNAVAILABLE_MESSAGE);
    }

    return jsonResponse(
      {
        threads: loaded.threads,
        counts: loaded.counts,
        total: loaded.total,
        page: loaded.page,
        pageSize: loaded.pageSize,
        hasMore: loaded.hasMore,
      },
      200,
    );
  });
}

/** POST /api/enquiries/[enquiryId]/reply */
export async function handleEnquiryReply(
  request: Request,
  deps: EnquiryEndpointDeps,
  enquiryId: string,
): Promise<Response> {
  const method = requireMethod(request, ENQUIRY_REPLY_METHODS);
  if (method) return guardResponse(method, ENQUIRY_REPLY_METHODS.join(", "));

  const origin = requireSameOrigin(request);
  if (origin) return guardResponse(origin);

  const contentType = requireJsonContentType(request);
  if (contentType) return guardResponse(contentType);

  return withSession(deps, async (enquiries) => {
    if (!isUuid(enquiryId)) {
      return apiError(404, "enquiry_not_found", ENQUIRY_NOT_FOUND_MESSAGE);
    }

    const body = await readJsonBody(request, REPLY_BODY_LIMIT_BYTES);
    if (!body.ok) return guardResponse(body.failure);

    const outcome = await replyToEnquiry(enquiries, enquiryId, body.value);
    switch (outcome.kind) {
      case "recorded":
        return jsonResponse({ message: outcome.message }, 201);
      case "invalid":
        return apiError(422, outcome.code, outcome.message, { fields: outcome.errors });
      case "not_permitted":
        return apiError(403, "not_permitted", ENQUIRY_NOT_PERMITTED_MESSAGE);
      case "not_found":
        return apiError(404, "enquiry_not_found", ENQUIRY_NOT_FOUND_MESSAGE);
      case "duplicate":
        return apiError(409, "reply_duplicate", REPLY_DUPLICATE_MESSAGE);
      case "not_open":
        return apiError(409, "enquiry_not_open", ENQUIRY_NOT_OPEN_MESSAGE);
      case "transition_blocked":
        return apiError(409, "status_transition_blocked", TRANSITION_BLOCKED_MESSAGE);
      case "unauthenticated":
        return apiError(401, "unauthenticated", UNAUTHENTICATED_MESSAGE);
      case "unavailable":
      default:
        return apiError(
          503,
          "enquiries_unavailable",
          ENQUIRY_WRITE_UNAVAILABLE_MESSAGE,
        );
    }
  });
}

/** PATCH /api/enquiries/[enquiryId]/status */
export async function handleEnquiryStatus(
  request: Request,
  deps: EnquiryEndpointDeps,
  enquiryId: string,
): Promise<Response> {
  const method = requireMethod(request, ENQUIRY_STATUS_METHODS);
  if (method) return guardResponse(method, ENQUIRY_STATUS_METHODS.join(", "));

  const origin = requireSameOrigin(request);
  if (origin) return guardResponse(origin);

  const contentType = requireJsonContentType(request);
  if (contentType) return guardResponse(contentType);

  return withSession(deps, async (enquiries) => {
    if (!isUuid(enquiryId)) {
      return apiError(404, "enquiry_not_found", ENQUIRY_NOT_FOUND_MESSAGE);
    }

    const body = await readJsonBody(request, STATUS_BODY_LIMIT_BYTES);
    if (!body.ok) return guardResponse(body.failure);

    const outcome = await changeEnquiryStatus(enquiries, enquiryId, body.value);
    switch (outcome.kind) {
      case "updated":
        return jsonResponse({ enquiry: outcome.enquiry }, 200);
      case "invalid":
        return apiError(422, outcome.code, outcome.message, { fields: outcome.errors });
      case "not_permitted":
        return apiError(403, "not_permitted", ENQUIRY_NOT_PERMITTED_MESSAGE);
      case "not_found":
        return apiError(404, "enquiry_not_found", ENQUIRY_NOT_FOUND_MESSAGE);
      case "duplicate":
        return apiError(409, "enquiry_duplicate", ENQUIRY_DUPLICATE_SUBMISSION_MESSAGE);
      case "not_open":
        return apiError(409, "enquiry_not_open", ENQUIRY_NOT_OPEN_MESSAGE);
      case "transition_blocked":
        return apiError(409, "status_transition_blocked", TRANSITION_BLOCKED_MESSAGE);
      case "unauthenticated":
        return apiError(401, "unauthenticated", UNAUTHENTICATED_MESSAGE);
      case "unavailable":
      default:
        return apiError(
          503,
          "enquiries_unavailable",
          ENQUIRY_WRITE_UNAVAILABLE_MESSAGE,
        );
    }
  });
}

/** PATCH /api/leads/[leadId]/status */
export async function handleLeadStatus(
  request: Request,
  deps: EnquiryEndpointDeps,
  leadId: string,
): Promise<Response> {
  const method = requireMethod(request, LEAD_STATUS_METHODS);
  if (method) return guardResponse(method, LEAD_STATUS_METHODS.join(", "));

  const origin = requireSameOrigin(request);
  if (origin) return guardResponse(origin);

  const contentType = requireJsonContentType(request);
  if (contentType) return guardResponse(contentType);

  return withSession(deps, async (enquiries) => {
    if (!isUuid(leadId)) {
      return apiError(404, "lead_not_found", LEAD_NOT_FOUND_MESSAGE);
    }

    const body = await readJsonBody(request, STATUS_BODY_LIMIT_BYTES);
    if (!body.ok) return guardResponse(body.failure);

    const outcome = await changeLeadStatus(enquiries, leadId, body.value);
    switch (outcome.kind) {
      case "updated":
        return jsonResponse({ lead: outcome.lead }, 200);
      case "invalid":
        return apiError(422, outcome.code, outcome.message, { fields: outcome.errors });
      case "not_permitted":
        return apiError(403, "not_permitted", ENQUIRY_NOT_PERMITTED_MESSAGE);
      case "not_found":
        return apiError(404, "lead_not_found", LEAD_NOT_FOUND_MESSAGE);
      case "duplicate":
        return apiError(409, "lead_duplicate", ENQUIRY_DUPLICATE_SUBMISSION_MESSAGE);
      case "not_open":
        return apiError(409, "enquiry_not_open", ENQUIRY_NOT_OPEN_MESSAGE);
      case "transition_blocked":
        return apiError(409, "status_transition_blocked", TRANSITION_BLOCKED_MESSAGE);
      case "unauthenticated":
        return apiError(401, "unauthenticated", UNAUTHENTICATED_MESSAGE);
      case "unavailable":
      default:
        return apiError(
          503,
          "enquiries_unavailable",
          ENQUIRY_WRITE_UNAVAILABLE_MESSAGE,
        );
    }
  });
}

/**
 * POST /api/enquiries — the customer entry point.
 *
 * The response is only `{ enquiryId, status }`: an enquiry reference for the
 * confirmation screen. Business data, customer records and the rest of the
 * pipeline stay behind member policies, and the database function refuses an
 * unknown handle, a foreign item, a bad contact and a rate-window breach before
 * it writes anything.
 */
export async function handlePublicEnquiry(
  request: Request,
  deps: EnquiryEndpointDeps,
): Promise<Response> {
  const method = requireMethod(request, PUBLIC_ENQUIRY_METHODS);
  if (method) return guardResponse(method, PUBLIC_ENQUIRY_METHODS.join(", "));

  const origin = requireSameOrigin(request);
  if (origin) return guardResponse(origin);

  const contentType = requireJsonContentType(request);
  if (contentType) return guardResponse(contentType);

  return withAnonStore(deps, async (enquiries) => {
    const body = await readJsonBody(request, ENQUIRY_BODY_LIMIT_BYTES);
    if (!body.ok) return guardResponse(body.failure);

    const outcome = await submitEnquiry(enquiries, body.value);
    switch (outcome.kind) {
      case "sent":
        return jsonResponse(
          { enquiryId: outcome.enquiryId, status: outcome.status },
          201,
        );
      case "invalid":
        return apiError(422, outcome.code, outcome.message, { fields: outcome.errors });
      case "business_not_found":
        return apiError(404, "business_not_found", BUSINESS_HANDLE_NOT_FOUND_MESSAGE);
      case "business_closed":
        return apiError(409, "business_not_accepting", BUSINESS_NOT_ACCEPTING_MESSAGE);
      case "product_not_found":
        return apiError(404, "product_not_found", ENQUIRY_PRODUCT_NOT_FOUND_MESSAGE);
      case "rate_limited":
        return apiError(429, "enquiry_rate_limited", ENQUIRY_RATE_LIMITED_MESSAGE);
      case "duplicate":
        return apiError(409, "enquiry_duplicate", ENQUIRY_DUPLICATE_SUBMISSION_MESSAGE);
      case "unauthenticated":
        return apiError(401, "unauthenticated", UNAUTHENTICATED_MESSAGE);
      case "unavailable":
      default:
        return apiError(
          503,
          "enquiries_unavailable",
          PUBLIC_ENQUIRY_UNAVAILABLE_MESSAGE,
        );
    }
  });
}
