/**
 * M10.5 — the finance service: read the ledger, ask for a report, record a row.
 *
 * This layer is deliberately thin about money and strict about everything else.
 * It never adds, divides or rounds a figure — that is `report.ts` and
 * `money.ts`, which the tests exercise directly. Its three jobs are:
 *
 *   1. turn provider rows into `FinancialRecord`s the pure layer can trust,
 *      keeping a suspicious value as an unusable row rather than inventing a
 *      clean one, so `unusableCount` reports what really happened;
 *   2. resolve the references a record may name — a catalogue item, a lead, and
 *      the M10.4 enquiry/lead counts the insights compare against recorded
 *      sales — from reads that row level security has already filtered;
 *   3. map a database refusal onto a small vocabulary the endpoints can turn
 *      into a status code, so the browser never sees a raw Postgres message.
 *
 * Identity and permission live in the caller's own JWT: reads are ordinary
 * selects that RLS scopes, and the one write is `record_financial_transaction`,
 * which re-derives the caller's role from `auth.uid()`. Nothing here composes a
 * business id from the request body, and no query for another business's money
 * can be expressed through this store at all.
 *
 * A converted lead is never read as income. `leads.value_minor_units` is
 * touched only to label a lead the owner is filing a sale against, and the
 * report layer is never given that column.
 */

import { isUuid } from "../businesses/validation";
import { rowToMinorUnits } from "./money";
import { periodInPeriod } from "./period";
import { buildFinancialReport } from "./report";
import {
  validatePeriodQuery,
  validateRecordInput,
  type FinancialFieldError,
} from "./validation";
import type {
  ExpenseCategory,
  FinancialInput,
  FinancialKind,
  FinancialPeriod,
  FinancialRecord,
  FinancialReport,
  PipelineContext,
} from "./types";

/* ------------------------------------------------------------------ */
/* What the store can do                                              */
/* ------------------------------------------------------------------ */

export interface FinancialStore {
  /** Every ledger row RLS lets this caller see, newest day first. */
  listRecords(businessId: string): Promise<{ data: unknown; error: unknown }>;
  /** Catalogue items, for a record form and for revenue-by-product labels. */
  listProducts(businessId: string): Promise<{ data: unknown; error: unknown }>;
  /** M10.4 enquiry references only: id and the item each enquiry asked about. */
  listEnquiryRefs(businessId: string): Promise<{ data: unknown; error: unknown }>;
  /** M10.4 leads, for the "file this sale against a lead" picker. */
  listLeadRefs(businessId: string): Promise<{ data: unknown; error: unknown }>;
  record(businessId: string, input: FinancialInput): Promise<{ data: unknown; error: unknown }>;
}

/** One catalogue row as the finance layer needs it. */
export interface FinanceProductOption {
  id: string;
  name: string;
  priceMinorUnits: number | null;
  currency: string;
  archived: boolean;
}

/** One lead as the finance layer needs it. Never its estimated value. */
export interface FinanceLeadRef {
  id: string;
  enquiryId: string;
  status: string;
  productId: string | null;
  currency: string;
  convertedAt: string | null;
}

export interface FinanceEnquiryRef {
  id: string;
  productId: string | null;
}

/* ------------------------------------------------------------------ */
/* Outcomes                                                           */
/* ------------------------------------------------------------------ */

export type ReadFailure = "unauthenticated" | "unavailable";

export type FinanceFailure =
  | "not_permitted"
  | "product_not_found"
  | "lead_not_found"
  | "duplicate"
  | "date_refused"
  | "invalid"
  | "unauthenticated"
  | "other";

export interface FieldFailure {
  code: "invalid_input" | "unsupported_field";
  message: string;
  errors: FinancialFieldError[];
}

export type LedgerOutcome =
  | {
      kind: "ready";
      period: FinancialPeriod;
      report: FinancialReport;
      /** Ledger rows inside the window, newest day first. */
      rows: FinancialRecord[];
      products: FinanceProductOption[];
      /** Leads that do not have a recorded sale yet. */
      openLeads: FinanceLeadRef[];
    }
  | { kind: "invalid_period"; message: string }
  | { kind: ReadFailure };

export type RecordOutcome =
  | { kind: "recorded"; record: FinancialRecord }
  | ({ kind: "invalid" } & FieldFailure)
  | {
      kind:
        | "not_permitted"
        | "product_not_found"
        | "lead_not_found"
        | "duplicate"
        | "date_refused"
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

function asText(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function asTextOrNull(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value : null;
}

function asAmountOrNull(value: unknown): number | null {
  return rowToMinorUnits(value);
}

/**
 * A row that cannot be trusted is kept, with the unusable field left unusable,
 * rather than repaired or dropped. `report.ts` then excludes it from every
 * figure and counts it in `unusableCount`, which is the honest outcome: the
 * owner sees that a record was left out instead of wondering why a total moved.
 */
export function parseFinancialRow(
  row: unknown,
  productNames?: ReadonlyMap<string, string>,
): FinancialRecord | null {
  const record = asRecord(row);
  if (!record) return null;
  const id = asText(record.id);
  const businessId = asText(record.business_id);
  if (id.length === 0 || businessId.length === 0) return null;

  const productId = asTextOrNull(record.product_id);
  const resolvedName = productId && productNames ? productNames.get(productId) ?? null : null;
  const storedName = asTextOrNull(record.product_name);

  return {
    id,
    businessId,
    // Kept verbatim: an unknown kind stays visible as an unusable row.
    kind: (isFinancialKindValue(record.kind) ? record.kind : asText(record.kind)) as FinancialKind,
    amountMinorUnits: asAmountOrNull(record.amount_minor_units) ?? -1,
    currency: asText(record.currency),
    occurredOn: asText(record.occurred_on).slice(0, 10),
    title: asText(record.title),
    productId,
    productName: resolvedName ?? storedName,
    leadId: asTextOrNull(record.lead_id),
    category: isExpenseCategoryValue(record.category) ? record.category : null,
    note: asTextOrNull(record.note),
    // The ledger table has no demonstration column: a stored row is the
    // business's own record, and demo rows never reach this parser.
    demonstration: false,
    createdAt: asTextOrNull(record.created_at),
  };
}

function isFinancialKindValue(value: unknown): value is string {
  return value === "sale" || value === "expense";
}

function isExpenseCategoryValue(value: unknown): value is ExpenseCategory {
  return typeof value === "string"
    && ["materials", "labour", "delivery", "marketing", "tools", "rent", "other"].includes(value);
}

export function parseFinancialRows(
  data: unknown,
  productNames?: ReadonlyMap<string, string>,
): FinancialRecord[] {
  if (!Array.isArray(data)) return [];
  const rows: FinancialRecord[] = [];
  for (const entry of data) {
    const row = parseFinancialRow(entry, productNames);
    if (row) rows.push(row);
  }
  return rows;
}

export function parseProductOptions(data: unknown): FinanceProductOption[] {
  if (!Array.isArray(data)) return [];
  const options: FinanceProductOption[] = [];
  for (const entry of data) {
    const record = asRecord(entry);
    if (!record) continue;
    const id = asText(record.id);
    if (id.length === 0) continue;
    options.push({
      id,
      name: asText(record.name),
      priceMinorUnits: asAmountOrNull(record.price_minor_units),
      currency: asText(record.currency) || "INR",
      archived: record.archived_at !== null && record.archived_at !== undefined,
    });
  }
  return options;
}

export function parseEnquiryRefs(data: unknown): FinanceEnquiryRef[] {
  if (!Array.isArray(data)) return [];
  const refs: FinanceEnquiryRef[] = [];
  for (const entry of data) {
    const record = asRecord(entry);
    if (!record) continue;
    const id = asText(record.id);
    if (id.length === 0) continue;
    refs.push({ id, productId: asTextOrNull(record.product_id) });
  }
  return refs;
}

export function parseLeadRefs(data: unknown): FinanceLeadRef[] {
  if (!Array.isArray(data)) return [];
  const refs: FinanceLeadRef[] = [];
  for (const entry of data) {
    const record = asRecord(entry);
    if (!record) continue;
    const id = asText(record.id);
    if (id.length === 0) continue;
    refs.push({
      id,
      enquiryId: asText(record.enquiry_id),
      status: asText(record.status),
      productId: asTextOrNull(record.product_id),
      currency: asText(record.currency) || "INR",
      convertedAt: asTextOrNull(record.converted_at),
    });
  }
  return refs;
}

/* ------------------------------------------------------------------ */
/* Refusals                                                           */
/* ------------------------------------------------------------------ */

/**
 * Maps a provider error onto the tokens `record_financial_transaction` raises.
 * A role refusal also arrives as 42501, so the message is matched first and an
 * unexplained 42501 is read as a missing session.
 */
export function classifyFinanceError(error: unknown): FinanceFailure {
  const record = asRecord(error);
  if (!record) return "other";

  const code = asText(record.code);
  const message = asText(record.message).toLowerCase();

  if (message.includes("not_permitted")) return "not_permitted";
  if (message.includes("row-level security")) return "not_permitted";
  if (message.includes("financial_product_not_found")) return "product_not_found";
  if (message.includes("financial_lead_not_found")) return "lead_not_found";
  if (message.includes("sale_already_recorded_for_lead")) return "duplicate";
  if (message.includes("financial_date_in_future") || message.includes("financial_date_too_early")) {
    return "date_refused";
  }
  if (message.includes("invalid_financial_") || message.includes("unexpected_expense_category")) {
    return "invalid";
  }
  if (message.includes("check constraint") || message.includes("new row for table")) return "invalid";
  if (code === "22023") return "invalid";
  if (code === "23505") return "duplicate";
  if (code === "23514") return "invalid";
  if (code === "42501") return "unauthenticated";
  return "other";
}

function readFailure(error: unknown): ReadFailure {
  return classifyFinanceError(error) === "unauthenticated" ? "unauthenticated" : "unavailable";
}

function fieldFailure(
  validation: { ok: false; code: "invalid_input" | "unsupported_field"; message: string; errors: FinancialFieldError[] },
) {
  return {
    kind: "invalid",
    code: validation.code,
    message: validation.message,
    errors: validation.errors,
  } as const;
}

function firstRecord(data: unknown): Record<string, unknown> | null {
  if (Array.isArray(data)) {
    if (data.length === 0) return null;
    return asRecord(data[0]);
  }
  return asRecord(data);
}

/* ------------------------------------------------------------------ */
/* Pure assembly                                                      */
/* ------------------------------------------------------------------ */

/** Ledger rows inside the window, newest day first, ties broken by id. */
export function rowsInPeriod(
  records: readonly FinancialRecord[],
  period: FinancialPeriod,
): FinancialRecord[] {
  return records
    .filter((row) => periodInPeriod(row.occurredOn, period))
    .sort((a, b) => {
      if (a.occurredOn !== b.occurredOn) return a.occurredOn < b.occurredOn ? 1 : -1;
      return a.id < b.id ? 1 : -1;
    });
}

/**
 * Leads with no recorded sale yet. The unique index already guarantees one
 * sale per lead; this is the list the form offers so the owner never picks a
 * lead that has been paid for.
 */
export function openLeadOptions(
  leads: readonly FinanceLeadRef[],
  records: readonly FinancialRecord[],
): FinanceLeadRef[] {
  const sold = new Set<string>();
  for (const row of records) {
    if (row.kind === "sale" && row.leadId) sold.add(row.leadId);
  }
  return leads
    .filter((lead) => !sold.has(lead.id))
    .sort((a, b) => {
      const aConverted = a.convertedAt ?? "";
      const bConverted = b.convertedAt ?? "";
      if (aConverted !== bConverted) return aConverted < bConverted ? 1 : -1;
      return a.id < b.id ? -1 : 1;
    });
}

/**
 * The enquiry-versus-recorded-sale comparison for §9 insights, built from the
 * M10.4 tables the caller is a member of. Two figures per catalogue item, both
 * counts, and no money taken from either: a lead value is never read here.
 */
export function pipelineContexts(
  products: readonly FinanceProductOption[],
  enquiries: readonly FinanceEnquiryRef[],
  leads: readonly FinanceLeadRef[],
): PipelineContext[] {
  const names = new Map(products.map((product) => [product.id, product.name]));
  const enquiryCounts = new Map<string, number>();
  for (const enquiry of enquiries) {
    if (!enquiry.productId) continue;
    enquiryCounts.set(enquiry.productId, (enquiryCounts.get(enquiry.productId) ?? 0) + 1);
  }
  const convertedCounts = new Map<string, number>();
  for (const lead of leads) {
    if (!lead.productId || lead.status !== "converted") continue;
    convertedCounts.set(lead.productId, (convertedCounts.get(lead.productId) ?? 0) + 1);
  }

  const ids = new Set<string>([...enquiryCounts.keys(), ...convertedCounts.keys()]);
  const contexts: PipelineContext[] = [];
  for (const id of ids) {
    contexts.push({
      productLabel: names.get(id) ?? "An item no longer in the catalogue",
      enquiries: enquiryCounts.get(id) ?? 0,
      convertedLeads: convertedCounts.get(id) ?? 0,
    });
  }
  return contexts.sort((a, b) => {
    if (a.enquiries !== b.enquiries) return b.enquiries - a.enquiries;
    return a.productLabel < b.productLabel ? -1 : 1;
  });
}

/** Product id → name, for labelling a recorded sale that carries a reference. */
export function productNameMap(
  products: readonly FinanceProductOption[],
): Map<string, string> {
  return new Map(products.map((product) => [product.id, product.name]));
}

/* ------------------------------------------------------------------ */
/* Operations                                                         */
/* ------------------------------------------------------------------ */

/**
 * Reads everything the Financial Intelligence view needs for one period, in one
 * round trip, and hands the rows to the pure report builder. The figures the
 * view shows are therefore the same array of records for the cards, the charts,
 * the insights and the assistant.
 */
export async function loadLedger(
  store: FinancialStore,
  businessId: string,
  query: { preset?: string | null; from?: string | null; to?: string | null; currency?: string | null },
  today: string,
): Promise<LedgerOutcome> {
  if (!isUuid(businessId)) return { kind: "unavailable" };

  const period = validatePeriodQuery(query, today);
  if (!period.ok) return { kind: "invalid_period", message: period.error };

  try {
    const [recordsResult, productsResult, enquiriesResult, leadsResult] = await Promise.all([
      store.listRecords(businessId),
      store.listProducts(businessId),
      store.listEnquiryRefs(businessId),
      store.listLeadRefs(businessId),
    ]);

    for (const result of [recordsResult, productsResult, enquiriesResult, leadsResult]) {
      if (result.error) return { kind: readFailure(result.error) };
    }

    const products = parseProductOptions(productsResult.data);
    const names = productNameMap(products);
    const records = parseFinancialRows(recordsResult.data, names);
    const enquiries = parseEnquiryRefs(enquiriesResult.data);
    const leads = parseLeadRefs(leadsResult.data);

    const preferred = typeof query.currency === "string" && /^[A-Z]{3}$/.test(query.currency.toUpperCase())
      ? query.currency.toUpperCase()
      : null;

    const outcome = buildFinancialReport({
      records,
      period: period.period,
      preferredCurrency: preferred,
      pipeline: pipelineContexts(products, enquiries, leads),
    });

    if (!outcome.ok) {
      return { kind: "invalid_period", message: outcome.message };
    }

    return {
      kind: "ready",
      period: period.period,
      report: outcome.report,
      rows: rowsInPeriod(records, period.period),
      products: products.filter((product) => !product.archived),
      openLeads: openLeadOptions(leads, records),
    };
  } catch {
    return { kind: "unavailable" };
  }
}

/**
 * Records one sale or expense. The business id comes from the verified path
 * segment, never the body, and `demonstration` cannot be sent at all: a stored
 * row is the business's own money.
 */
export async function recordTransaction(
  store: FinancialStore,
  businessId: string,
  input: unknown,
  today: string,
): Promise<RecordOutcome> {
  if (!isUuid(businessId)) return { kind: "unavailable" };

  const validation = validateRecordInput(input, { today });
  if (!validation.ok) return fieldFailure(validation);

  let result: { data: unknown; error: unknown };
  try {
    result = await store.record(businessId, validation.value);
  } catch {
    return { kind: "unavailable" };
  }

  if (result.error) {
    switch (classifyFinanceError(result.error)) {
      case "not_permitted":
        return { kind: "not_permitted" };
      case "product_not_found":
        return { kind: "product_not_found" };
      case "lead_not_found":
        return { kind: "lead_not_found" };
      case "duplicate":
        return { kind: "duplicate" };
      case "date_refused":
        return { kind: "date_refused" };
      case "invalid":
        return {
          kind: "invalid",
          code: "invalid_input",
          message: "That record was refused. Check the amount, date and description.",
          errors: [],
        };
      case "unauthenticated":
        return { kind: "unauthenticated" };
      default:
        return { kind: "unavailable" };
    }
  }

  const names = new Map<string, string>();
  const row = parseFinancialRow(firstRecord(result.data), names);
  if (!row) return { kind: "unavailable" };
  return { kind: "recorded", record: row };
}


