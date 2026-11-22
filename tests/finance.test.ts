/**
 * Milestone 10.5 — Financial Intelligence.
 *
 * These tests are the financial-integrity contract: money is only ever an
 * integer count of minor units, a period is only ever a pair of calendar days,
 * a report is built only from recorded sale and expense rows, an estimate from
 * the M10.4 pipeline never becomes income, and the demonstration dataset is
 * deterministic, labelled and never blended with stored records.
 *
 * The pure layer (`src/lib/finance/*`) is exercised directly with `node --test`;
 * the API layer and the mounted views are asserted structurally in the same
 * file so a rule cannot be dropped without a failure.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  MAX_AMOUNT_MINOR_UNITS,
  averageMinorUnits,
  basisPoints,
  divideRoundHalfUp,
  formatAmount,
  formatAmountChange,
  formatBasisPoints,
  formatMinorUnits,
  isValidAmount,
  netProfitMinorUnits,
  parseMoneyToMinorUnits,
  rowToMinorUnits,
  sumMinorUnits,
} from "../src/lib/finance/money";
import {
  MAX_PERIOD_DAYS,
  daysBetween,
  describePeriod,
  formatDay,
  isIsoDate,
  monthKeysBetween,
  monthLabel,
  periodInPeriod,
  previousPeriod,
  resolvePeriod,
  shiftDays,
  validatePeriodInput,
} from "../src/lib/finance/period";
import {
  EARLIEST_OCCURRED_ON,
  FINANCIAL_BODY_LIMIT_BYTES,
  FINANCIAL_TITLE_MAX_LENGTH,
  validatePeriodQuery,
  validateRecordInput,
} from "../src/lib/finance/validation";
import { buildFinancialReport } from "../src/lib/finance/report";
import {
  DEMO_DATASET_LABEL,
  DEMO_FINANCE_OVERLAY_KEY,
  DEMO_MODE_PILL,
  demoFinancialRecordCount,
  demoFinancialRecords,
  demoOverlayId,
  demoOverlayRecord,
  demoRecordFingerprint,
  isDuplicateDemoRecord,
  mergeDemoRecords,
  parseDemoOverlay,
} from "../src/lib/finance/demo";
import {
  EXPENSE_CATEGORIES,
  FINANCIAL_KINDS,
  PERIOD_PRESETS,
  isExpenseCategory,
  isFinancialKind,
  type FinancialInput,
  type FinancialPeriod,
  type FinancialRecord,
} from "../src/lib/finance/types";

const REPO_ROOT = path.resolve(__dirname, "..", "..");

function readSource(relative: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relative), "utf8");
}

/**
 * A source file with its comments stripped, for scans that must assert what the
 * code does rather than what its documentation says.
 */
function codeOnly(source: string): string {
  return source
    .split("\n")
    .filter((line) => !/^\s*(\/\/|\/\*|\*)/.test(line))
    .join("\n");
}

const BIZ = "11111111-1111-4111-8111-111111111111";
const PRODUCT = "33333333-3333-4333-8333-333333333333";
const LEAD = "44444444-4444-4444-8444-444444444444";
const TODAY = "2026-11-22";

function record(overrides: Partial<FinancialRecord> & { id: string }): FinancialRecord {
  return {
    businessId: BIZ,
    kind: "sale",
    amountMinorUnits: 100_000,
    currency: "INR",
    occurredOn: "2026-11-05",
    title: "Recorded item",
    productId: null,
    productName: null,
    leadId: null,
    category: null,
    note: null,
    demonstration: false,
    createdAt: null,
    ...overrides,
  };
}

function windowOf(from: string | null, to: string | null): FinancialPeriod {
  return { from, to, preset: "all", label: "custom range" };
}

function accepted(input: unknown, today = TODAY): FinancialInput {
  const result = validateRecordInput(input, { today });
  if (!result.ok) {
    assert.fail(`expected the payload to be accepted, got ${result.code}: ${result.message}`);
  }
  return result.value;
}

function rejected(input: unknown, today = TODAY) {
  const result = validateRecordInput(input, { today });
  if (result.ok) {
    assert.fail(`expected the payload to be refused, got ${JSON.stringify(result.value)}`);
  }
  return result;
}

/* ------------------------------------------------------------------ */
/* Integer money                                                      */
/* ------------------------------------------------------------------ */

describe("finance money — integer minor units only", () => {
  it("parses a decimal string into minor units without floating point", () => {
    assert.deepEqual(parseMoneyToMinorUnits("1250.50"), { ok: true, minorUnits: 125_050 });
    assert.deepEqual(parseMoneyToMinorUnits("1250.5"), { ok: true, minorUnits: 125_050 });
    assert.deepEqual(parseMoneyToMinorUnits("0.99"), { ok: true, minorUnits: 99 });
    assert.deepEqual(parseMoneyToMinorUnits("1250"), { ok: true, minorUnits: 125_000 });
    assert.deepEqual(parseMoneyToMinorUnits("  50 "), { ok: true, minorUnits: 5_000 });
  });

  it("treats an empty amount as a free item rather than a missing one", () => {
    assert.deepEqual(parseMoneyToMinorUnits(""), { ok: true, minorUnits: 0 });
  });

  it("refuses anything that would have to be rounded or reinterpreted", () => {
    for (const bad of ["-5", "1.234", "1e3", "1,250.50", "12.50.50", "abc", "INR 100", "100.", ".50"]) {
      assert.equal(parseMoneyToMinorUnits(bad).ok, false, `${bad} must not become an amount`);
    }
  });

  it("refuses a null or undefined amount at the parse boundary", () => {
    assert.equal(parseMoneyToMinorUnits(null).ok, false);
    assert.equal(parseMoneyToMinorUnits(undefined).ok, false);
  });

  it("caps an accepted amount at the database ceiling", () => {
    assert.equal(parseMoneyToMinorUnits(String(MAX_AMOUNT_MINOR_UNITS / 100)).ok, true);
    assert.equal(parseMoneyToMinorUnits("99999999999999999").ok, false);
  });

  it("renders minor units as a labelled, grouped display figure", () => {
    assert.equal(formatMinorUnits(125_050, "INR"), "1,250.50 INR");
    assert.equal(formatMinorUnits(0, "INR"), "0.00 INR");
    assert.equal(formatMinorUnits(99, "usd"), "0.99 USD");
    assert.equal(formatMinorUnits(125_050, ""), "1,250.50 INR");
    assert.equal(formatMinorUnits(-300, "INR"), "-3.00 INR");
    assert.equal(formatMinorUnits(12_345_678_900, "INR"), "123,456,789.00 INR");
    assert.equal(formatAmount(125_050, "INR"), "1,250.50 INR");
  });

  it("reads a bigint column as an integer or reports it unusable", () => {
    assert.equal(rowToMinorUnits(125_050), 125_050);
    assert.equal(rowToMinorUnits("125050"), 125_050);
    assert.equal(rowToMinorUnits(0), 0);
    assert.equal(rowToMinorUnits(-5), null);
    assert.equal(rowToMinorUnits(12.5), null);
    assert.equal(rowToMinorUnits("12.50"), null);
    assert.equal(rowToMinorUnits("1e7"), null);
    assert.equal(rowToMinorUnits(null), null);
    assert.equal(rowToMinorUnits("9007199254740993"), null);
  });

  it("sums only trustworthy amounts", () => {
    assert.equal(sumMinorUnits([100, 200, 300]), 600);
    assert.equal(sumMinorUnits([]), 0);
    assert.equal(sumMinorUnits([100, -5, 1.5, Number.NaN, 200]), 300);
  });

  it("lets only profit be negative", () => {
    assert.equal(netProfitMinorUnits(500_000, 250_000), 250_000);
    assert.equal(netProfitMinorUnits(250_000, 500_000), -250_000);
    assert.equal(netProfitMinorUnits(0, 0), 0);
  });

  it("divides with exact integer rounding, half up", () => {
    assert.equal(divideRoundHalfUp(250_100, 2), 125_050);
    assert.equal(divideRoundHalfUp(1, 2), 1);
    assert.equal(divideRoundHalfUp(872_500, 6), 145_417);
    assert.equal(divideRoundHalfUp(0, 5), 0);
    assert.equal(divideRoundHalfUp(100, 0), 0);
    assert.equal(divideRoundHalfUp(100, -2), 0);
    assert.equal(averageMinorUnits(872_500, 6), 145_417);
    assert.equal(averageMinorUnits(100, 0), 0);
  });

  it("expresses a share as integer basis points and says when there is no data", () => {
    assert.equal(basisPoints(5_000, 10_000), 5_000);
    assert.equal(basisPoints(1, 3), 3_333);
    assert.equal(basisPoints(2, 3), 6_667);
    assert.equal(basisPoints(15_000, 10_000), 15_000);
    assert.equal(basisPoints(-5_000, 10_000), -5_000);
    assert.equal(basisPoints(500, 0), null);
    assert.equal(formatBasisPoints(null), "no data");
    assert.equal(formatBasisPoints(5_000), "50.00%");
    assert.equal(formatBasisPoints(3_333), "33.33%");
    assert.equal(formatBasisPoints(15_000), "150.00%");
    assert.equal(formatBasisPoints(-5_000), "-50.00%");
  });

  it("labels a change figure and says so when nothing moved", () => {
    assert.equal(formatAmountChange(125_000, "INR"), "+1,250.00 INR");
    assert.equal(formatAmountChange(-30_000, "INR"), "-300.00 INR");
    assert.equal(formatAmountChange(0, "INR"), "no change INR");
  });

  it("recognises a storable amount", () => {
    assert.equal(isValidAmount(0), true);
    assert.equal(isValidAmount(125_050), true);
    assert.equal(isValidAmount(-1), false);
    assert.equal(isValidAmount(1.5), false);
    assert.equal(isValidAmount(Number.MAX_SAFE_INTEGER), false);
    assert.equal(isValidAmount("100"), false);
    assert.equal(isValidAmount(MAX_AMOUNT_MINOR_UNITS + 1), false);
  });

  it("keeps the kind and category vocabularies closed", () => {
    assert.deepEqual([...FINANCIAL_KINDS], ["sale", "expense"]);
    assert.equal(isFinancialKind("sale"), true);
    assert.equal(isFinancialKind("Sale"), false);
    assert.equal(isFinancialKind("refund"), false);
    assert.equal(isExpenseCategory("materials"), true);
    assert.equal(isExpenseCategory("office snacks"), false);
    assert.ok(EXPENSE_CATEGORIES.includes("other"));
  });
});

/* ------------------------------------------------------------------ */
/* Reporting periods                                                  */
/* ------------------------------------------------------------------ */

describe("finance periods — inclusive calendar days, timezone-proof", () => {
  it("accepts only real days", () => {
    assert.equal(isIsoDate("2026-11-22"), true);
    assert.equal(isIsoDate("2024-02-29"), true);
    assert.equal(isIsoDate("2023-02-29"), false);
    assert.equal(isIsoDate("2026-13-01"), false);
    assert.equal(isIsoDate("2026-11-31"), false);
    assert.equal(isIsoDate("2026-11-1"), false);
    assert.equal(isIsoDate("2026-11-22T00:00:00Z"), false);
    assert.equal(isIsoDate(20_261_122), false);
  });

  it("counts days inclusively", () => {
    assert.equal(daysBetween("2026-11-01", "2026-11-01"), 1);
    assert.equal(daysBetween("2026-02-01", "2026-02-28"), 28);
    assert.equal(daysBetween("2026-11-02", "2026-11-01"), null);
    assert.equal(daysBetween("nope", "2026-11-01"), null);
  });

  it("shifts days across month and year boundaries", () => {
    assert.equal(shiftDays("2026-03-01", -1), "2026-02-28");
    assert.equal(shiftDays("2026-01-01", -1), "2025-12-31");
    assert.equal(shiftDays("2026-02-28", 1), "2026-03-01");
    assert.equal(shiftDays("2024-02-28", 1), "2024-02-29");
    assert.equal(shiftDays("nonsense", 3), null);
  });

  it("resolves each preset against the day the report is read", () => {
    assert.deepEqual(resolvePeriod("30d", TODAY), {
      from: "2026-10-24", to: TODAY, preset: "30d", label: "last 30 days",
    });
    assert.equal(resolvePeriod("90d", TODAY).from, "2026-08-25");
    assert.equal(resolvePeriod("12m", TODAY).from, "2025-12-01");
    assert.equal(resolvePeriod("12m", TODAY).to, TODAY);
    assert.deepEqual(resolvePeriod("all", TODAY), {
      from: null, to: null, preset: "all", label: "all recorded time",
    });
    for (const preset of PERIOD_PRESETS) {
      assert.equal(PERIOD_PRESETS.includes(preset), true);
    }
  });

  it("falls back to the whole ledger when the reference day is nonsense", () => {
    assert.deepEqual(resolvePeriod("30d", "not-a-day"), resolvePeriod("all", "not-a-day"));
  });

  it("never lets a month clamp roll a period into the wrong month", () => {
    assert.equal(resolvePeriod("12m", "2026-03-31").from, "2025-04-01");
    assert.equal(resolvePeriod("12m", "2026-12-31").from, "2026-01-01");
  });

  it("lists every month a window spans, across a year boundary", () => {
    assert.deepEqual(monthKeysBetween("2025-12-01", "2026-02-10"), ["2025-12", "2026-01", "2026-02"]);
    assert.deepEqual(monthKeysBetween("2026-11-01", "2026-11-30"), ["2026-11"]);
    assert.deepEqual(monthKeysBetween("2026-02-10", "2025-12-01"), []);
    assert.equal(monthLabel("2026-11"), "Nov 2026");
    assert.equal(formatDay("2026-11-22"), "22 Nov 2026");
  });

  it("computes the previous window of exactly the same length", () => {
    const period = resolvePeriod("30d", TODAY);
    const previous = previousPeriod(period);
    assert.ok(previous);
    assert.equal(previous.from, "2026-09-24");
    assert.equal(previous.to, "2026-10-23");
    assert.equal(daysBetween(previous.from, previous.to), daysBetween(period.from!, period.to!));

    const quarter = resolvePeriod("90d", TODAY);
    const quarterPrevious = previousPeriod(quarter);
    assert.ok(quarterPrevious);
    assert.equal(
      daysBetween(quarterPrevious.from, quarterPrevious.to),
      daysBetween(quarter.from!, quarter.to!),
    );
  });

  it("refuses to name a previous window for all recorded time", () => {
    assert.equal(previousPeriod(resolvePeriod("all", TODAY)), null);
  });

  it("tests membership of a window on both ends", () => {
    const period = windowOf("2026-11-01", "2026-11-30");
    assert.equal(periodInPeriod("2026-11-01", period), true);
    assert.equal(periodInPeriod("2026-11-30", period), true);
    assert.equal(periodInPeriod("2026-10-31", period), false);
    assert.equal(periodInPeriod("2026-12-01", period), false);
    assert.equal(periodInPeriod("2026-11-15", windowOf(null, null)), true);
    assert.equal(periodInPeriod("not-a-day", windowOf(null, null)), false);
  });

  it("describes a window for headings and answers", () => {
    assert.equal(describePeriod(windowOf("2026-11-01", "2026-11-30")), "1 Nov 2026 – 30 Nov 2026");
    assert.equal(describePeriod(resolvePeriod("all", TODAY)), "all recorded time");
  });

  it("validates a custom window instead of repairing it", () => {
    assert.equal(validatePeriodInput("2026-01-01", "2026-12-31").ok, true);
    assert.equal(validatePeriodInput("2026-11-02", "2026-11-01").ok, false);
    assert.equal(validatePeriodInput("2020-01-01", "2026-01-01").ok, false);
    assert.equal(validatePeriodInput("2026-13-01", null).ok, false);
    assert.equal(validatePeriodInput(null, null).ok, true);
    const open = validatePeriodInput(null, "2026-06-30");
    assert.ok(open.ok);
    assert.equal(open.value.from, null);
    assert.equal(open.value.to, "2026-06-30");
    assert.equal(MAX_PERIOD_DAYS, 731);
    assert.equal(
      validatePeriodInput("2026-01-01", shiftDays("2026-01-01", MAX_PERIOD_DAYS)).ok,
      false,
    );
  });

  it("reads a period from query parameters, preset first", () => {
    const preset = validatePeriodQuery({ preset: "30d" }, TODAY);
    assert.ok(preset.ok);
    assert.equal(preset.period.from, "2026-10-24");

    const custom = validatePeriodQuery({ from: "2026-11-01", to: "2026-11-30" }, TODAY);
    assert.ok(custom.ok);
    assert.equal(custom.period.preset, "all");
    assert.equal(custom.period.label, "custom range");

    assert.equal(validatePeriodQuery({ preset: "week" }, TODAY).ok, false);
    assert.equal(validatePeriodQuery({ from: "2026-11-30", to: "2026-11-01" }, TODAY).ok, false);
    assert.ok(validatePeriodQuery({}, TODAY).ok);
  });
});

/* ------------------------------------------------------------------ */
/* Record input validation                                            */
/* ------------------------------------------------------------------ */

describe("finance validation — what a client may file", () => {
  it("accepts a sale and converts its decimal string once", () => {
    const value = accepted({
      kind: "sale",
      amount: "1499.00",
      currency: "inr",
      occurredOn: "2026-11-10",
      title: "Summer Floral Dress",
      productId: PRODUCT,
      leadId: LEAD,
    });
    assert.equal(value.kind, "sale");
    assert.equal(value.amountMinorUnits, 149_900);
    assert.equal(value.currency, "INR");
    assert.equal(value.occurredOn, "2026-11-10");
    assert.equal(value.title, "Summer Floral Dress");
    assert.equal(value.productId, PRODUCT);
    assert.equal(value.leadId, LEAD);
    assert.equal(value.category, null);
    assert.equal(value.note, null);
  });

  it("accepts an expense with a category and a note", () => {
    const value = accepted({
      kind: "expense",
      amount: "425.50",
      currency: "INR",
      occurredOn: "2026-11-01",
      title: "Fabric order",
      category: "materials",
      note: "Two rolls, invoiced by the mill.",
    });
    assert.equal(value.amountMinorUnits, 42_550);
    assert.equal(value.category, "materials");
    assert.equal(value.note, "Two rolls, invoiced by the mill.");
  });

  it("collapses whitespace in the description", () => {
    const value = accepted({
      kind: "sale",
      amount: "100",
      currency: "INR",
      occurredOn: "2026-11-01",
      title: "  Counter   sale  ",
    });
    assert.equal(value.title, "Counter sale");
    assert.equal(value.amountMinorUnits, 10_000);
  });

  it("limits the JSON body to the documented size", () => {
    assert.equal(FINANCIAL_BODY_LIMIT_BYTES, 4_096);
  });

  it("refuses a field that is not on the field ladder", () => {
    for (const extra of [
      { demonstration: true },
      { businessId: BIZ },
      { amountMinorUnits: 100 },
      { id: "anything" },
      { archived: true },
      { revenue: 100 },
    ]) {
      const result = rejected({
        kind: "sale",
        amount: "100",
        currency: "INR",
        occurredOn: "2026-11-01",
        title: "Anything",
        ...extra,
      });
      assert.equal(result.code, "unsupported_field");
      assert.deepEqual(result.errors, []);
    }
  });

  it("refuses anything that is not a JSON object", () => {
    for (const bad of [null, undefined, [], "sale", 42, true]) {
      assert.equal(rejected(bad).code, "invalid_input");
    }
  });

  it("requires a kind of sale or expense", () => {
    assert.equal(rejected({ kind: "refund" }).errors.some((error) => error.field === "kind"), true);
    assert.equal(
      rejected({ kind: "revenue" }).message,
      "Only a recorded sale counts as revenue; choose sale or expense.",
    );
    assert.equal(
      accepted({ kind: " SALE ", amount: "10", currency: "INR", occurredOn: "2026-11-01", title: "Sale" }).kind,
      "sale",
    );
  });

  it("refuses a zero, negative, over-precise or floating-point amount", () => {
    for (const amount of ["0", "0.00", "-5", "1.234", "1e3", 1250.5, ""]) {
      const result = rejected({
        kind: "sale", amount, currency: "INR", occurredOn: "2026-11-01", title: "Sale",
      });
      assert.equal(
        result.errors.some((error) => error.field === "amount"),
        true,
        `${String(amount)} must be refused`,
      );
    }
    assert.equal(
      accepted({ kind: "sale", amount: "0.01", currency: "INR", occurredOn: "2026-11-01", title: "Sale" })
        .amountMinorUnits,
      1,
    );
  });

  it("holds the currency to a known three-letter code", () => {
    const currencyRefused = (currency: unknown): boolean => rejected({
      kind: "sale", amount: "10", currency, occurredOn: "2026-11-01", title: "Sale",
    }).errors.some((error) => error.field === "currency");

    assert.equal(currencyRefused("RUPEES"), true);
    assert.equal(currencyRefused("XYZ"), true);
    assert.equal(currencyRefused(""), true);
    assert.equal(currencyRefused(undefined), true);
    assert.equal(currencyRefused(999), true);
    assert.equal(
      accepted({
        kind: "sale", amount: "10", currency: " usd ", occurredOn: "2026-11-01", title: "Sale",
      }).currency,
      "USD",
    );
  });

  it("refuses a future date, an unsupported year, or a day that is not real", () => {
    const base = { kind: "sale", amount: "10", currency: "INR" };
    assert.equal(
      rejected({ ...base, occurredOn: "2027-05-01", title: "Sale" }).message,
      "A financial record cannot be dated in the future.",
    );
    assert.equal(
      rejected({ ...base, occurredOn: "1999-12-31", title: "Sale" }).message,
      `Use ${EARLIEST_OCCURRED_ON} or later.`,
    );
    assert.equal(
      rejected({ ...base, occurredOn: "2026-02-30", title: "Sale" })
        .errors.some((error) => error.field === "occurredOn"),
      true,
    );
    assert.equal(
      rejected({ ...base, title: "Sale" }).errors.some((error) => error.field === "occurredOn"),
      true,
    );
    assert.ok(accepted({ ...base, occurredOn: TODAY, title: "Sale" }));
  });

  it("bounds the description and the note", () => {
    const base = { kind: "sale", amount: "10", currency: "INR", occurredOn: "2026-11-01" };
    assert.equal(rejected({ ...base, title: "a" }).errors.some((e) => e.field === "title"), true);
    assert.equal(
      rejected({ ...base, title: "x".repeat(FINANCIAL_TITLE_MAX_LENGTH + 1) })
        .errors.some((e) => e.field === "title"),
      true,
    );
    assert.equal(
      rejected({ ...base, title: "Sale", note: "y".repeat(501) }).errors.some((e) => e.field === "note"),
      true,
    );
    assert.equal(
      rejected({ ...base, title: "Sale", category: "office snacks" })
        .errors.some((e) => e.field === "category"),
      true,
    );
  });

  it("keeps a reference honest about what it points at", () => {
    const sale = { kind: "sale", amount: "10", currency: "INR", occurredOn: "2026-11-01", title: "Sale" };
    assert.ok(accepted({ ...sale, productId: PRODUCT, leadId: LEAD }));
    assert.equal(
      rejected({ ...sale, productId: "prod_floral" }).errors.some((e) => e.field === "productId"),
      true,
    );
    assert.equal(rejected({ ...sale, leadId: "not-a-uuid" }).message, "That lead reference is not valid.");
    assert.ok(accepted({ ...sale, productId: "", leadId: null }));
  });

  it("applies the cross-field rules that protect the totals", () => {
    const expense = { kind: "expense", amount: "10", currency: "INR", occurredOn: "2026-11-01", title: "Cost" };
    assert.equal(
      rejected({ ...expense, productId: PRODUCT }).errors.some((e) => e.field === "productId"),
      true,
    );
    assert.equal(
      rejected({ ...expense, leadId: LEAD }).errors.some((e) => e.field === "leadId"),
      true,
    );
    assert.equal(
      rejected({ ...expense, leadId: LEAD }).message,
      "Only a recorded sale can be filed against a lead.",
    );
    assert.ok(accepted({ ...expense, category: "rent" }));
  });

  it("reports every field problem at once and leads with the first", () => {
    const result = rejected({
      kind: "sale",
      amount: "-1",
      currency: "RUPEES",
      occurredOn: "2027-01-01",
      title: "a",
    });
    const fields = result.errors.map((error) => error.field);
    assert.deepEqual(fields, ["amount", "currency", "occurredOn", "title"]);
    assert.equal(result.code, "invalid_input");
    assert.equal(result.message, result.errors[0].message);
  });
});

function reportFor(
  rows: readonly FinancialRecord[],
  period: FinancialPeriod = windowOf("2026-11-01", "2026-11-30"),
  extra: { preferredCurrency?: string | null; pipeline?: readonly { productLabel: string; enquiries: number; convertedLeads: number }[] } = {},
) {
  const outcome = buildFinancialReport({ records: rows, period, ...extra });
  if (!outcome.ok) assert.fail(`the report was refused: ${outcome.message}`);
  return outcome.report;
}

function primary(report: ReturnType<typeof reportFor>) {
  assert.ok(report.primary, "expected a currency group");
  return report.primary;
}

/* ------------------------------------------------------------------ */
/* The report                                                          */
/* ------------------------------------------------------------------ */

describe("finance report — only recorded rows become figures", () => {
  it("refuses a request that mixes demonstration and stored records", () => {
    const outcome = buildFinancialReport({
      records: [
        record({ id: "a", demonstration: false }),
        record({ id: "b", demonstration: true, occurredOn: "2026-11-06" }),
      ],
      period: windowOf("2026-11-01", "2026-11-30"),
    });
    assert.equal(outcome.ok, false);
    if (outcome.ok) return;
    assert.equal(outcome.reason, "mixed_sources");
    assert.match(outcome.message, /Choose one source/);
  });

  it("says which source every figure came from", () => {
    const stored = reportFor([record({ id: "a" }), record({ id: "b", kind: "expense", amountMinorUnits: 50_000 })]);
    assert.equal(stored.source, "stored");
    assert.equal(stored.demonstration, false);

    const demo = reportFor([record({ id: "c", demonstration: true })]);
    assert.equal(demo.source, "demo");
    assert.equal(demo.demonstration, true);
  });

  it("adds only sales into revenue and only expenses into costs", () => {
    const report = reportFor([
      record({ id: "s1", amountMinorUnits: 149_900 }),
      record({ id: "s2", amountMinorUnits: 89_900 }),
      record({ id: "e1", kind: "expense", amountMinorUnits: 42_500 }),
      record({ id: "e2", kind: "expense", amountMinorUnits: 18_900 }),
    ]);
    const group = primary(report);
    assert.equal(group.revenueMinorUnits, 239_800);
    assert.equal(group.expenseMinorUnits, 61_400);

    assert.equal(report.saleCount, 2);
    assert.equal(report.expenseCount, 2);
    assert.equal(report.recordCount, 4);
  });

  it("computes net profit and the mean sale as integers", () => {
    const report = reportFor([
      record({ id: "s1", amountMinorUnits: 100_000 }),
      record({ id: "s2", amountMinorUnits: 100_001 }),
      record({ id: "s3", amountMinorUnits: 100_002 }),
      record({ id: "e1", kind: "expense", amountMinorUnits: 1 }),
    ]);
    const group = primary(report);
    assert.equal(group.netProfitMinorUnits, 300_002);
    assert.equal(group.averageSaleMinorUnits, 100_001);
    assert.equal(formatAmount(group.averageSaleMinorUnits, group.currency), "1,000.01 INR");

  });

  it("shows a loss as a loss and an average with no sales as none", () => {
    const loss = reportFor([
      record({ id: "e1", kind: "expense", amountMinorUnits: 500_000 }),
      record({ id: "s1", amountMinorUnits: 100_000 }),
    ]);
    assert.equal(primary(loss).netProfitMinorUnits, -400_000);
    assert.equal(formatAmount(primary(loss).netProfitMinorUnits, "INR"), "-4,000.00 INR");

    const expensesOnly = reportFor([record({ id: "e2", kind: "expense", amountMinorUnits: 10 })]);
    assert.equal(primary(expensesOnly).averageSaleMinorUnits, 0);
    assert.equal(primary(expensesOnly).saleCount, 0);
  });

  it("keeps two currencies apart instead of inventing a blended total", () => {
    const report = reportFor([
      record({ id: "i1", amountMinorUnits: 150_000 }),
      record({ id: "u1", amountMinorUnits: 20_000, currency: "USD", occurredOn: "2026-11-07" }),
      record({ id: "u2", kind: "expense", amountMinorUnits: 5_000, currency: "USD", occurredOn: "2026-11-08" }),
    ]);
    assert.equal(report.singleCurrency, false);
    assert.deepEqual(report.currencies, ["INR", "USD"]);
    assert.equal(report.groups.length, 2);
    assert.equal(primary(report).currency, "USD");
    assert.equal(primary(report).revenueMinorUnits, 20_000);
    assert.equal(primary(report).netProfitMinorUnits, 15_000);
    assert.equal(reportFor([
      record({ id: "i1", amountMinorUnits: 150_000 }),
      record({ id: "u1", amountMinorUnits: 20_000, currency: "USD" }),
    ], windowOf("2026-11-01", "2026-11-30"), { preferredCurrency: "inr" }).primary?.currency, "INR");

  });

  it("states out loud which currencies were left out of the headline figures", () => {
    const report = reportFor([
      record({ id: "i1", amountMinorUnits: 150_000 }),
      record({ id: "u1", amountMinorUnits: 20_000, currency: "USD", occurredOn: "2026-11-07" }),
    ]);
    const note = report.insights.find((insight) => insight.id === "other-currencies");
    assert.ok(note);
    assert.equal(note.kind, "observation");
    assert.match(note.statement, /not added into INR/);
    assert.match(note.evidence.join(" "), /USD: 1 sale and 0 expense records/);
  });

  it("reports only the window it was asked for, both ends included", () => {
    const rows = [
      record({ id: "before", amountMinorUnits: 999_999, occurredOn: "2026-10-31" }),
      record({ id: "first", amountMinorUnits: 10_000, occurredOn: "2026-11-01" }),
      record({ id: "last", amountMinorUnits: 20_000, occurredOn: "2026-11-30" }),
      record({ id: "after", amountMinorUnits: 888_888, occurredOn: "2026-12-01" }),
    ];
    const report = reportFor(rows);
    assert.equal(report.recordCount, 2);
    assert.equal(primary(report).revenueMinorUnits, 30_000);
    assert.equal(reportFor(rows, windowOf(null, null)).recordCount, 4);
    assert.equal(reportFor(rows, windowOf("2026-12-01", null)).recordCount, 1);
    assert.equal(reportFor(rows, windowOf(null, "2026-10-31")).saleCount, 1);
  });

  it("excludes a row it cannot trust and says how many were excluded", () => {
    const report = reportFor([
      record({ id: "good", amountMinorUnits: 10_000 }),
      record({ id: "float", amountMinorUnits: 10_000.5 }),
      record({ id: "negative", amountMinorUnits: -1 }),
      record({ id: "bad-day", occurredOn: "2026-11-31" }),
      record({ id: "bad-currency", currency: "inr" }),
      record({ id: "bad-kind", kind: "refund" as "sale" }),
      record({ id: "missing-flag", demonstration: undefined as unknown as boolean }),
    ]);
    assert.equal(report.recordCount, 1);
    assert.equal(primary(report).revenueMinorUnits, 10_000);
    assert.equal(report.unusableCount, 6);
    const note = report.insights.find((insight) => insight.id === "excluded-records");
    assert.ok(note);
    assert.match(note.statement, /6 stored records were excluded/);
  });

  it("renders an honest empty report instead of a zero-filled one", () => {
    const report = reportFor(
      [record({ id: "old", occurredOn: "2025-01-05" })],
      windowOf("2026-11-01", "2026-11-30"),
    );
    assert.equal(report.primary, null);
    assert.equal(report.recordCount, 0);
    assert.equal(report.source, "none");
    assert.deepEqual(report.currencies, []);
    assert.deepEqual(report.groups, []);
    assert.deepEqual(report.insights, []);
    assert.equal(report.unusableCount, 0);

    const nothing = reportFor([]);
    assert.equal(nothing.source, "none");
    assert.equal(nothing.demonstration, false);
  });

  it("puts a month with no record on the axis as a real zero", () => {
    const report = reportFor(
      [
        record({ id: "nov", occurredOn: "2026-11-10" }),
        record({ id: "sep", occurredOn: "2026-09-10", amountMinorUnits: 30_000 }),
      ],
      windowOf("2026-09-01", "2026-11-30"),
    );
    const series = primary(report).series;
    assert.deepEqual(series.map((point) => point.label), ["Sep 2026", "Oct 2026", "Nov 2026"]);
    assert.equal(series[1].hasData, false);

    assert.equal(series[1].revenueMinorUnits, 0);
    assert.equal(series[1].netProfitMinorUnits, 0);
    assert.equal(series[0].revenueMinorUnits, 30_000);
    assert.equal(series[2].saleCount, 1);
    assert.equal(primary(report).monthsWithData, 2);
  });

  it("spans twelve months for the twelve-month preset", () => {
    const report = reportFor(demoFinancialRecords(BIZ, TODAY), resolvePeriod("12m", TODAY));
    const series = primary(report).series;
    assert.equal(series.length, 12);
    assert.equal(series[0].month, "2025-12");
    assert.equal(series[11].month, "2026-11");
    assert.equal(report.saleCount + report.expenseCount, 57);
    assert.ok(series.every((point) => point.hasData));
  });

  it("groups recorded revenue by catalogue item, largest first", () => {
    const report = reportFor([
      record({ id: "p1", amountMinorUnits: 149_900, productId: PRODUCT, productName: "Summer Floral Dress" }),
      record({ id: "p2", amountMinorUnits: 149_900, productId: PRODUCT, productName: "Summer Floral Dress" }),
      record({ id: "p3", amountMinorUnits: 89_900, productId: LEAD, productName: "Classic Cotton Kurti" }),
      record({ id: "p4", amountMinorUnits: 69_900 }),
      record({ id: "p5", amountMinorUnits: 12_000, productId: "55555555-5555-4555-8555-555555555555" }),
      record({ id: "e6", kind: "expense", amountMinorUnits: 1_000, productId: null }),
    ]);
    const rows = primary(report).revenueByProduct;
    assert.deepEqual(rows.map((row) => row.label), [
      "Summer Floral Dress",
      "Classic Cotton Kurti",
      "Sale without a catalogue item",
      "Item no longer in the catalogue",
    ]);
    assert.deepEqual(rows.map((row) => row.revenueMinorUnits), [299_800, 89_900, 69_900, 12_000]);
    assert.deepEqual(rows.map((row) => row.saleCount), [2, 1, 1, 1]);

    const total = rows.reduce((sum, row) => sum + row.revenueMinorUnits, 0);
    assert.equal(total, 471_600);
    assert.equal(rows[0].shareBasisPoints, 6_357);
    const shares = rows.reduce((sum, row) => sum + row.shareBasisPoints, 0);
    assert.ok(Math.abs(shares - 10_000) <= 2, `independent rounding stays within a basis point or two, got ${shares}`);
    assert.ok(rows.every((row) => row.currency === "INR"));
  });

  it("names the concentration risk only when one item really carries the period", () => {
    const report = reportFor([
      record({ id: "a", amountMinorUnits: 400_000, productId: PRODUCT, productName: "Summer Floral Dress" }),
      record({ id: "b", amountMinorUnits: 100_000, productId: LEAD, productName: "Classic Cotton Kurti" }),
    ]);
    assert.ok(report.insights.some((insight) => insight.id === "revenue-concentration"));
    assert.ok(report.insights.some((insight) => insight.id === "concentration-review"));

    const spread = reportFor([
      record({ id: "c", amountMinorUnits: 125_000, productId: PRODUCT, productName: "Summer Floral Dress" }),
      record({ id: "d", amountMinorUnits: 125_000, productId: LEAD, productName: "Classic Cotton Kurti" }),
      record({ id: "e", amountMinorUnits: 125_000, productName: "Premium Casual Set" }),
      record({ id: "f", amountMinorUnits: 125_000, productName: "Everyday Cotton Top" }),
    ]);
    assert.equal(spread.insights.some((insight) => insight.id === "revenue-concentration"), false);
  });

  it("groups expenses by category and counts an uncategorised row as other", () => {
    const report = reportFor([
      record({ id: "x1", kind: "expense", amountMinorUnits: 60_000, category: "rent" }),
      record({ id: "x2", kind: "expense", amountMinorUnits: 42_500, category: "materials" }),
      record({ id: "x3", kind: "expense", amountMinorUnits: 12_400 }),
      record({ id: "x4", kind: "expense", amountMinorUnits: 1_000, category: "nonsense" as "rent" }),
      record({ id: "s1", amountMinorUnits: 10_000 }),
    ]);
    const rows = primary(report).expensesByCategory;
    assert.deepEqual(rows.map((row) => row.label), ["Rent & space", "Materials", "Other"]);
    assert.deepEqual(rows.map((row) => row.amountMinorUnits), [60_000, 42_500, 13_400]);
    assert.deepEqual(rows.map((row) => row.count), [1, 1, 2]);
    assert.equal(primary(report).expenseMinorUnits, 115_900);
    assert.equal(report.expenseCount, 4);
  });

  it("compares with the previous window of exactly the same length", () => {
    const report = reportFor(
      [
        record({ id: "cur", amountMinorUnits: 100_000, occurredOn: "2026-11-10" }),
        record({ id: "prev", amountMinorUnits: 80_000, occurredOn: "2026-10-20" }),
        record({ id: "far", amountMinorUnits: 500_000, occurredOn: "2026-08-01" }),
      ],
      windowOf("2026-11-01", "2026-11-30"),
    );
    const comparison = primary(report).comparison;
    assert.equal(comparison.available, true);
    if (!comparison.available) return;
    assert.equal(comparison.previousLabel, "2 Oct 2026 – 31 Oct 2026");
    assert.equal(comparison.previousRevenueMinorUnits, 80_000);
    assert.equal(comparison.revenueChangeMinorUnits, 20_000);

    assert.equal(comparison.previousExpenseMinorUnits, 0);
    assert.equal(comparison.netProfitChangeMinorUnits, 20_000);
    assert.equal(comparison.currency, "INR");
    assert.ok(report.insights.some((insight) => insight.id === "revenue-change"));
  });

  it("refuses a change figure when the previous window is empty", () => {
    const report = reportFor([record({ id: "only", amountMinorUnits: 100_000 })]);
    const comparison = primary(report).comparison;
    assert.equal(comparison.available, false);
    if (comparison.available) return;
    assert.match(comparison.reason, /Nothing was recorded in INR during 2 Oct 2026 – 31 Oct 2026/);
    assert.match(comparison.reason, /no change instead of a growth figure/);
    assert.ok(report.insights.some((insight) => insight.id === "no-comparison"));
    assert.equal(report.insights.some((insight) => insight.id === "revenue-change"), false);
  });

  it("refuses a change figure for an open-ended period too", () => {
    const report = reportFor([record({ id: "any" })], windowOf(null, null));
    const comparison = primary(report).comparison;
    assert.equal(comparison.available, false);
    if (comparison.available) return;
    assert.match(comparison.reason, /has no fixed length/);
  });

  it("reports a shortfall as a shortfall, with the figures beside it", () => {
    const report = reportFor([
      record({ id: "e1", kind: "expense", amountMinorUnits: 500_000, category: "materials" }),
      record({ id: "s1", amountMinorUnits: 100_000, occurredOn: "2026-11-08" }),
    ]);
    const shortfall = report.insights.find((insight) => insight.id === "negative-profit");
    assert.ok(shortfall);
    assert.equal(shortfall.kind, "observation");
    assert.match(shortfall.evidence.join(" "), /1,000\.00 INR revenue against 5,000\.00 INR expenses/);
    assert.ok(report.insights.some((insight) => insight.id === "profit-review"));
    assert.equal(
      report.insights.find((insight) => insight.id === "profit-review")?.kind,
      "recommendation",
    );
  });

  it("says when there are too few recorded sales to describe a trend", () => {
    const report = reportFor([record({ id: "single", amountMinorUnits: 100_000 })]);
    const thin = report.insights.find((insight) => insight.id === "thin-data");
    assert.ok(thin);
    assert.match(thin.evidence.join(" "), /1 recorded sale and 0 recorded expenses/);
    assert.match(thin.evidence.join(" "), /1 calendar month with data/);
  });

  it("grounds every insight and never dresses a suggestion up as a fact", () => {
    const report = reportFor(demoFinancialRecords(BIZ, TODAY), resolvePeriod("90d", TODAY));
    assert.ok(report.insights.length > 0);
    for (const insight of report.insights) {
      assert.ok(["observation", "recommendation"].includes(insight.kind));
      assert.ok(insight.evidence.length > 0, `${insight.id} has no evidence`);
      assert.ok(insight.evidence.every((line) => line.trim().length > 0));
      assert.match(insight.statement, /\S/);
    }
    assert.ok(report.insights.some((insight) => insight.id === "best-product"));
    assert.equal(report.insights.some((insight) => /will|next quarter|expected/.test(
      insight.statement.toLowerCase(),
    )), false, "no insight may predict or promise income");
  });

  it("shows enquiry interest without turning it into revenue", () => {
    const report = reportFor(
      [record({ id: "other", amountMinorUnits: 100_000, productId: PRODUCT, productName: "Classic Cotton Kurti" })],
      windowOf("2026-11-01", "2026-11-30"),
      { pipeline: [{ productLabel: "Summer Floral Dress", enquiries: 4, convertedLeads: 1 }] },
    );
    const gap = report.insights.find((insight) => insight.id.startsWith("enquiry-gap-summer-floral-dress"));
    assert.ok(gap);
    assert.match(gap.statement, /has enquiries but no recorded sale/);
    assert.match(gap.evidence.join(" "), /4 enquiries and 1 converted lead/);
    assert.match(gap.evidence.join(" "), /a converted lead is an estimate, not a recorded sale/);
    assert.equal(report.saleCount, 1);
    assert.equal(primary(report).revenueMinorUnits, 100_000);
    assert.equal(report.insights.some((insight) => insight.id.endsWith("-review-summer-floral-dress")), true);
  });

  it("leaves the pipeline out when the caller did not read it", () => {
    const report = reportFor([record({ id: "only" })]);
    assert.equal(report.insights.some((insight) => insight.id.startsWith("enquiry-gap")), false);
  });

  it("is deterministic: the same rows give the same report, in any order", () => {
    const rows = demoFinancialRecords(BIZ, TODAY);
    const period = resolvePeriod("90d", TODAY);
    const first = reportFor(rows, period);
    const second = reportFor(rows, period);
    assert.deepEqual(first, second);

    const shuffled = [...rows].reverse();
    assert.deepEqual(reportFor(shuffled, period), first);
  });

  it("never reads a lead or enquiry estimate as income", () => {
    const sources = codeOnly(
      ["money", "period", "report", "validation", "demo", "types"]
        .map((name) => readSource(`src/lib/finance/${name}.ts`))
        .join("\n"),
    );
    assert.equal(/value_minor_units|potentialValueInr/.test(sources), false);
    assert.equal(/parseFloat|toFixed|Math\.random|Date\.now/.test(sources), false,
      "no floating-point money maths and no nondeterminism in the finance layer");
  });
});

/* ------------------------------------------------------------------ */
/* The demonstration dataset                                          */
/* ------------------------------------------------------------------ */

describe("finance demo — deterministic, labelled, quarantined", () => {
  it("regenerates identical rows every time", () => {
    const first = demoFinancialRecords(BIZ, TODAY);
    const second = demoFinancialRecords(BIZ, TODAY);
    assert.deepEqual(first, second);
    assert.ok(first.length > 40);
    assert.equal(new Set(first.map((row) => row.id)).size, first.length);
    assert.equal(first.every((row) => /^demo_fin_\d{3}$/.test(row.id)), true);
  });

  it("labels every row as demonstration data and keeps it in one business", () => {
    const rows = demoFinancialRecords("biz_bloom_boutique", TODAY);
    assert.equal(rows.every((row) => row.demonstration === true), true);
    assert.equal(rows.every((row) => row.businessId === "biz_bloom_boutique"), true);
    assert.equal(rows.every((row) => row.leadId === null), true);
    assert.equal(rows.every((row) => row.createdAt === `${TODAY}T00:00:00.000Z`), true);
  });

  it("holds every row to the same rules the API enforces", () => {
    for (const row of demoFinancialRecords(BIZ, TODAY)) {
      assert.ok(isFinancialKind(row.kind));
      assert.equal(isValidAmount(row.amountMinorUnits), true);
      assert.ok(row.amountMinorUnits > 0);
      assert.match(row.currency, /^[A-Z]{3}$/);
      assert.equal(isIsoDate(row.occurredOn), true);
      assert.equal(row.occurredOn <= TODAY, true, `${row.id} is dated in the future`);
      assert.ok(row.title.trim().length >= 2);
      if (row.kind === "expense") {
        assert.equal(row.category === null || isExpenseCategory(row.category), true);
      }
    }
  });

  it("keeps the shape of the ledger whatever day it is read", () => {
    const days = ["2026-01-01", "2026-02-10", "2026-03-31", "2026-11-22", "2027-06-30"];
    const counts = days.map((day) => demoFinancialRecordCount(BIZ, day));
    assert.deepEqual(counts, counts.map(() => counts[0]));
    for (const day of days) {
      const report = reportFor(demoFinancialRecords(BIZ, day), resolvePeriod("30d", day));
      assert.ok(report.saleCount > 0, `${day}: the last-30-days view must not be empty`);
      assert.ok(report.expenseCount > 0);
      assert.equal(report.source, "demo");
      assert.equal(report.demonstration, true);
    }
  });

  it("totals the rupee ledger to the same figures every run", () => {
    const report = reportFor(demoFinancialRecords(BIZ, TODAY), resolvePeriod("12m", TODAY));
    const group = primary(report);
    assert.equal(group.currency, "INR");
    assert.equal(group.revenueMinorUnits, 4_050_000);
    assert.equal(group.expenseMinorUnits, 1_320_300);
    assert.equal(group.netProfitMinorUnits, 2_729_700);
    assert.equal(group.saleCount, 26);
    assert.equal(group.expenseCount, 29);
    assert.equal(group.monthsWithData, 12);
    assert.deepEqual(report.currencies, ["INR", "USD"]);
    assert.equal(report.groups.length, 2);
    assert.equal(report.groups.find((row) => row.currency === "USD")?.revenueMinorUnits, 2_830_000);
    assert.equal(report.groups.find((row) => row.currency === "USD")?.recordCount, 2);
  });

  it("has a slow month on purpose, so a loss is demonstrable", () => {
    const rows = demoFinancialRecords(BIZ, TODAY);
    const months = new Map<string, number>();
    for (const row of rows) {
      if (row.currency !== "INR") continue;
      const key = row.occurredOn.slice(0, 7);
      const delta = row.kind === "sale" ? row.amountMinorUnits : -row.amountMinorUnits;
      months.set(key, (months.get(key) ?? 0) + delta);
    }
    const losing = [...months].filter(([, net]) => net < 0);
    assert.equal(losing.length, 1);
    const report = reportFor(rows, windowOf(`${losing[0][0]}-01`, `${losing[0][0]}-28`));
    assert.ok(report.insights.some((insight) => insight.id === "negative-profit"));
  });

  it("gives a hand-added demonstration row a content-based id, twice is once", () => {
    const input: FinancialInput = {
      kind: "sale",
      amountMinorUnits: 125_000,
      currency: "INR",
      occurredOn: "2026-11-02",
      title: "Counter sale",
      productId: null,
      leadId: null,
      category: null,
      note: null,
    };
    const other: FinancialInput = { ...input, amountMinorUnits: 125_100 };
    assert.equal(demoOverlayId(input), demoOverlayId({ ...input }));
    assert.notEqual(demoOverlayId(input), demoOverlayId(other));
    assert.match(demoOverlayId(input), /^demo_fin_manual_[0-9a-f]{8}$/);

    const seeded = demoFinancialRecords(BIZ, TODAY);
    const row = demoOverlayRecord(BIZ, input, { createdAt: `${TODAY}T00:00:00.000Z` });
    assert.equal(row.demonstration, true);
    assert.equal(row.id, demoOverlayId(input));

    const once = mergeDemoRecords(seeded, [row]);
    assert.equal(once.length, seeded.length + 1);
    assert.equal(isDuplicateDemoRecord(once, row), true);
    assert.equal(isDuplicateDemoRecord(once, demoOverlayRecord(BIZ, other)), false);
    const twice = mergeDemoRecords(once, [row]);
    assert.deepEqual(twice, once);
  });

  it("reads back only this business's own demonstration overlay", () => {
    const row = demoOverlayRecord(BIZ, {
      kind: "expense",
      amountMinorUnits: 40_000,
      currency: "INR",
      occurredOn: "2026-11-01",
      title: "Studio rent",
      productId: null,
      leadId: null,
      category: "rent",
      note: null,
    });
    const foreign = "22222222-2222-4222-8222-222222222222";
    const stored = JSON.parse(JSON.stringify([
      row,
      { ...row, id: "demo_fin_001" },
      { ...row, id: "demo_fin_manual_bbbbbbbb", businessId: foreign },
      { ...row, id: "demo_fin_manual_cccccccc", demonstration: false },
      { ...row, id: "real_fin_001" },
      { ...row, id: "demo_fin_manual_dddddddd", amountMinorUnits: 0 },
      { ...row, id: "demo_fin_manual_eeeeeeee", occurredOn: "tomorrow" },
    ]));
    const rows = parseDemoOverlay(stored, BIZ);
    assert.deepEqual(rows.map((entry) => entry.id), [row.id]);
    assert.equal(rows.every((entry) => entry.businessId === BIZ), true);
    assert.equal(rows.every((entry) => entry.demonstration === true), true);
    assert.equal(parseDemoOverlay("not an array", BIZ).length, 0);
    assert.equal(parseDemoOverlay(null, BIZ).length, 0);
  });

  it("refuses to blend the demonstration ledger with the business's own", () => {
    const rows = demoFinancialRecords(BIZ, TODAY);
    const stored: FinancialRecord = { ...record({ id: "real_fin_001" }), businessId: BIZ };
    const outcome = buildFinancialReport({
      records: [...rows, stored],
      period: resolvePeriod("12m", TODAY),
    });
    assert.equal(outcome.ok, false);
    if (!outcome.ok) {
      assert.equal(outcome.reason, "mixed_sources");
      assert.match(outcome.message, /Choose one source/);
    }
  });

  it("keeps the overlay inside the demonstration totals, never the stored ones", () => {
    const seeded = demoFinancialRecords(BIZ, TODAY);
    const merged = mergeDemoRecords(seeded, [demoOverlayRecord(BIZ, {
      kind: "sale",
      amountMinorUnits: 100_000,
      currency: "INR",
      occurredOn: "2026-11-03",
      title: "Counter sale",
      productId: null,
      leadId: null,
      category: null,
      note: null,
    })]);
    const report = reportFor(merged, resolvePeriod("12m", TODAY));
    assert.equal(report.source, "demo");
    assert.equal(report.demonstration, true);
    assert.equal(report.recordCount, seeded.length + 1);
    assert.equal(primary(report).revenueMinorUnits, 4_050_000 + 100_000);
  });

});

describe("finance views — one dashboard, honest at a phone's width", () => {
  const charts = codeOnly(readSource("src/app/components/finance/FinanceCharts.tsx"));
  const facts = codeOnly(readSource("src/app/components/finance/FinanceFacts.tsx"));
  const view = codeOnly(readSource("src/app/components/views/FinanceView.tsx"));
  const page = codeOnly(readSource("src/app/page.tsx"));
  const sidebar = codeOnly(readSource("src/app/components/layout/Sidebar.tsx"));

  it("clips the data tables in a wrapper rather than on the table itself", () => {
    // A `<table>` ignores `sr-only`'s width, so its min-content width would push
    // the whole page wider than a phone and Chrome shrinks the layout viewport.
    assert.equal(/<table className="sr-only">/.test(charts), false);
    assert.match(charts, /<div className="sr-only">\s*<table>/);
    assert.equal(
      (charts.match(/<div className="sr-only">/g) ?? []).length,
      (charts.match(/<table>/g) ?? []).length,
    );
  });

  it("gives every hidden table its own caption", () => {
    assert.equal((charts.match(/<caption>/g) ?? []).length, (charts.match(/<table>/g) ?? []).length);
  });

  it("lets a wide chart scroll instead of widening the page", () => {
    assert.match(charts, /className="overflow-x-auto" tabIndex=\{0\} role="group"/);
    assert.match(charts, /Scroll to see every month/);
  });

  it("draws figures only from the shared minor-unit formatters", () => {
    for (const source of [charts, facts]) {
      assert.equal(/toFixed\(/.test(source), false);
      assert.equal(/parseFloat\(/.test(source), false);
    }
    assert.match(charts, /formatMinorUnits\(/);
    assert.match(facts, /formatAmount\(/);
  });

  it("mounts exactly one dashboard and one assistant", () => {
    assert.equal((view.match(/<FinanceDashboard/g) ?? []).length, 1);
    assert.equal((view.match(/<FinanceAssistant/g) ?? []).length, 1);
  });

  it("adds one navigation entry, not a second financial surface", () => {
    assert.equal((page.match(/\n\s*finance:/g) ?? []).length, 1);
    assert.equal((sidebar.match(/id: "finance"/g) ?? []).length, 1);
  });

  it("names both record sources in the copy the owner reads", () => {
    assert.match(view, /Demonstration dataset/);
    assert.match(view, /Stored ledger/);
  });
});
