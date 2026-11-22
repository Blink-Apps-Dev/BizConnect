/**
 * M10.5 — route handlers for Financial Intelligence.
 *
 *   GET   /api/businesses/[businessId]/finance/report   (period + currency)
 *   POST  /api/businesses/[businessId]/finance/records  (one sale or expense)
 *
 * The reporting period is read from the query and validated before anything is
 * fetched: an over-long, reversed or unknown window is refused rather than
 * quietly clamped, because a total whose range is a guess is not a figure.
 *
 * Identity always comes from `getVerifiedUser()`. The `businessId` in the path
 * is a lookup key that RLS resolves — a business the caller does not belong to
 * returns nothing rather than an error that would confirm the id exists — and
 * the body cannot name a business, claim `demonstration`, or send a derived
 * figure at all.
 *
 * The GET returns the rows *and* the report computed from them, from one array
 * in one request, so the cards, the charts, the insights and the assistant on
 * the other side of this response cannot disagree with each other.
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
  loadLedger,
  recordTransaction,
  type FinancialStore,
} from "./service";
import { FINANCIAL_BODY_LIMIT_BYTES } from "./validation";
import { PERIOD_PRESETS } from "./types";

export interface FinanceEndpointDeps {
  env: EnvLike;
  createClient: () => Promise<{ auth: AuthClient; finance: FinancialStore }>;
  /** The reporting day, injected so a request and a test resolve one window. */
  today: () => string;
}

export const FINANCE_LOAD_UNAVAILABLE_MESSAGE =
  "Your recorded sales and expenses could not be loaded. Please try again.";
export const FINANCE_WRITE_UNAVAILABLE_MESSAGE =
  "That record could not be saved. Please try again.";
export const FINANCE_NOT_PERMITTED_MESSAGE =
  "Only an owner, admin or agent of this business can record a transaction.";
export const FINANCE_NOT_CONFIGURED_MESSAGE =
  "Financial records are not enabled for this deployment.";
export const FINANCE_PERIOD_INVALID_MESSAGE =
  "That reporting period is not valid. Choose a preset or a window of up to two years.";
export const FINANCE_DUPLICATE_SALE_MESSAGE =
  "A recorded sale already exists for that lead, so the money has been counted once.";
export const FINANCE_PRODUCT_NOT_FOUND_MESSAGE =
  "That item is no longer listed by this business, so the sale cannot reference it.";
export const FINANCE_LEAD_NOT_FOUND_MESSAGE =
  "That lead could not be found on your business.";
export const FINANCE_DATE_REFUSED_MESSAGE =
  "A record cannot be dated in the future or before the ledger began.";
export const FINANCE_BUSINESS_NOT_FOUND_MESSAGE =
  "That business could not be found, or you are not a member of it.";
export const FINANCE_RECORD_INVALID_MESSAGE =
  "Check the highlighted fields. Money is entered as a figure with at least two decimal places.";

export const FINANCE_REPORT_METHODS = ["GET"];
export const FINANCE_RECORD_METHODS = ["POST"];

/** The query parameter names a report request may carry. */
export const FINANCE_REPORT_PARAMS = ["preset", "from", "to", "currency"] as const;

function guardResponse(failure: GuardFailure, allow?: string): Response {
  const headers: Record<string, string> = allow ? { allow } : {};
  return apiError(failure.status, failure.code, failure.message, { headers });
}

function notConfigured(): Response {
  return apiError(503, "finance_not_configured", FINANCE_NOT_CONFIGURED_MESSAGE);
}

async function withSession(
  deps: FinanceEndpointDeps,
  handler: (finance: FinancialStore, today: string) => Promise<Response>,
): Promise<Response> {
  if (!inspectSupabaseConfig(deps.env).configured) return notConfigured();

  let clients: { auth: AuthClient; finance: FinancialStore };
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
    return await handler(clients.finance, deps.today());
  } catch {
    return apiError(503, "auth_unavailable", AUTH_UNAVAILABLE_MESSAGE);
  }
}

/**
 * Reads the period out of the URL. Nothing is clamped here: an unknown preset
 * or a bad custom window is passed to `validatePeriodQuery` untouched, which is
 * the single place a period is decided.
 */
export function readPeriodParams(request: Request): {
  preset: string | null;
  from: string | null;
  to: string | null;
  currency: string | null;
} {
  const url = new URL(request.url);
  return {
    preset: url.searchParams.get("preset"),
    from: url.searchParams.get("from"),
    to: url.searchParams.get("to"),
    currency: url.searchParams.get("currency"),
  };
}

/** GET /api/businesses/[businessId]/finance/report */
export async function handleFinanceReport(
  request: Request,
  deps: FinanceEndpointDeps,
  businessId: string,
): Promise<Response> {
  const method = requireMethod(request, FINANCE_REPORT_METHODS);
  if (method) return guardResponse(method, FINANCE_REPORT_METHODS.join(", "));

  return withSession(deps, async (finance, today) => {
    if (!isUuid(businessId)) {
      return apiError(404, "business_not_found", FINANCE_BUSINESS_NOT_FOUND_MESSAGE);
    }

    const outcome = await loadLedger(finance, businessId, readPeriodParams(request), today);

    switch (outcome.kind) {
      case "ready":
        return jsonResponse(
          {
            today,
            period: outcome.period,
            report: outcome.report,
            records: outcome.rows,
            products: outcome.products,
            openLeads: outcome.openLeads,
            presets: PERIOD_PRESETS,
          },
          200,
        );
      case "invalid_period":
        return apiError(422, "invalid_period", outcome.message, {
          fields: [{ field: "period", message: outcome.message }],
        });
      case "unauthenticated":
        return apiError(401, "unauthenticated", UNAUTHENTICATED_MESSAGE);
      case "unavailable":
      default:
        return apiError(503, "finance_unavailable", FINANCE_LOAD_UNAVAILABLE_MESSAGE);
    }
  });
}

/** POST /api/businesses/[businessId]/finance/records */
export async function handleFinanceRecord(
  request: Request,
  deps: FinanceEndpointDeps,
  businessId: string,
): Promise<Response> {
  const method = requireMethod(request, FINANCE_RECORD_METHODS);
  if (method) return guardResponse(method, FINANCE_RECORD_METHODS.join(", "));

  const origin = requireSameOrigin(request);
  if (origin) return guardResponse(origin);

  const contentType = requireJsonContentType(request);
  if (contentType) return guardResponse(contentType);

  return withSession(deps, async (finance, today) => {
    if (!isUuid(businessId)) {
      return apiError(404, "business_not_found", FINANCE_BUSINESS_NOT_FOUND_MESSAGE);
    }

    const body = await readJsonBody(request, FINANCIAL_BODY_LIMIT_BYTES);
    if (!body.ok) return guardResponse(body.failure);

    const outcome = await recordTransaction(finance, businessId, body.value, today);

    switch (outcome.kind) {
      case "recorded":
        return jsonResponse({ record: outcome.record }, 201);
      case "invalid":
        return apiError(422, outcome.code, outcome.message, { fields: outcome.errors });
      case "not_permitted":
        return apiError(403, "not_permitted", FINANCE_NOT_PERMITTED_MESSAGE);
      case "duplicate":
        return apiError(409, "sale_duplicate", FINANCE_DUPLICATE_SALE_MESSAGE);
      case "product_not_found":
        return apiError(404, "product_not_found", FINANCE_PRODUCT_NOT_FOUND_MESSAGE);
      case "lead_not_found":
        return apiError(404, "lead_not_found", FINANCE_LEAD_NOT_FOUND_MESSAGE);
      case "date_refused":
        return apiError(422, "date_refused", FINANCE_DATE_REFUSED_MESSAGE, {
          fields: [{ field: "occurredOn", message: FINANCE_DATE_REFUSED_MESSAGE }],
        });
      case "unauthenticated":
        return apiError(401, "unauthenticated", UNAUTHENTICATED_MESSAGE);
      case "unavailable":
      default:
        return apiError(503, "finance_unavailable", FINANCE_WRITE_UNAVAILABLE_MESSAGE);
    }
  });
}
