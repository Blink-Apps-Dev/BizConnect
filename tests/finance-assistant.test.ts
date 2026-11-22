/**
 * M10.5 — the financial answerer.
 *
 * The property worth testing is the one the brief insists on: an answer may
 * only ever restate figures the report layer already computed. So alongside the
 * per-topic expectations there is a whitelist test — every value the answerer
 * puts in front of the owner must be a string that can be reproduced from the
 * report itself, formatted with the same helpers the dashboard uses. If this
 * file ever computes a number, that test fails.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  ASSISTANT_DISCLAIMER,
  ASSISTANT_LABEL,
  SUGGESTED_QUESTIONS,
  answerFinancialQuestion,
  type AssistantAnswer,
} from "../src/lib/finance/assistant";
import { formatAmount, formatAmountChange, formatBasisPoints } from "../src/lib/finance/money";
import { resolvePeriod } from "../src/lib/finance/period";
import { buildFinancialReport } from "../src/lib/finance/report";
import type { FinancialRecord, FinancialReport } from "../src/lib/finance/types";

const REPO_ROOT = path.resolve(__dirname, "..", "..");
const TODAY = "2026-11-22";
const BIZ = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

const P1 = "11111111-1111-4111-8111-111111111111";
const P2 = "22222222-2222-4222-8222-222222222222";
const P3 = "33333333-3333-4333-8333-333333333333";

function record(over: Partial<FinancialRecord> & { id: string }): FinancialRecord {
  return {
    businessId: BIZ,
    kind: "sale",
    amountMinorUnits: 100_000,
    currency: "INR",
    occurredOn: "2026-11-05",
    title: "Record",
    productId: null,
    productName: null,
    leadId: null,
    category: null,
    note: null,
    demonstration: false,
    createdAt: "2026-11-05T09:00:00.000Z",
    ...over,
  };
}

/**
 * Four records inside the last-30-days window (two INR sales, materials and
 * rent) and one older sale that only the previous window can see, so a
 * comparison is real rather than implied.
 */
const BASE_RECORDS: FinancialRecord[] = [
  record({
    id: "r1",
    occurredOn: "2026-11-05",
    amountMinorUnits: 125_050,
    productId: P1,
    productName: "Handloom tote",
    title: "Market order",
  }),
  record({
    id: "r2",
    occurredOn: "2026-11-12",
    amountMinorUnits: 375_000,
    productId: P1,
    productName: "Handloom tote",
    title: "Festival order",
  }),
  record({
    id: "r3",
    occurredOn: "2026-10-20",
    amountMinorUnits: 90_000,
    productId: P2,
    productName: "Block-print runner",
    title: "Studio sale",
  }),
  record({
    id: "r4",
    occurredOn: "2026-11-08",
    kind: "expense",
    amountMinorUnits: 40_000,
    category: "materials",
    title: "Fabric",
  }),
  record({
    id: "r5",
    occurredOn: "2026-11-15",
    kind: "expense",
    amountMinorUnits: 15_000,
    category: "rent",
    title: "Studio rent",
  }),
];

function reportFor(
  records: readonly FinancialRecord[],
  preset: "30d" | "90d" | "12m" | "all" = "30d",
  today = TODAY,
): FinancialReport {
  const outcome = buildFinancialReport({
    records,
    period: resolvePeriod(preset, today),
  });
  assert.ok(outcome.ok, "the fixture report must build");
  return outcome.report;
}

const report = reportFor(BASE_RECORDS, "30d");
const wideReport = reportFor(BASE_RECORDS, "12m");
const emptyReport = reportFor(BASE_RECORDS, "30d", "2027-01-15");
const multiReport = reportFor(
  [
    ...BASE_RECORDS,
    record({ id: "r6", occurredOn: "2026-11-10", amountMinorUnits: 90_000, currency: "USD", title: "Export order" }),
  ],
  "30d",
);
const demoReport = reportFor(BASE_RECORDS.map((row) => ({ ...row, demonstration: true })), "30d");

function ask(question: string, target: FinancialReport = report): AssistantAnswer {
  return answerFinancialQuestion({ report: target, question });
}

/** Fixtures that must hold data; a null here is a broken fixture, not a result. */
function primaryOf(target: FinancialReport) {
  const group = target.primary;
  assert.ok(group, "the fixture must produce a primary currency group");
  return group;
}

function itemOf(label: string, target: FinancialReport = report) {
  const row = primaryOf(target).revenueByProduct.find((product) => product.label === label);
  assert.ok(row, `the fixture must hold a recorded sale for ${label}`);
  return row;
}

function monthOf(hasData: boolean, target: FinancialReport = report) {
  const point = primaryOf(target).series.find((entry) => entry.hasData === hasData);
  assert.ok(point, `the fixture must hold a month with hasData=${hasData}`);
  return point;
}

function comparable(target: FinancialReport) {
  const comparison = primaryOf(target).comparison;
  assert.equal(comparison.available, true, "the fixture needs a previous window with records");
  return comparison.available ? comparison : null;
}

function incomparable(target: FinancialReport) {
  const comparison = primaryOf(target).comparison;
  assert.equal(comparison.available, false, "the fixture needs an empty previous window");
  return comparison.available ? null : comparison;
}

/**
 * Every string the report itself can produce, formatted exactly the way the
 * dashboard formats it. The answerer is only allowed to draw from this set.
 */
function allowedValues(target: FinancialReport): Set<string> {
  const allowed = new Set<string>();
  for (const group of target.groups) {
    allowed.add(formatAmount(group.revenueMinorUnits, group.currency));
    allowed.add(formatAmount(group.expenseMinorUnits, group.currency));
    allowed.add(formatAmount(group.netProfitMinorUnits, group.currency));
    allowed.add(formatAmount(group.averageSaleMinorUnits, group.currency));
    allowed.add(String(group.saleCount));
    allowed.add(String(group.expenseCount));
    allowed.add(String(group.recordCount));
    allowed.add(String(group.monthsWithData));
    for (const point of group.series) {
      allowed.add(formatAmount(point.revenueMinorUnits, group.currency));
      allowed.add(formatAmount(point.expenseMinorUnits, group.currency));
      allowed.add(formatAmount(point.netProfitMinorUnits, group.currency));
      allowed.add(String(point.saleCount));
      allowed.add(String(point.expenseCount));
    }
    for (const product of group.revenueByProduct) {
      allowed.add(formatAmount(product.revenueMinorUnits, product.currency));
      allowed.add(formatBasisPoints(product.shareBasisPoints));
      allowed.add(String(product.saleCount));
    }
    for (const category of group.expensesByCategory) {
      allowed.add(formatAmount(category.amountMinorUnits, category.currency));
      allowed.add(formatBasisPoints(category.shareBasisPoints));
      allowed.add(String(category.count));
    }
    if (group.comparison.available) {
      allowed.add(formatAmount(group.comparison.previousRevenueMinorUnits, group.currency));
      allowed.add(formatAmount(group.comparison.previousExpenseMinorUnits, group.currency));
      allowed.add(formatAmount(group.comparison.previousNetProfitMinorUnits, group.currency));
      allowed.add(formatAmountChange(group.comparison.revenueChangeMinorUnits, group.currency));
      allowed.add(formatAmountChange(group.comparison.netProfitChangeMinorUnits, group.currency));
    } else {
      allowed.add(group.comparison.reason);
    }
  }
  allowed.add(String(target.recordCount));
  allowed.add(String(target.saleCount));
  allowed.add(String(target.expenseCount));
  allowed.add(String(target.unusableCount));
  allowed.add(target.period.preset);
  allowed.add(target.currencies.join(", ") || "none");
  allowed.add("0.00 INR");
  for (const insight of target.insights) allowed.add(insight.statement);
  return allowed;
}

const QUESTIONS = [
  ...SUGGESTED_QUESTIONS,
  "What was my revenue?",
  "How much did I spend?",
  "What is my profit?",
  "Am I in the red?",
  "What was the average sale?",
  "How many sales did I record?",
  "What does the Handloom tote earn?",
  "How was Nov 2026?",
  "How does this period compare with the last?",
  "Were any records excluded?",
  "Is a converted lead income?",
  "What do the numbers say?",
  "What period are these figures for?",
  "Which currency figures lead the page?",
];

/* ------------------------------------------------------------------ */
/* 1. It restates the report                                          */
/* ------------------------------------------------------------------ */

describe("financial answerer — only what the report computed", () => {
  it("names the period in every answer", () => {
    for (const question of QUESTIONS) {
      const answer = ask(question);
      assert.equal(answer.periodLabel, report.period.label, question);
    }
  });

  it("puts no value on screen that the report cannot reproduce", () => {
    for (const target of [report, wideReport, emptyReport, multiReport, demoReport]) {
      const allowed = allowedValues(target);
      for (const question of QUESTIONS) {
        const answer = ask(question, target);
        for (const figure of answer.figures) {
          assert.ok(allowed.has(figure.value), `${question} → ${figure.label}: ${figure.value}`);
        }
      }
    }
  });

  it("keeps the currency of every money answer", () => {
    const answer = ask("What was my revenue?");
    assert.equal(answer.currency, "INR");
    assert.ok(answer.headline.includes("INR"));
  });

  it("carries no currency claim when several are reported apart", () => {
    const answer = ask("What was my revenue?", multiReport);
    assert.equal(answer.currency, "");
    assert.equal(answer.figures.length, 2);
    assert.deepEqual(answer.figures.map((figure) => figure.label), ["INR", "USD"]);
  });

  it("never blends two currencies into one total", () => {
    const answer = ask("What was my revenue?", multiReport);
    const blended = formatAmount(
      multiReport.groups.reduce((total, group) => total + group.revenueMinorUnits, 0),
      "INR",
    );
    assert.ok(!answer.headline.includes(blended));
    assert.ok(!answer.detail.includes(blended));
    assert.match(answer.detail, /not added together|exchange rate/);
  });

  it("says the same amount the dashboard shows for revenue", () => {
    const group = primaryOf(report);
    const answer = ask("What was my revenue?");
    assert.equal(answer.basis, "computed");
    assert.ok(answer.headline.includes(formatAmount(group.revenueMinorUnits, group.currency)));
  });

  it("reports profit with the sales and expenses it was computed from", () => {
    const group = primaryOf(report);
    const answer = ask("What is my profit?");
    assert.equal(answer.topic, "profit");
    assert.ok(answer.headline.includes(formatAmount(group.netProfitMinorUnits, group.currency)));
    assert.deepEqual(
      answer.figures.map((figure) => figure.label),
      ["INR", "Recorded sales", "Recorded expenses"],
    );
    assert.equal(answer.figures[1].value, String(group.saleCount));
  });

  it("answers the expense total and the expense ranking differently", () => {
    assert.equal(ask("How much did I spend?").topic, "expenses");
    const ranked = ask("What did I spend most on?");
    assert.equal(ranked.topic, "expense_category");
    assert.ok(ranked.headline.includes("Materials"));
    assert.ok(ranked.headline.includes(formatAmount(40_000, "INR")));
  });

  it("gives the average sale as an integer minor-unit result, not an estimate", () => {
    const group = primaryOf(report);
    const answer = ask("What was the average sale?");
    assert.equal(answer.topic, "average_sale");
    assert.ok(answer.headline.includes(formatAmount(group.averageSaleMinorUnits, group.currency)));
    assert.match(answer.detail, /integer minor units/);
  });

  it("refuses an average over zero sales", () => {
    const expensesOnly = reportFor([BASE_RECORDS[3]], "30d");
    const answer = ask("What was the average sale?", expensesOnly);
    assert.equal(answer.basis, "insufficient");
    assert.equal(answer.figures.length, 0);
    assert.match(answer.headline, /no average to give/i);
  });

  it("counts records rather than guessing at volume", () => {
    const answer = ask("How many sales did I record?");
    assert.equal(answer.topic, "record_count");
    assert.equal(answer.figures[0].value, String(report.recordCount));
    assert.equal(answer.figures[1].value, String(report.saleCount));
  });

  it("states the window it is answering for", () => {
    const answer = ask("What period are these figures for?");
    assert.equal(answer.topic, "period");
    assert.ok(answer.headline.includes(report.period.label));
    assert.equal(
      answer.figures.find((figure) => figure.label === "Currencies")?.value,
      report.currencies.join(", "),
    );
  });
});

/* ------------------------------------------------------------------ */
/* 2. Products, categories and months                                 */
/* ------------------------------------------------------------------ */

describe("financial answerer — named entities", () => {
  it("ranks by recorded revenue and names the leader", () => {
    const answer = ask("Which item earned the most?");
    assert.equal(answer.topic, "best_product");
    assert.ok(answer.headline.includes("Handloom tote"));
    assert.ok(answer.detail.includes(formatBasisPoints(itemOf("Handloom tote").shareBasisPoints)));
  });

  it("answers a question about one item with that item's figures", () => {
    const product = itemOf("Handloom tote");
    const answer = ask("What does the Handloom tote earn?");
    assert.equal(answer.topic, "product");
    assert.equal(answer.figures[0].value, formatAmount(product.revenueMinorUnits, product.currency));
    assert.ok(!answer.headline.includes("Block-print runner"));
  });

  it("prefers the longest matching item name", () => {
    const ranked = reportFor(
      [
        record({ id: "a1", occurredOn: "2026-11-05", amountMinorUnits: 10_000, productId: P3, productName: "Tote" }),
        record({ id: "a2", occurredOn: "2026-11-06", amountMinorUnits: 90_000, productId: P1, productName: "Handloom tote" }),
      ],
      "30d",
    );
    const answer = ask("how much did the handloom tote earn", ranked);
    assert.equal(answer.topic, "product");
    assert.ok(answer.headline.includes(formatAmount(90_000, "INR")));
    assert.ok(!answer.headline.includes(formatAmount(10_000, "INR")));
  });

  it("answers a month from the series the chart draws", () => {
    const point = monthOf(true);
    const answer = ask(`How was ${point.label}?`);
    assert.equal(answer.topic, "month");
    assert.ok(answer.headline.includes(formatAmount(point.revenueMinorUnits, "INR")));
    assert.equal(answer.figures.length, 3);
  });

  it("refuses a month with no records", () => {
    const blank = monthOf(false);
    const answer = ask(`How was ${blank.label}?`);
    assert.equal(answer.basis, "insufficient");
    assert.ok(answer.headline.includes(blank.label));
    assert.equal(answer.figures.length, 0);
  });

  it("answers a category by its own figures", () => {
    const answer = ask("how much did rent cost?");
    assert.equal(answer.topic, "expense_category");
    assert.ok(answer.headline.includes(formatAmount(15_000, "INR")));
  });
});

/* ------------------------------------------------------------------ */
/* 3. Comparisons are only shown when they exist                      */
/* ------------------------------------------------------------------ */

describe("financial answerer — comparisons", () => {
  it("compares with the previous window when it holds records", () => {
    const comparison = comparable(report);
    assert.ok(comparison);
    const answer = ask("How does this period compare with the last?");
    assert.equal(answer.topic, "comparison");
    assert.equal(answer.basis, "computed");
    assert.ok(
      answer.figures.some((figure) => figure.value === formatAmountChange(comparison.revenueChangeMinorUnits, "INR")),
    );
    assert.ok(answer.headline.includes("+4,100.50 INR"));
  });

  it("refuses to invent a change when the previous window is empty", () => {
    const comparison = incomparable(wideReport);
    assert.ok(comparison);
    const answer = ask("How does this period compare with the last?", wideReport);
    assert.equal(answer.basis, "insufficient");
    assert.ok(answer.detail.includes(comparison.reason));
    assert.ok(!/%/.test(answer.headline + answer.detail));
    assert.ok(!answer.headline.includes("growth"));
  });

  it("never uses a percentage anywhere in a comparison answer", () => {
    for (const target of [report, wideReport]) {
      const answer = ask("How does this period compare with the last?", target);
      assert.ok(!/%/.test(answer.headline), answer.headline);
    }
  });
});

/* ------------------------------------------------------------------ */
/* 4. Honest refusals                                                 */
/* ------------------------------------------------------------------ */

describe("financial answerer — refusals", () => {
  it("explains an empty period instead of showing zeros", () => {
    assert.equal(emptyReport.primary, null);
    for (const question of ["What was my revenue?", "What did I spend most on?", "What is my profit?"]) {
      const answer = ask(question, emptyReport);
      assert.equal(answer.basis, "insufficient", question);
      assert.equal(answer.figures.length, 0, question);
      assert.ok(answer.headline.includes(emptyReport.period.label), question);
    }
  });

  it("suggests a wider window, and says so differently for demo data", () => {
    assert.match(ask("What was my revenue?", emptyReport).detail, /wider period|record the sale/);
    const demoEmpty = reportFor(
      BASE_RECORDS.map((row) => ({ ...row, demonstration: true })),
      "30d",
      "2027-01-15",
    );
    assert.match(ask("What was my revenue?", demoEmpty).detail, /demonstration dataset/);
  });

  it("refuses a question that is not about recorded money", () => {
    for (const question of [
      "What should I post on Instagram this week?",
      "Who won the cricket match?",
      "Write me an email to my supplier",
    ]) {
      const answer = ask(question);
      assert.equal(answer.basis, "not_financial", question);
      assert.equal(answer.figures.length, 0, question);
    }
  });

  it("asks for a question when none was given", () => {
    const answer = ask("   ");
    assert.equal(answer.basis, "not_financial");
    assert.match(answer.headline, /Ask a question/);
  });

  it("counts excluded records instead of hiding them", () => {
    const withBadRow = reportFor(
      [...BASE_RECORDS, record({ id: "r7", occurredOn: "2026-11-18", amountMinorUnits: -1, title: "Broken row" })],
      "30d",
    );
    assert.equal(withBadRow.unusableCount, 1);
    const answer = ask("Were any records excluded?", withBadRow);
    assert.equal(answer.topic, "excluded_records");
    assert.ok(answer.headline.includes("1 stored record"));
    assert.equal(answer.figures[1].value, "1");
  });

  it("says a converted lead is not income", () => {
    const answer = ask("Is a converted lead income?");
    assert.equal(answer.topic, "lead_is_not_income");
    assert.match(answer.headline, /^No\./);
    assert.match(answer.detail, /proves nothing about payment/);
  });

  it("keeps lead-value language out of every money answer", () => {
    for (const question of QUESTIONS) {
      const answer = ask(question);
      const text = `${answer.headline} ${answer.detail}`;
      assert.ok(!/lead value|estimated value|expected revenue/i.test(text), question);
    }
  });

  it("lists the computed observations with their own statements", () => {
    const answer = ask("What do the numbers say?");
    assert.equal(answer.topic, "insights");
    assert.equal(answer.figures.length, report.insights.length);
    assert.ok(report.insights.length > 0);
  });
});

/* ------------------------------------------------------------------ */
/* 5. Determinism, wording, architecture                              */
/* ------------------------------------------------------------------ */

describe("financial answerer — is a rule layer, and says so", () => {
  it("is deterministic for the same report and question", () => {
    for (const question of QUESTIONS) {
      assert.deepEqual(ask(question), ask(question), question);
    }
  });

  it("disclaims a live model in the copy the UI shows", () => {
    assert.match(ASSISTANT_LABEL, /[Rr]ule-based/);
    assert.match(ASSISTANT_DISCLAIMER, /No language model is connected/);
    assert.match(ASSISTANT_DISCLAIMER, /no figure is calculated in this layer/);
  });

  it("suggests only questions this report can answer", () => {
    for (const question of QUESTIONS) {
      const answer = ask(question);
      assert.ok(answer.followUps.length > 0, question);
      for (const followUp of answer.followUps) {
        const next = ask(followUp);
        assert.notEqual(next.basis, "not_financial", `${question} → ${followUp}`);
      }
    }
  });

  it("suggests only answerable questions for an empty period too", () => {
    for (const question of QUESTIONS) {
      const answer = ask(question, emptyReport);
      for (const followUp of answer.followUps) {
        assert.notEqual(ask(followUp, emptyReport).basis, "not_financial", followUp);
      }
    }
  });

  it("does no arithmetic of its own", () => {
    const source = fs.readFileSync(
      path.join(REPO_ROOT, "src/lib/finance/assistant.ts"),
      "utf8",
    );
    for (const forbidden of [
      "BigInt",
      "Math.round",
      "parseFloat",
      "parseInt",
      "toFixed",
      "/ 100",
      "* 100",
      "new Date",
      "Date.now",
      "Math.random",
    ]) {
      assert.ok(!source.includes(forbidden), `assistant.ts must not contain ${forbidden}`);
    }
  });

  it("reads no data of its own", () => {
    const source = fs.readFileSync(
      path.join(REPO_ROOT, "src/lib/finance/assistant.ts"),
      "utf8",
    );
    for (const forbidden of ["supabase", "fetch(", "client-adapter", "from \"./service\"", "localStorage"]) {
      assert.ok(!source.includes(forbidden), `assistant.ts must not reach for ${forbidden}`);
    }
    assert.match(source, /from "\.\/money"/);
    assert.match(source, /from "\.\/types"/);
  });

  it("is mounted in the same view as the dashboard, not a separate dashboard", () => {
    const view = fs.readFileSync(
      path.join(REPO_ROOT, "src/app/components/views/FinanceView.tsx"),
      "utf8",
    );
    assert.match(view, /FinanceAssistant/);
    assert.match(view, /FinanceDashboard/);
    assert.ok(!/SecondDashboard|FinanceDashboardTwo/.test(view));
  });

  it("answers the same figures the dashboard's own components are given", () => {
    const answer = ask("What was my revenue?", demoReport);
    assert.equal(answer.basis, "computed");
    assert.ok(answer.headline.includes(formatAmount(500_050, "INR")));
    assert.equal(demoReport.source, "demo");
    assert.equal(demoReport.demonstration, true);
  });
});
