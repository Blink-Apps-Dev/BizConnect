/**
 * M10.5 — the finance read/write path: row parsing, refusal classification,
 * the two operations and the two route handlers.
 *
 * Everything runs against a fake `FinancialStore` and a fake session, so no
 * Supabase project, browser or Next.js runtime is involved. The assertions that
 * matter here are the ones about honesty: a row that cannot be trusted stays
 * visible but unusable, an estimate is never read as money, and a client cannot
 * claim a business, a currency mix or a demonstration flag in a body.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import type { AuthClient, AuthErrorLike, AuthUser } from "../src/lib/auth/service";

import {
  classifyFinanceError,
  loadLedger,
  openLeadOptions,
  parseEnquiryRefs,
  parseFinancialRow,
  parseFinancialRows,
  parseLeadRefs,
  parseProductOptions,
  pipelineContexts,
  productNameMap,
  recordTransaction,
  rowsInPeriod,
  type FinancialStore,
} from "../src/lib/finance/service";
import {
  FINANCE_BUSINESS_NOT_FOUND_MESSAGE,
  FINANCE_DUPLICATE_SALE_MESSAGE,
  FINANCE_NOT_CONFIGURED_MESSAGE,
  FINANCE_NOT_PERMITTED_MESSAGE,
  FINANCE_PRODUCT_NOT_FOUND_MESSAGE,
  FINANCE_RECORD_METHODS,
  FINANCE_REPORT_METHODS,
  handleFinanceRecord,
  handleFinanceReport,
  readPeriodParams,
  type FinanceEndpointDeps,
} from "../src/lib/finance/endpoints";
import {
  CREATE_FINANCIAL_FIELDS,
  EARLIEST_OCCURRED_ON,
  FINANCIAL_BODY_LIMIT_BYTES,
  FINANCIAL_READ_LIMIT,
} from "../src/lib/finance/validation";
import {
  FINANCIAL_ENQUIRY_REF_COLUMNS,
  FINANCIAL_LEAD_REF_COLUMNS,
  FINANCIAL_RECORD_COLUMNS,
  RECORD_FINANCIAL_RPC_ARGS,
} from "../src/lib/finance/client-adapter";
import { formatAmount } from "../src/lib/finance/money";
import { resolvePeriod } from "../src/lib/finance/period";
import { PERIOD_PRESETS } from "../src/lib/finance/types";
import type { FinancialInput } from "../src/lib/finance/types";

const REPO_ROOT = path.resolve(__dirname, "..", "..");
const ORIGIN = "https://bizconnect.test";
const SUPABASE_ENV = {
  AUTH_MODE: "supabase",
  NEXT_PUBLIC_SUPABASE_URL: "https://example-project.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_placeholder_for_tests",
};

const BIZ_A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const BIZ_B = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const PRODUCT = "11111111-1111-4111-8111-111111111111";
const LEAD = "22222222-2222-4222-8222-222222222222";
const ENQ = "33333333-3333-4333-8333-333333333333";
const SALE = "44444444-4444-4444-8444-444444444444";
const TODAY = "2026-11-22";

function readSource(relative: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relative), "utf8");
}

function exists(relative: string): boolean {
  return fs.existsSync(path.join(REPO_ROOT, relative));
}

/** A ledger row exactly as PostgREST returns the granted columns. */
function storeRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: SALE,
    business_id: BIZ_A,
    kind: "sale",
    amount_minor_units: 125_050,
    currency: "INR",
    occurred_on: "2026-11-20",
    title: "Festival order · 50 totes",
    product_id: PRODUCT,
    lead_id: LEAD,
    category: null,
    note: null,
    created_at: "2026-11-20T09:00:00.000Z",
    ...overrides,
  };
}

function productRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: PRODUCT,
    name: "Cotton tote bag",
    price_minor_units: 125_050,
    currency: "INR",
    archived_at: null,
    ...overrides,
  };
}

function leadRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: LEAD,
    enquiry_id: ENQ,
    status: "converted",
    value_minor_units: 625_250,
    currency: "INR",
    converted_at: "2026-11-19T10:00:00.000Z",
    ...overrides,
  };
}

function inputOverrides(overrides: Partial<FinancialInput> = {}) {
  return {
    kind: "expense" as const,
    amountMinorUnits: 45_000,
    currency: "INR",
    occurredOn: TODAY,
    title: "Courier batch",
    productId: null,
    leadId: null,
    category: "delivery" as const,
    note: null,
    ...overrides,
  };
}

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

class FakeFinancialStore implements FinancialStore {
  recordsResponse: { data: unknown; error: unknown } = { data: [], error: null };
  productsResponse: { data: unknown; error: unknown } = { data: [productRow()], error: null };
  enquiriesResponse: { data: unknown; error: unknown } = { data: [], error: null };
  leadsResponse: { data: unknown; error: unknown } = { data: [], error: null };
  recordResponse: { data: unknown; error: unknown } = { data: [storeRow()], error: null };

  listCalls: string[] = [];
  recordCalls: { businessId: string; input: FinancialInput }[] = [];
  throwOn: string | null = null;

  private maybeThrow(name: string): void {
    if (this.throwOn === name) throw new Error("network down");
  }

  async listRecords(businessId: string) {
    this.maybeThrow("listRecords");
    this.listCalls.push(`records:${businessId}`);
    return this.recordsResponse;
  }
  async listProducts(businessId: string) {
    this.maybeThrow("listProducts");
    this.listCalls.push(`products:${businessId}`);
    return this.productsResponse;
  }
  async listEnquiryRefs(businessId: string) {
    this.maybeThrow("listEnquiryRefs");
    this.listCalls.push(`enquiries:${businessId}`);
    return this.enquiriesResponse;
  }
  async listLeadRefs(businessId: string) {
    this.maybeThrow("listLeadRefs");
    this.listCalls.push(`leads:${businessId}`);
    return this.leadsResponse;
  }
  async record(businessId: string, input: FinancialInput) {
    this.maybeThrow("record");
    this.recordCalls.push({ businessId, input });
    return this.recordResponse;
  }
}

function deps(
  auth: AuthClient,
  finance: FinancialStore,
  env: Record<string, string | undefined> = SUPABASE_ENV,
  today = TODAY,
): FinanceEndpointDeps {
  return { env, today: () => today, createClient: async () => ({ auth, finance }) };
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

/** The verified-user shape the endpoint layer reads. */
function signedOut(auth: FakeAuthClient): FakeAuthClient {
  auth.getUserResponse = { data: { user: null }, error: null };
  return auth;
}

async function json(response: Response): Promise<Record<string, unknown>> {
  return (await response.json()) as Record<string, unknown>;
}

/** `apiError` writes `{ error: { code, message, fields? } }`; tests read that. */
async function errorOf(response: Response): Promise<Record<string, unknown>> {
  const payload = (await response.json()) as { error?: Record<string, unknown> };
  assert.ok(payload.error, "an error response must carry an error envelope");
  return payload.error;
}

/* ------------------------------------------------------------------ */
/* Row parsing                                                        */
/* ------------------------------------------------------------------ */

describe("finance rows — parse without repairing", () => {
  it("keeps a sound row whole", () => {
    const row = parseFinancialRow(storeRow());
    assert.ok(row);
    assert.equal(row.id, SALE);
    assert.equal(row.businessId, BIZ_A);
    assert.equal(row.kind, "sale");
    assert.equal(row.amountMinorUnits, 125_050);
    assert.equal(row.currency, "INR");
    assert.equal(row.occurredOn, "2026-11-20");
    assert.equal(row.title, "Festival order · 50 totes");
    assert.equal(row.productId, PRODUCT);
    assert.equal(row.leadId, LEAD);
    assert.equal(row.category, null);
    assert.equal(row.note, null);
    assert.equal(row.createdAt, "2026-11-20T09:00:00.000Z");
    assert.equal(formatAmount(row.amountMinorUnits, row.currency), "1,250.50 INR");
  });

  it("leaves an unusable amount unusable", () => {
    for (const bad of ["1250.50", 1250.5, -5, "abc", null, Number.NaN]) {
      const row = parseFinancialRow(storeRow({ amount_minor_units: bad }));
      assert.ok(row, `row ${String(bad)} should still be returned`);
      assert.equal(row.amountMinorUnits, -1, `${String(bad)} must not become a figure`);
    }
  });

  it("reads a stored zero as zero, not as a missing amount", () => {
    // The table refuses 0, so this only happens to a hand-written row. It adds
    // nothing to a total rather than being silently dropped from the list.
    assert.equal(parseFinancialRow(storeRow({ amount_minor_units: 0 }))?.amountMinorUnits, 0);
  });

  it("keeps an unknown kind visible rather than dropping it", () => {
    const row = parseFinancialRow(storeRow({ kind: "refund" }));
    assert.ok(row);
    assert.equal(row.kind, "refund" as never);
    assert.equal(row.amountMinorUnits, 125_050);
  });

  it("refuses a row with no identity", () => {
    assert.equal(parseFinancialRow(storeRow({ id: "" })), null);
    assert.equal(parseFinancialRow(storeRow({ business_id: "" })), null);
    assert.equal(parseFinancialRow(null), null);
    assert.equal(parseFinancialRow("sale"), null);
    assert.deepEqual(parseFinancialRows({ not: "an array" }), []);
  });

  it("reads the currency off the row instead of assuming one", () => {
    assert.equal(parseFinancialRow(storeRow({ currency: "USD" }))?.currency, "USD");
    assert.equal(parseFinancialRow(storeRow({ currency: null }))?.currency, "");
    assert.equal(parseFinancialRow(storeRow({ currency: 7 }))?.currency, "");
  });

  it("keeps only the calendar day out of a timestamp", () => {
    const row = parseFinancialRow(storeRow({ occurred_on: "2026-11-20T23:30:00+05:30" }));
    assert.equal(row?.occurredOn, "2026-11-20");
  });

  it("cannot be told a stored row is a demonstration", () => {
    const row = parseFinancialRow(storeRow({ demonstration: true, id: "demo_fin_001" }));
    assert.equal(row?.demonstration, false);
  });

  it("labels a product from the catalogue map it was given", () => {
    const names = new Map([[PRODUCT, "Cotton tote bag"]]);
    assert.equal(parseFinancialRow(storeRow(), names)?.productName, "Cotton tote bag");
    assert.equal(parseFinancialRow(storeRow({ product_id: null }), names)?.productName, null);
    assert.equal(parseFinancialRow(storeRow(), new Map())?.productName, null);
  });

  it("drops a category the vocabulary does not know", () => {
    assert.equal(parseFinancialRow(storeRow({ kind: "expense", category: "rent" }))?.category, "rent");
    assert.equal(parseFinancialRow(storeRow({ kind: "expense", category: "vibes" }))?.category, null);
  });

  it("parses a page of rows, skipping anything that is not a row", () => {
    const rows = parseFinancialRows([storeRow(), storeRow({ id: "" }), null, "x", storeRow({ id: "r2" })]);
    assert.deepEqual(rows.map((row) => row.id), [SALE, "r2"]);
  });
});

describe("finance references — catalogue and pipeline only as far as needed", () => {
  it("reads catalogue options and flags archived items", () => {
    const options = parseProductOptions([
      productRow(),
      productRow({ id: "p2", archived_at: "2026-10-01T00:00:00Z" }),
      productRow({ id: "p3", price_minor_units: null }),
      productRow({ id: "p4", currency: "" }),
    ]);
    assert.equal(options.length, 4);
    assert.equal(options[0].name, "Cotton tote bag");
    assert.equal(options[1].archived, true);
    assert.equal(options[2].priceMinorUnits, null);
    assert.equal(options[3].currency, "INR");
    assert.deepEqual(parseProductOptions("nope"), []);
  });

  it("reads a lead without ever reading its estimated value", () => {
    const [lead] = parseLeadRefs([leadRow({ value_minor_units: 9_999_999 })]);
    assert.equal(lead.id, LEAD);
    assert.equal(lead.status, "converted");
    assert.equal(lead.currency, "INR");
    assert.equal(lead.convertedAt, "2026-11-19T10:00:00.000Z");
    assert.equal("valueMinorUnits" in lead, false);
    assert.equal("value_minor_units" in lead, false);
  });

  it("falls back to the column default when a lead row carries no currency", () => {
    const [lead] = parseLeadRefs([leadRow({ currency: "" })]);
    assert.equal(lead.currency, "INR", "the same default the leads table declares, never a conversion");
  });

  it("reads enquiry references as id plus item only", () => {
    assert.deepEqual(
      parseEnquiryRefs([{ id: ENQ, product_id: PRODUCT }, { id: "", product_id: null }, null]),
      [{ id: ENQ, productId: PRODUCT }],
    );
  });
});

/* ------------------------------------------------------------------ */
/* Refusals                                                           */
/* ------------------------------------------------------------------ */

describe("finance errors — the database decides, this layer only translates", () => {
  const cases: Array<[unknown, string]> = [
    [{ message: "raise_application: not_permitted" }, "not_permitted"],
    [{ message: "new row violates row-level security policy for table" }, "not_permitted"],
    [{ message: "financial_product_not_found" }, "product_not_found"],
    [{ message: "financial_lead_not_found" }, "lead_not_found"],
    [{ message: "sale_already_recorded_for_lead" }, "duplicate"],
    [{ message: "financial_date_in_future" }, "date_refused"],
    [{ message: "financial_date_too_early" }, "date_refused"],
    [{ message: "invalid_financial_amount" }, "invalid"],
    [{ message: "invalid_financial_currency" }, "invalid"],
    [{ message: "unexpected_expense_category" }, "invalid"],
    [{ message: "violates check constraint financial_transactions_sale_has_no_category" }, "invalid"],
    [{ code: "22023" }, "invalid"],
    [{ code: "23505" }, "duplicate"],
    [{ code: "23514" }, "invalid"],
    [{ code: "42501" }, "unauthenticated"],
    [{ code: "XX000", message: "something else" }, "other"],
    [null, "other"],
    ["boom", "other"],
    [{}, "other"],
  ];

  for (const [error, expected] of cases) {
    it(`reads ${JSON.stringify(error)} as ${expected}`, () => {
      assert.equal(classifyFinanceError(error), expected);
    });
  }

  it("prefers the raised token over a bare code", () => {
    // 42501 is also what Postgres reports for a role refusal, and the function
    // raises it for a missing session as well: the token says which one it was.
    assert.equal(
      classifyFinanceError({ code: "42501", message: "not_permitted" }),
      "not_permitted",
    );
  });
});

/* ------------------------------------------------------------------ */
/* Pure assembly                                                      */
/* ------------------------------------------------------------------ */

describe("finance assembly — one window, one lead list, no estimates", () => {
  const period = resolvePeriod("90d", TODAY);

  it("returns the window's rows newest day first, with a stable tie-break", () => {
    const rows = [
      parseFinancialRow(storeRow({ id: "r1", occurred_on: "2026-11-01" })),
      parseFinancialRow(storeRow({ id: "r2", occurred_on: "2026-11-20" })),
      parseFinancialRow(storeRow({ id: "r3", occurred_on: "2026-11-20" })),
      parseFinancialRow(storeRow({ id: "r4", occurred_on: "2020-01-01" })),
    ].filter((row): row is NonNullable<typeof row> => row !== null);

    assert.deepEqual(
      rowsInPeriod(rows, period).map((row) => row.id),
      ["r3", "r2", "r1"],
    );
  });

  it("offers only leads that do not have a recorded sale yet", () => {
    const leads = parseLeadRefs([
      leadRow({ id: "l-a", converted_at: "2026-11-01T00:00:00Z" }),
      leadRow({ id: "l-b", converted_at: "2026-11-18T00:00:00Z" }),
      leadRow({ id: "l-c", converted_at: null, status: "in_progress" }),
    ]);
    const records = parseFinancialRows([storeRow({ kind: "sale", lead_id: "l-a" })]);

    assert.deepEqual(
      openLeadOptions(leads, records).map((lead) => lead.id),
      ["l-b", "l-c"],
    );
  });

  it("ignores an expense's lead reference when deciding what is open", () => {
    const leads = parseLeadRefs([leadRow({ id: "l-a" })]);
    const records = parseFinancialRows([storeRow({ kind: "expense", lead_id: "l-a" })]);
    assert.deepEqual(openLeadOptions(leads, records).map((lead) => lead.id), ["l-a"]);
  });

  it("compares enquiry counts with recorded conversions, counts only", () => {
    const contexts = pipelineContexts(
      parseProductOptions([productRow(), productRow({ id: "p2", name: "Silk scarf" })]),
      parseEnquiryRefs([
        { id: "e1", product_id: PRODUCT },
        { id: "e2", product_id: PRODUCT },
        { id: "e3", product_id: "p2" },
        { id: "e4", product_id: null },
      ]),
      parseLeadRefs([
        leadRow({ id: "l1", product_id: PRODUCT, status: "converted" }),
        leadRow({ id: "l2", product_id: "p2", status: "new" }),
        // A converted lead contributes the conversion count; its estimated
        // value is never read and never becomes money.
        leadRow({ id: "l3", product_id: "p2", status: "converted", value_minor_units: 9_999_999 }),
      ]),
    );

    assert.deepEqual(contexts, [
      { productLabel: "Cotton tote bag", enquiries: 2, convertedLeads: 1 },
      { productLabel: "Silk scarf", enquiries: 1, convertedLeads: 1 },
    ]);
  });

  it("labels an item that has left the catalogue instead of hiding the row", () => {
    const contexts = pipelineContexts(
      [],
      parseEnquiryRefs([{ id: "e1", product_id: "gone" }]),
      [],
    );
    assert.deepEqual(contexts, [
      { productLabel: "An item no longer in the catalogue", enquiries: 1, convertedLeads: 0 },
    ]);
  });

  it("maps product ids to names for record labels", () => {
    const names = productNameMap(parseProductOptions([productRow()]));
    assert.equal(names.get(PRODUCT), "Cotton tote bag");
    assert.equal(names.size, 1);
  });
});

/* ------------------------------------------------------------------ */
/* Operations                                                         */
/* ------------------------------------------------------------------ */

describe("loadLedger — one window, one set of records, no estimates", () => {
  it("refuses a business id that is not one before touching the store", async () => {
    const store = new FakeFinancialStore();
    const outcome = await loadLedger(store, "not-a-uuid", { preset: "30d" }, TODAY);
    assert.deepEqual(outcome, { kind: "unavailable" });
    assert.deepEqual(store.listCalls, []);
  });

  it("refuses an unusable period without reading anything", async () => {
    const store = new FakeFinancialStore();
    const outcome = await loadLedger(store, BIZ_A, { preset: "week" }, TODAY);
    assert.equal(outcome.kind, "invalid_period");
    assert.deepEqual(store.listCalls, []);
  });

  it("reads records, catalogue and pipeline references for one business", async () => {
    const store = new FakeFinancialStore();
    store.recordsResponse = {
      data: [
        storeRow({ id: "r-1", occurred_on: "2026-11-20", amount_minor_units: 125_050 }),
        storeRow({ id: "r-2", kind: "expense", lead_id: null, category: "rent", amount_minor_units: 60_000, occurred_on: "2026-11-02" }),
      ],
      error: null,
    };
    store.productsResponse = { data: [productRow(), productRow({ id: "p-old", archived_at: "2026-01-01T00:00:00Z" })], error: null };
    store.enquiriesResponse = { data: [{ id: ENQ, product_id: PRODUCT }], error: null };
    store.leadsResponse = { data: [leadRow()], error: null };

    const outcome = await loadLedger(store, BIZ_A, { preset: "90d" }, TODAY);
    assert.equal(outcome.kind, "ready");
    if (outcome.kind !== "ready") return;

    assert.deepEqual(store.listCalls, [
      `records:${BIZ_A}`,
      `products:${BIZ_A}`,
      `enquiries:${BIZ_A}`,
      `leads:${BIZ_A}`,
    ]);
    assert.deepEqual(outcome.rows.map((row) => row.id), ["r-1", "r-2"]);
    assert.deepEqual(outcome.products.map((product) => product.id), [PRODUCT]);
    assert.deepEqual(outcome.openLeads, [], "the sale already references the only lead");
    assert.equal(outcome.report.recordCount, 2);
    assert.equal(outcome.report.source, "stored");
    assert.equal(outcome.report.demonstration, false);
    assert.equal(outcome.report.primary?.revenueMinorUnits, 125_050);
    assert.equal(outcome.report.primary?.expenseMinorUnits, 60_000);
    assert.equal(outcome.report.primary?.netProfitMinorUnits, 65_050);
  });

  it("figures come only from recorded rows, never from a lead's estimate", async () => {
    const store = new FakeFinancialStore();
    store.recordsResponse = { data: [], error: null };
    store.leadsResponse = {
      data: [leadRow({ status: "converted", value_minor_units: 625_250, converted_at: null })],
      error: null,
    };

    const outcome = await loadLedger(store, BIZ_A, { preset: "12m" }, TODAY);
    assert.equal(outcome.kind, "ready");
    if (outcome.kind !== "ready") return;

    assert.equal(outcome.report.primary, null, "a converted lead with no sale is no revenue");
    assert.equal(outcome.report.saleCount, 0);
    assert.equal(outcome.report.recordCount, 0);
    assert.equal(outcome.openLeads.length, 1);
  });

  it("charts the requested currency first when the ledger holds several", async () => {
    const store = new FakeFinancialStore();
    store.recordsResponse = {
      data: [
        storeRow({ id: "r-inr", amount_minor_units: 500_000, lead_id: null }),
        storeRow({ id: "r-usd", currency: "USD", amount_minor_units: 90_000, lead_id: null, category: "tools", kind: "expense" }),
      ],
      error: null,
    };

    const preferred = await loadLedger(store, BIZ_A, { preset: "12m", currency: "usd" }, TODAY);
    assert.equal(preferred.kind, "ready");
    if (preferred.kind !== "ready") return;
    // The currency list is a stable alphabetical index; the ordering the screen
    // follows lives in `groups` and `primary`.
    assert.deepEqual(preferred.report.currencies, ["INR", "USD"]);
    assert.equal(preferred.report.singleCurrency, false);
    assert.deepEqual(preferred.report.groups.map((group) => group.currency), ["USD", "INR"]);
    assert.equal(preferred.report.primary?.currency, "USD");

    const unplanned = await loadLedger(store, BIZ_A, { preset: "12m", currency: "%%" }, TODAY);
    assert.equal(unplanned.kind, "ready");
    if (unplanned.kind !== "ready") return;
    assert.equal(unplanned.report.primary?.currency, "INR");
  });

  it("keeps two currencies apart instead of blending them", async () => {
    const store = new FakeFinancialStore();
    store.recordsResponse = {
      data: [
        storeRow({ id: "r-inr", amount_minor_units: 500_000, lead_id: null }),
        storeRow({ id: "r-usd", currency: "USD", amount_minor_units: 90_000, lead_id: null }),
      ],
      error: null,
    };
    const outcome = await loadLedger(store, BIZ_A, { preset: "12m" }, TODAY);
    assert.equal(outcome.kind, "ready");
    if (outcome.kind !== "ready") return;

    const totals = outcome.report.groups.map((group) => `${group.currency}:${group.revenueMinorUnits}`);
    assert.deepEqual(totals, ["INR:500000", "USD:90000"]);
    assert.equal(
      outcome.report.groups.some((group) => group.revenueMinorUnits === 590_000),
      false,
    );
  });

  it("reports a read failure the way the database meant it", async () => {
    const blocked = new FakeFinancialStore();
    blocked.recordsResponse = { data: [], error: { code: "42501", message: "permission denied" } };
    assert.deepEqual(await loadLedger(blocked, BIZ_A, { preset: "30d" }, TODAY), {
      kind: "unauthenticated",
    });

    const broken = new FakeFinancialStore();
    broken.productsResponse = { data: null, error: { code: "XX000", message: "backend offline" } };
    assert.deepEqual(await loadLedger(broken, BIZ_A, { preset: "30d" }, TODAY), {
      kind: "unavailable",
    });

    const thrown = new FakeFinancialStore();
    thrown.throwOn = "listRecords";
    assert.deepEqual(await loadLedger(thrown, BIZ_A, { preset: "30d" }, TODAY), {
      kind: "unavailable",
    });
  });
});

describe("recordTransaction — the body proposes, the server disposes", () => {
  const body = {
    kind: "expense",
    amount: "450.00",
    currency: "INR",
    occurredOn: TODAY,
    title: "Courier batch",
    category: "delivery",
  };

  it("refuses a business id that is not one", async () => {
    const store = new FakeFinancialStore();
    assert.deepEqual(await recordTransaction(store, "1", body, TODAY), { kind: "unavailable" });
    assert.deepEqual(store.recordCalls, []);
  });

  it("sends integer minor units and the path's business id to the function", async () => {
    const store = new FakeFinancialStore();
    const outcome = await recordTransaction(store, BIZ_A, body, TODAY);
    assert.equal(outcome.kind, "recorded");
    assert.equal(store.recordCalls.length, 1);

    const call = store.recordCalls[0];
    assert.equal(call.businessId, BIZ_A);
    assert.deepEqual(call.input, inputOverrides({ occurredOn: TODAY }));
    assert.equal(Number.isSafeInteger(call.input.amountMinorUnits), true);
  });

  it("keeps a fractional amount out of the ledger instead of rounding it", async () => {
    const store = new FakeFinancialStore();
    const outcome = await recordTransaction(store, BIZ_A, { ...body, amount: "450.005" }, TODAY);
    assert.equal(outcome.kind, "invalid");
    if (outcome.kind !== "invalid") return;
    assert.equal(outcome.code, "invalid_input");
    assert.deepEqual(outcome.errors.map((error) => error.field), ["amount"]);
    assert.deepEqual(store.recordCalls, []);
  });

  it("refuses fields a client has no business claiming", async () => {
    for (const extra of [
      { demonstration: true },
      { businessId: BIZ_B },
      { id: "demo_fin_001" },
      { amountMinorUnits: 1 },
      { created_at: "2026-01-01" },
    ]) {
      const store = new FakeFinancialStore();
      const outcome = await recordTransaction(store, BIZ_A, { ...body, ...extra }, TODAY);
      assert.equal(outcome.kind, "invalid", `${JSON.stringify(extra)} must not be accepted`);
      if (outcome.kind !== "invalid") continue;
      assert.equal(outcome.code, "unsupported_field");
      assert.deepEqual(store.recordCalls, []);
    }
  });

  it("refuses a sale reference that belongs to an expense", async () => {
    const store = new FakeFinancialStore();
    const outcome = await recordTransaction(
      store,
      BIZ_A,
      { ...body, productId: PRODUCT },
      TODAY,
    );
    assert.equal(outcome.kind, "invalid");
    if (outcome.kind !== "invalid") return;
    assert.deepEqual(outcome.errors.map((error) => error.field), ["productId"]);
    assert.deepEqual(store.recordCalls, []);
  });

  it("refuses a date the ledger window cannot hold", async () => {
    for (const day of ["2027-01-01", "1999-12-31", "not a day"]) {
      const store = new FakeFinancialStore();
      const outcome = await recordTransaction(store, BIZ_A, { ...body, occurredOn: day }, TODAY);
      assert.equal(outcome.kind, "invalid", `${day} must be refused before the write`);
      assert.deepEqual(store.recordCalls, []);
    }
    assert.equal(EARLIEST_OCCURRED_ON, "2000-01-01");
  });

  it("hands every database refusal back as its own outcome", async () => {
    const refusals: Array<[unknown, string]> = [
      [{ code: "P0002", message: "not_permitted" }, "not_permitted"],
      [{ message: "financial_product_not_found" }, "product_not_found"],
      [{ message: "financial_lead_not_found" }, "lead_not_found"],
      [{ code: "23505", message: "sale_already_recorded_for_lead" }, "duplicate"],
      [{ message: "financial_date_in_future" }, "date_refused"],
      [{ code: "23514", message: "violates check constraint" }, "invalid"],
      [{ code: "42501" }, "unauthenticated"],
      [{ code: "XX000", message: "unexpected" }, "unavailable"],
    ];

    for (const [error, expected] of refusals) {
      const store = new FakeFinancialStore();
      store.recordResponse = { data: null, error };
      const outcome = await recordTransaction(store, BIZ_A, body, TODAY);
      assert.equal(outcome.kind, expected, JSON.stringify(error));
    }
  });

  it("refuses to pretend a write succeeded when no row came back", async () => {
    const empty = new FakeFinancialStore();
    empty.recordResponse = { data: [], error: null };
    assert.deepEqual(await recordTransaction(empty, BIZ_A, body, TODAY), { kind: "unavailable" });

    const thrown = new FakeFinancialStore();
    thrown.throwOn = "record";
    assert.deepEqual(await recordTransaction(thrown, BIZ_A, body, TODAY), { kind: "unavailable" });
  });

  it("returns the stored row, not a demonstration copy of it", async () => {
    const store = new FakeFinancialStore();
    store.recordResponse = {
      data: [storeRow({ kind: "expense", lead_id: null, category: "delivery", amount_minor_units: 45_000 })],
      error: null,
    };
    const outcome = await recordTransaction(store, BIZ_A, body, TODAY);
    assert.equal(outcome.kind, "recorded");
    if (outcome.kind !== "recorded") return;
    assert.equal(outcome.record.demonstration, false);
    assert.equal(outcome.record.amountMinorUnits, 45_000);
    assert.equal(outcome.record.category, "delivery");
  });
});

/* ------------------------------------------------------------------ */
/* Route handlers                                                     */
/* ------------------------------------------------------------------ */

const REPORT_PATH = `/api/businesses/${BIZ_A}/finance/report`;
const RECORDS_PATH = `/api/businesses/${BIZ_A}/finance/records`;
const RECORD_BODY = {
  kind: "sale",
  amount: "1250.50",
  currency: "INR",
  occurredOn: TODAY,
  title: "Festival order",
  productId: PRODUCT,
  leadId: LEAD,
};

describe("GET /api/businesses/[businessId]/finance/report", () => {
  it("answers a member with the report and the records behind it", async () => {
    const store = new FakeFinancialStore();
    store.recordsResponse = {
      data: [
        storeRow({ id: "r-1", occurred_on: "2026-11-20" }),
        storeRow({ id: "r-2", kind: "expense", category: "rent", lead_id: null, amount_minor_units: 60_000, occurred_on: "2026-11-10" }),
      ],
      error: null,
    };
    const response = await handleFinanceReport(
      apiRequest(`${REPORT_PATH}?preset=90d`, "GET"),
      deps(new FakeAuthClient(), store),
      BIZ_A,
    );
    assert.equal(response.status, 200);

    const payload = await json(response);
    assert.equal(payload.today, TODAY);
    assert.deepEqual(PERIOD_PRESETS, payload.presets);
    assert.equal(typeof payload.period, "object");
    assert.equal(Array.isArray(payload.records), true);
    assert.equal((payload.records as unknown[]).length, 2);
    assert.equal((payload.products as unknown[]).length, 1);
    assert.deepEqual(payload.openLeads, []);
    assert.equal((payload.report as Record<string, unknown>).source, "stored");
  });

  it("only answers GET, and says so", async () => {
    const response = await handleFinanceReport(
      apiRequest(REPORT_PATH, "DELETE"),
      deps(new FakeAuthClient(), new FakeFinancialStore()),
      BIZ_A,
    );
    assert.equal(response.status, 405);
    assert.equal(response.headers.get("allow"), FINANCE_REPORT_METHODS.join(", "));
  });

  it("says the deployment is not configured rather than showing zeros", async () => {
    const response = await handleFinanceReport(
      apiRequest(`${REPORT_PATH}?preset=30d`, "GET"),
      deps(new FakeAuthClient(), new FakeFinancialStore(), {}),
      BIZ_A,
    );
    assert.equal(response.status, 503);
    assert.equal((await errorOf(response)).message, FINANCE_NOT_CONFIGURED_MESSAGE);
  });

  it("asks for a session before it reads a ledger", async () => {
    const store = new FakeFinancialStore();
    const response = await handleFinanceReport(
      apiRequest(`${REPORT_PATH}?preset=30d`, "GET"),
      deps(signedOut(new FakeAuthClient()), store),
      BIZ_A,
    );
    assert.equal(response.status, 401);
    assert.deepEqual(store.listCalls, []);
  });

  it("will not read a business id that is not one", async () => {
    const store = new FakeFinancialStore();
    const response = await handleFinanceReport(
      apiRequest("/api/businesses/../../etc/finance/report?preset=30d", "GET", {
        omitOrigin: true,
      }),
      deps(new FakeAuthClient(), store),
      "not-a-uuid",
    );
    assert.equal(response.status, 404);
    assert.equal((await errorOf(response)).message, FINANCE_BUSINESS_NOT_FOUND_MESSAGE);
    assert.deepEqual(store.listCalls, []);
  });

  it("refuses a period it cannot stand behind", async () => {
    for (const query of ["preset=fortnight", "from=2026-13-45", "to=not-a-day"]) {
      const response = await handleFinanceReport(
        apiRequest(`${REPORT_PATH}?${query}`, "GET"),
        deps(new FakeAuthClient(), new FakeFinancialStore()),
        BIZ_A,
      );
      assert.equal(response.status, 422, query);
      const error = await errorOf(response);
      assert.equal(error.code, "invalid_period");
      assert.deepEqual(
        (error.fields as Record<string, unknown>[]).map((field) => field.field),
        ["period"],
      );
    }
  });

  it("reads the period parameters it hands to the validator", () => {
    const parsed = readPeriodParams(
      apiRequest(`${REPORT_PATH}?preset=30d&currency=inr`, "GET"),
    );
    assert.deepEqual(parsed, { preset: "30d", from: null, to: null, currency: "inr" });

    const custom = readPeriodParams(
      apiRequest(`${REPORT_PATH}?from=2026-01-01&to=2026-03-31`, "GET"),
    );
    assert.deepEqual(custom, {
      preset: null,
      from: "2026-01-01",
      to: "2026-03-31",
      currency: null,
    });
  });

  it("reports a load failure without inventing an empty period", async () => {
    const store = new FakeFinancialStore();
    store.recordsResponse = { data: null, error: { code: "XX000", message: "backend offline" } };
    const response = await handleFinanceReport(
      apiRequest(`${REPORT_PATH}?preset=30d`, "GET"),
      deps(new FakeAuthClient(), store),
      BIZ_A,
    );
    assert.equal(response.status, 503);
    assert.equal((await errorOf(response)).code, "finance_unavailable");
  });

  it("fails closed when the client itself cannot be built", async () => {
    const response = await handleFinanceReport(
      apiRequest(`${REPORT_PATH}?preset=30d`, "GET"),
      {
        env: SUPABASE_ENV,
        today: () => TODAY,
        createClient: async () => {
          throw new Error("no project url");
        },
      },
      BIZ_A,
    );
    assert.equal(response.status, 503);
    assert.equal((await errorOf(response)).code, "auth_unavailable");
  });
});

describe("POST /api/businesses/[businessId]/finance/records", () => {
  function recordRequest(options: RequestOptions = {}): Request {
    return apiRequest(RECORDS_PATH, "POST", options);
  }

  it("records what the member asked for and returns the stored row", async () => {
    const store = new FakeFinancialStore();
    store.recordResponse = {
      data: [storeRow({ title: "Festival order", occurred_on: TODAY })],
      error: null,
    };
    const response = await handleFinanceRecord(
      recordRequest({ body: RECORD_BODY }),
      deps(new FakeAuthClient(), store),
      BIZ_A,
    );
    assert.equal(response.status, 201);

    const payload = await json(response);
    const record = payload.record as Record<string, unknown>;
    assert.equal(record.amountMinorUnits, 125_050);
    assert.equal(record.currency, "INR");
    assert.equal(record.occurredOn, TODAY);
    assert.equal(record.demonstration, false);
    assert.equal(store.recordCalls.length, 1);
    assert.equal(store.recordCalls[0].businessId, BIZ_A);
  });

  it("only answers POST", async () => {
    const response = await handleFinanceRecord(
      apiRequest(RECORDS_PATH, "GET"),
      deps(new FakeAuthClient(), new FakeFinancialStore()),
      BIZ_A,
    );
    assert.equal(response.status, 405);
    assert.equal(response.headers.get("allow"), FINANCE_RECORD_METHODS.join(", "));
  });

  it("refuses a browser that is not the site's own, or a body that is not JSON", async () => {
    const guards: Array<[RequestOptions, number, string]> = [
      [{ body: RECORD_BODY, omitOrigin: true }, 403, "untrusted_origin"],
      [{ body: RECORD_BODY, omitContentType: true }, 415, "unsupported_media_type"],
      [{ raw: "{not json", }, 400, "invalid_json"],
      [{ raw: "x".repeat(FINANCIAL_BODY_LIMIT_BYTES + 10) }, 413, "payload_too_large"],
    ];

    for (const [options, status, code] of guards) {
      const store = new FakeFinancialStore();
      const response = await handleFinanceRecord(recordRequest(options), deps(new FakeAuthClient(), store), BIZ_A);
      assert.equal(response.status, status, code);
      assert.equal((await errorOf(response)).code, code);
      assert.deepEqual(store.recordCalls, []);
    }
  });

  it("asks for a session before it writes", async () => {
    const store = new FakeFinancialStore();
    const response = await handleFinanceRecord(
      recordRequest({ body: RECORD_BODY }),
      deps(signedOut(new FakeAuthClient()), store),
      BIZ_A,
    );
    assert.equal(response.status, 401);
    assert.deepEqual(store.recordCalls, []);
  });

  it("maps each refusal onto its own status", async () => {
    const cases: Array<[{ data: unknown; error: unknown }, number, string]> = [
      [{ data: null, error: { message: "not_permitted" } }, 403, "not_permitted"],
      [{ data: null, error: { message: "financial_product_not_found" } }, 404, "product_not_found"],
      [{ data: null, error: { message: "financial_lead_not_found" } }, 404, "lead_not_found"],
      [{ data: null, error: { message: "sale_already_recorded_for_lead" } }, 409, "sale_duplicate"],
      [{ data: null, error: { message: "financial_date_in_future" } }, 422, "date_refused"],
      [{ data: null, error: { code: "23514" } }, 422, "invalid_input"],
      [{ data: null, error: { code: "42501" } }, 401, "unauthenticated"],
      [{ data: null, error: { code: "XX000", message: "surprise" } }, 503, "finance_unavailable"],
      [{ data: [], error: null }, 503, "finance_unavailable"],
    ];

    for (const [recordResponse, status, code] of cases) {
      const store = new FakeFinancialStore();
      store.recordResponse = recordResponse;
      const response = await handleFinanceRecord(
        recordRequest({ body: RECORD_BODY }),
        deps(new FakeAuthClient(), store),
        BIZ_A,
      );
      const error = await errorOf(response);
      assert.equal(response.status, status, `${JSON.stringify(recordResponse.error ?? "empty")} → ${code}`);
      assert.equal(error.code, code);
    }
  });

  it("keeps the member's own words when the amount is not a figure", async () => {
    const store = new FakeFinancialStore();
    const response = await handleFinanceRecord(
      recordRequest({ body: { ...RECORD_BODY, amount: "1250.555", title: "x" } }),
      deps(new FakeAuthClient(), store),
      BIZ_A,
    );
    assert.equal(response.status, 422);

    const error = await errorOf(response);
    const fields = (error.fields as Record<string, unknown>[]).map((field) => field.field);
    assert.deepEqual(fields, ["amount", "title"]);
    assert.deepEqual(store.recordCalls, []);
  });

  it("will not write to a business id that is not one", async () => {
    const store = new FakeFinancialStore();
    const response = await handleFinanceRecord(
      recordRequest({ body: RECORD_BODY }),
      deps(new FakeAuthClient(), store),
      "nope",
    );
    assert.equal(response.status, 404);
    assert.deepEqual(store.recordCalls, []);
  });

  it("refuses a demonstration flag in a stored write", async () => {
    const store = new FakeFinancialStore();
    const response = await handleFinanceRecord(
      recordRequest({ body: { ...RECORD_BODY, demonstration: true } }),
      deps(new FakeAuthClient(), store),
      BIZ_A,
    );
    assert.equal(response.status, 422);
    assert.equal((await errorOf(response)).code, "unsupported_field");
    assert.deepEqual(store.recordCalls, []);
  });
});

/* ------------------------------------------------------------------ */
/* Structural: the wiring the handlers cannot show                    */
/* ------------------------------------------------------------------ */

describe("finance wiring — insert-only, RLS-scoped, nothing anonymous", () => {
  const reportRoute = readSource("src/app/api/businesses/[businessId]/finance/report/route.ts");
  const recordsRoute = readSource(
    "src/app/api/businesses/[businessId]/finance/records/route.ts",
  );
  const adapter = readSource("src/lib/finance/client-adapter.ts");
  const endpoints = readSource("src/lib/finance/endpoints.ts");

  it("mounts exactly the two finance routes", () => {
    assert.ok(exists("src/app/api/businesses/[businessId]/finance/report/route.ts"));
    assert.ok(exists("src/app/api/businesses/[businessId]/finance/records/route.ts"));
    assert.equal(exists("src/app/api/businesses/[businessId]/finance/records/[id]/route.ts"), false);
  });

  it("declares both routes dynamic and hands them to the endpoint layer", () => {
    assert.match(reportRoute, /export const dynamic = "force-dynamic";/);
    assert.match(recordsRoute, /export const dynamic = "force-dynamic";/);
    assert.match(reportRoute, /handleFinanceReport\(request, deps\(\), businessId\)/);
    assert.match(recordsRoute, /handleFinanceRecord\(request, deps\(\), businessId\)/);
    assert.match(reportRoute, /asFinancialStore\(client\)/);
    assert.match(recordsRoute, /asFinancialStore\(client\)/);
  });

  it("exposes one read verb and one write verb, and never a mutation of a row", () => {
    assert.equal((reportRoute.match(/export async function (\w+)/g) ?? []).join(), "export async function GET");
    assert.equal((recordsRoute.match(/export async function (\w+)/g) ?? []).join(), "export async function POST");
    for (const source of [reportRoute, recordsRoute, endpoints, adapter]) {
      assert.equal(/\b(PUT|PATCH|DELETE)\b/.test(source), false);
    }
    assert.equal(/\bupdate\(|\bdelete\(/.test(adapter), false);
    assert.deepEqual(FINANCE_REPORT_METHODS, ["GET"]);
    assert.deepEqual(FINANCE_RECORD_METHODS, ["POST"]);
  });

  it("uses the server client only, never a service-role key", () => {
    assert.match(reportRoute, /createSupabaseServerClient\(\)/);
    for (const source of [reportRoute, recordsRoute, adapter]) {
      assert.equal(/SERVICE_ROLE|service_role|createServiceClient|adminClient/.test(source), false);
    }
  });

  it("scopes every ledger read to one business id", () => {
    const calls = adapter.match(/\.eq\("business_id", businessId\)/g) ?? [];
    assert.equal(calls.length, 4, "four reads, all scoped");
    assert.match(adapter, /from\("financial_transactions"\)/);
    assert.match(adapter, /rpc\("record_financial_transaction"/);
  });

  it("selects no estimated lead value and no demonstration column", () => {
    assert.equal(FINANCIAL_LEAD_REF_COLUMNS.includes("value_minor_units"), false);
    assert.equal(FINANCIAL_ENQUIRY_REF_COLUMNS.includes("value_minor_units"), false);
    assert.equal(FINANCIAL_RECORD_COLUMNS.includes("demonstration"), false);
    assert.deepEqual([...RECORD_FINANCIAL_RPC_ARGS], [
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
    ]);
    assert.equal(FINANCIAL_READ_LIMIT >= 200, true);
  });

  it("orders the ledger read by day then id, so a page is reproducible", () => {
    assert.match(adapter, /\.order\("occurred_on", \{ ascending: false \}\)/);
    assert.match(adapter, /\.order\("id", \{ ascending: false \}\)/);
  });

  it("keeps the write surface free of anything the server decides", () => {
    for (const forbidden of ["demonstration", "businessId", "business_id", "id", "recorded_by"]) {
      assert.equal(
        (CREATE_FINANCIAL_FIELDS as readonly string[]).includes(forbidden),
        false,
        `${forbidden} must not be sendable`,
      );
    }
  });

  it("migrations stay append-only and ordered behind the pipeline", () => {
    const names = fs
      .readdirSync(path.join(REPO_ROOT, "supabase/migrations"))
      .filter((name) => name.endsWith(".sql"))
      .sort();
    const pipeline = names.indexOf("20261121120000_enquiry_pipeline.sql");
    const finance = names.indexOf("20261122120000_financial_records.sql");
    assert.ok(pipeline >= 0, "the M10.4 migration is still there");
    assert.ok(finance > pipeline, "the ledger migration comes after it, not rewritten into it");
  });
});
