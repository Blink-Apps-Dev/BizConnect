/**
 * M10.5 — the financial question answerer, and what it is not.
 *
 * **No model is connected here.** This is a deterministic set of rules that
 * reads the already-computed `FinancialReport` and says what those figures say.
 * The UI states that too, because a deterministic response must never be
 * presented as a live model.
 *
 * The reason this layer exists separately from `report.ts` is a hard rule in the
 * brief — *an authoritative financial total must never be calculated by a model*.
 * So this file contains no addition, no division and no rounding. It selects
 * which computed figure answers the question, formats it with the same
 * `money.ts` helpers the dashboard uses, and refuses when the report does not
 * hold what was asked. A number cannot be invented here because there is no way
 * to produce one in this file: every value is read off the report and formatted.
 *
 * Four refusals matter most:
 *
 *   - **Mixed currencies.** When a period holds more than one currency there is
 *     no such thing as *the* revenue figure, so the answer gives one line per
 *     currency and says the amounts are not added together.
 *   - **No records.** An empty period gets an explanation and a suggestion,
 *     never a confident zero.
 *   - **No previous window.** A comparison question returns the reason the
 *     report could not compare, instead of an invented percentage.
 *   - **Not a financial question.** Off-topic questions are refused rather than
 *     answered from general knowledge, which would look like business insight.
 *
 * Scope is inherited: the report it is handed came from a ledger read that row
 * level security already filtered to one business this caller belongs to, and
 * this file adds no data access of its own. Another business's figures are not
 * reachable through it, and nothing here is sent anywhere.
 */

import { formatAmount, formatAmountChange, formatBasisPoints } from "./money";
import {
  EXPENSE_CATEGORY_LABELS,
  type CategoryExpense,
  type CurrencyGroup,
  type FinancialReport,
  type ProductRevenue,
  type ReportSeriesPoint,
} from "./types";

/* ------------------------------------------------------------------ */
/* Vocabulary                                                         */
/* ------------------------------------------------------------------ */

export type AssistantTopic =
  | "revenue"
  | "expenses"
  | "profit"
  | "average_sale"
  | "record_count"
  | "best_product"
  | "product"
  | "expense_category"
  | "month"
  | "comparison"
  | "excluded_records"
  | "lead_is_not_income"
  | "insights"
  | "period"
  | "not_financial";

/** How the answer was produced, shown to the owner rather than hidden. */
export type AssistantBasis = "computed" | "insufficient" | "not_financial";

export interface AssistantFigure {
  label: string;
  /** Already formatted with the currency it belongs to. */
  value: string;
}

export interface AssistantAnswer {
  question: string;
  topic: AssistantTopic;
  basis: AssistantBasis;
  /** The direct answer, in one line. */
  headline: string;
  /** The reasoning or the caveat, in computed wording only. */
  detail: string;
  figures: AssistantFigure[];
  /** The period the answer is true for. Never omitted. */
  periodLabel: string;
  /** The currency the figures are in, or empty when several are reported. */
  currency: string;
  /** Questions this same report can also answer. */
  followUps: string[];
  /**
   * Which dataset the answered figures came from, stated on every turn so a
   * demonstration number can never be read as ledger money. `unknown` means the
   * caller could not prove it and the answer says so out loud.
   */
  source: AssistantSourceKind;
}

/**
 * The single place the source claim is made. `report.source` only describes
 * the rows that fell inside the window, so an empty period reports `"none"`
 * and cannot say where its (absent) figures came from; the caller's declared
 * source is used for that case. A declaration that contradicts a non-empty
 * report loses to the report, because the report is what the figures were
 * actually built from.
 */
function sourceFor(request: AssistantRequest): { kind: AssistantSourceKind; note: string } {
  const declared = request.source ?? "unknown";
  const fromReport = request.report.source;
  const kind: AssistantSourceKind = fromReport === "none" ? declared : fromReport;

  if (kind === "demo") {
    return {
      kind,
      note: "Demonstration dataset — these figures are labelled example records, not your stored ledger.",
    };
  }
  if (kind === "stored") {
    return {
      kind,
      note: "Your stored ledger — recorded by this business, not demonstration rows.",
    };
  }
  return {
    kind,
    note: "The dataset behind these figures was not identified when the question was asked, so this answer may be from either the demonstration set or a stored ledger.",
  };
}

/** Appended to the reasoning so the dataset is always stated with the figure. */
function withSource(detail: string, note: string): string {
  return `${detail} ${note}`;
}

/** What a view claims is on screen, and what the answer must be grounded in. */
export interface AssistantContext {
  businessId: string;
  periodLabel: string;
  source: "demo" | "stored";
}

export type ContextVerdict =
  | { ok: true }
  | { ok: false; reason: "no_report" | "business" | "period" | "source"; message: string };

/**
 * Decides whether an open assistant may answer at all. The question is only
 * answerable from the exact report the user is looking at: a different
 * business, a different period or a different dataset each get their own plain
 * refusal rather than a confident figure from somewhere else.
 */
export function checkAssistantContext(
  context: AssistantContext | null | undefined,
  report: FinancialReport | null | undefined,
): ContextVerdict {
  if (!report || !context) {
    return {
      ok: false,
      reason: "no_report",
      message: "No financial report is loaded, so there is nothing to answer from. Choose a period and a source first.",
    };
  }
  if (typeof context.businessId !== "string" || context.businessId.length === 0) {
    return {
      ok: false,
      reason: "business",
      message: "The report has no business identity, so no answer can be attributed to it.",
    };
  }
  if (context.source === "demo" && report.source === "stored") {
    return {
      ok: false,
      reason: "source",
      message: "This box was opened against the demonstration dataset, but the loaded report holds stored ledger records. Reload the report you are looking at.",
    };
  }
  if (context.source === "stored" && report.source === "demo") {
    return {
      ok: false,
      reason: "source",
      message: "This box was opened against your stored ledger, but the loaded report holds demonstration records. Reload the report you are looking at.",
    };
  }
  if (context.periodLabel !== report.period.label) {
    return {
      ok: false,
      reason: "period",
      message: `The figures on screen now cover ${report.period.label}, not ${context.periodLabel}. Ask again against the period you can see.`,
    };
  }
  return { ok: true };
}

/**
 * Every answer leaves this function, so a turn can never reach the screen
 * without stating its period and the dataset its figures came from.
 */
function stamp(
  request: AssistantRequest,
  answer: AssistantAnswer,
): AssistantAnswer {
  const source = sourceFor(request);
  return {
    ...answer,
    source: source.kind,
    detail: answer.detail.includes(source.note)
      ? answer.detail
      : withSource(answer.detail, source.note),
  };
}

export interface AssistantRequest {
  report: FinancialReport;
  question: string;
  /**
   * The dataset the on-screen report was built from. A caller that does not
   * know which source produced the figures must say so with `unknown` — which
   * is the default — because an unlabelled answer could be read as coming from
   * the business's real ledger when it came from the demonstration rows.
   */
  source?: AssistantSourceKind;
}

/** What the caller can honestly claim about the report it hands over. */
export type AssistantSourceKind = "demo" | "stored" | "unknown";

export const ASSISTANT_LABEL = "Rule-based, computed in BizConnect";

export const ASSISTANT_DISCLAIMER =
  "Answers come from fixed rules over the records on this page. No language model is connected, nothing is estimated, and no figure is calculated in this layer.";

/** Every entry is answerable by the rules below, from the report in hand. */
export const SUGGESTED_QUESTIONS = [
  "What was my revenue?",
  "What did I spend most on?",
  "Which item earned the most?",
  "How does this period compare with the last?",
  "Is a converted lead income?",
] as const;

/* ------------------------------------------------------------------ */
/* Selection helpers                                                  */
/* ------------------------------------------------------------------ */

function normalise(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function mentions(text: string, ...needles: string[]): boolean {
  return needles.some((needle) => text.includes(needle));
}

function totalFor(group: CurrencyGroup, which: "revenue" | "expenses" | "profit"): number {
  if (which === "revenue") return group.revenueMinorUnits;
  if (which === "expenses") return group.expenseMinorUnits;
  return group.netProfitMinorUnits;
}

/**
 * Longest label wins, so "handloom tote" beats an item merely called "tote" and a
 * question about one product cannot borrow another product's figure.
 */
function findProduct(group: CurrencyGroup, text: string): ProductRevenue | null {
  let hit: ProductRevenue | null = null;
  for (const row of group.revenueByProduct) {
    const label = normalise(row.label);
    if (label.length === 0 || label.startsWith("item no longer")) continue;
    if (text.includes(label) && (hit === null || label.length > normalise(hit.label).length)) {
      hit = row;
    }
  }
  return hit;
}

function findCategory(group: CurrencyGroup, text: string): CategoryExpense | null {
  for (const row of group.expensesByCategory) {
    if (
      text.includes(normalise(row.label))
      || text.includes(normalise(row.category))
      || text.includes(normalise(EXPENSE_CATEGORY_LABELS[row.category]))
    ) {
      return row;
    }
  }
  return null;
}

function findMonth(group: CurrencyGroup, text: string): ReportSeriesPoint | null {
  for (const point of group.series) {
    const label = normalise(point.label);
    if (text.includes(label) || text.includes(normalise(point.month))) return point;
    const shortMonth = label.split(" ")[0] ?? "";
    if (shortMonth.length >= 3 && text.includes(shortMonth)) return point;
  }
  return null;
}

/** One line per currency — the answer never blends them into a single total. */
function totalsPerCurrency(
  report: FinancialReport,
  which: "revenue" | "expenses" | "profit",
): AssistantFigure[] {
  return report.groups.map((group) => ({
    label: group.currency,
    value: formatAmount(totalFor(group, which), group.currency),
  }));
}

function emptyAnswer(
  request: AssistantRequest,
  topic: AssistantTopic,
  extra?: Partial<AssistantAnswer>,
): AssistantAnswer {
  return {
    question: request.question,
    topic,
    basis: "insufficient",
    headline: `Nothing was recorded in ${request.report.period.label.toLowerCase()}, so there is no figure to give.`,
    detail: request.report.demonstration
      ? "The demonstration dataset holds records in other periods — choose Last 90 days or Last 12 months and ask again."
      : "Only recorded sales and expenses count here. Pick a wider period, or record the sale first.",
    figures: [],
    periodLabel: request.report.period.label,
    currency: "",
    followUps: ["What was my revenue?", "Is a converted lead income?"],
    source: "unknown",
    ...extra,
  };
}

function notFinancial(request: AssistantRequest): AssistantAnswer {
  return {
    question: request.question,
    topic: "not_financial",
    basis: "not_financial",
    headline: "That is not a question about this business's recorded money.",
    detail:
      "This answerer reads only the sales and expenses on this page. It has no general knowledge, no forecast and no data about anything else, and it will not invent an answer.",
    figures: [],
    periodLabel: request.report.period.label,
    currency: "",
    followUps: SUGGESTED_QUESTIONS.slice(0, 3).map((question) => question),
    source: "unknown",
  };
}

/* ------------------------------------------------------------------ */
/* Topic answers                                                      */
/* ------------------------------------------------------------------ */

function totalAnswer(
  request: AssistantRequest,
  group: CurrencyGroup,
  which: "revenue" | "expenses" | "profit",
): AssistantAnswer {
  const figures = totalsPerCurrency(request.report, which);
  const single = request.report.singleCurrency;
  const wording =
    which === "revenue"
      ? "Recorded revenue"
      : which === "expenses"
        ? "Recorded expenses"
        : "Net profit — recorded sales minus recorded expenses";

  return {
    question: request.question,
    topic: which,
    basis: "computed",
    headline: single
      ? `${wording} in ${request.report.period.label.toLowerCase()} is ${figures[0]?.value ?? formatAmount(0, group.currency)}.`
      : `${wording} in ${request.report.period.label.toLowerCase()} is reported per currency, never added together.`,
    detail: single
      ? which === "profit"
        ? `Computed in the report layer from ${group.saleCount} recorded sale${group.saleCount === 1 ? "" : "s"} and ${group.expenseCount} expense${group.expenseCount === 1 ? "" : "s"} in ${group.currency}.`
        : `From ${group.recordCount} record${group.recordCount === 1 ? "" : "s"} in ${group.currency} inside this period. Enquiries and lead estimates are not part of it.`
      : "Two currencies in one period have no single total: adding them would need an exchange rate this product does not have.",
    figures: single && which === "profit"
      ? [
          ...figures,
          { label: "Recorded sales", value: String(group.saleCount) },
          { label: "Recorded expenses", value: String(group.expenseCount) },
        ]
      : figures,
    periodLabel: request.report.period.label,
    currency: single ? group.currency : "",
    followUps: single
      ? ["What did I spend most on?", "Which item earned the most?", "How does this period compare with the last?"]
      : ["What was my revenue?", "Is a converted lead income?"],
    source: "unknown",
  };
}

function averageSaleAnswer(request: AssistantRequest, group: CurrencyGroup): AssistantAnswer {
  const none = group.saleCount === 0;
  return {
    question: request.question,
    topic: "average_sale",
    basis: none ? "insufficient" : "computed",
    headline: none
      ? `No sale was recorded in ${request.report.period.label.toLowerCase()}, so there is no average to give.`
      : `The average recorded sale in ${group.currency} is ${formatAmount(group.averageSaleMinorUnits, group.currency)}.`,
    detail: none
      ? "An average over zero sales would be a made-up number, so none is shown."
      : `Computed in the report layer as integer minor units over ${group.saleCount} recorded sale${group.saleCount === 1 ? "" : "s"} — a result, not an estimate of what a sale is worth.`,
    figures: none
      ? []
      : [
          { label: "Average sale", value: formatAmount(group.averageSaleMinorUnits, group.currency) },
          { label: "Recorded sales", value: String(group.saleCount) },
          { label: "Recorded revenue", value: formatAmount(group.revenueMinorUnits, group.currency) },
        ],
    periodLabel: request.report.period.label,
    currency: group.currency,
    followUps: ["Which item earned the most?", "What was my revenue?"],
    source: "unknown",
  };
}

function bestProductAnswer(request: AssistantRequest, group: CurrencyGroup): AssistantAnswer {
  const top = group.revenueByProduct[0];
  if (!top) {
    return emptyAnswer(request, "best_product", {
      headline: `No recorded sale in ${group.currency} names a catalogue item in ${request.report.period.label.toLowerCase()}.`,
      detail: "Ranking needs recorded sales that carry a product. None do in this period.",
    });
  }
  return {
    question: request.question,
    topic: "best_product",
    basis: "computed",
    headline: `${top.label} earned the most recorded revenue: ${formatAmount(top.revenueMinorUnits, top.currency)}.`,
    detail: `Ranked by recorded revenue in ${request.report.period.label.toLowerCase()} — ${top.saleCount} recorded sale${top.saleCount === 1 ? "" : "s"} and ${formatBasisPoints(top.shareBasisPoints)} of ${top.currency} revenue in this period.`,
    figures: group.revenueByProduct.slice(0, 3).map((row, index) => ({
      label: `${index + 1}. ${row.label}`,
      value: formatAmount(row.revenueMinorUnits, row.currency),
    })),
    periodLabel: request.report.period.label,
    currency: top.currency,
    followUps: ["What did I spend most on?", "What was my revenue?", "How many sales did I record?"],
    source: "unknown",
  };
}

function productAnswer(
  request: AssistantRequest,
  group: CurrencyGroup,
  product: ProductRevenue,
): AssistantAnswer {
  return {
    question: request.question,
    topic: "product",
    basis: "computed",
    headline: `${product.label} accounts for ${formatAmount(product.revenueMinorUnits, product.currency)} of recorded revenue in this period.`,
    detail: `That is ${product.saleCount} recorded sale${product.saleCount === 1 ? "" : "s"} and ${formatBasisPoints(product.shareBasisPoints)} of ${product.currency} revenue inside ${request.report.period.label.toLowerCase()}. Enquiries about this item are counted separately and are never income.`,
    figures: [
      { label: "Recorded revenue", value: formatAmount(product.revenueMinorUnits, product.currency) },
      { label: "Recorded sales", value: String(product.saleCount) },
      { label: "Share of revenue", value: formatBasisPoints(product.shareBasisPoints) },
    ],
    periodLabel: request.report.period.label,
    currency: product.currency,
    followUps: ["Which item earned the most?", "What was my revenue?", "Is a converted lead income?"],
    source: "unknown",
  };
}

function topCategoryAnswer(request: AssistantRequest, group: CurrencyGroup): AssistantAnswer {
  const top = group.expensesByCategory[0];
  if (!top) {
    return emptyAnswer(request, "expense_category", {
      headline: `No expense was recorded in ${request.report.period.label.toLowerCase()}.`,
      detail: "A ranking of spend needs recorded expenses. This period holds none.",
    });
  }
  return categoryAnswer(request, group, top);
}

function categoryAnswer(
  request: AssistantRequest,
  group: CurrencyGroup,
  category: CategoryExpense,
): AssistantAnswer {
  return {
    question: request.question,
    topic: "expense_category",
    basis: "computed",
    headline: `${category.label} expenses in this period total ${formatAmount(category.amountMinorUnits, category.currency)}.`,
    detail: `${category.count} recorded expense${category.count === 1 ? "" : "s"}, ${formatBasisPoints(category.shareBasisPoints)} of all recorded spend in ${category.currency}. Categories are a fixed list, so nothing is grouped by a spelling mistake.`,
    figures: group.expensesByCategory.slice(0, 3).map((row) => ({
      label: row.label,
      value: formatAmount(row.amountMinorUnits, row.currency),
    })),
    periodLabel: request.report.period.label,
    currency: category.currency,
    followUps: ["What was my revenue?", "Which item earned the most?", "Is my profit negative?"],
    source: "unknown",
  };
}

function monthAnswer(
  request: AssistantRequest,
  group: CurrencyGroup,
  point: ReportSeriesPoint,
): AssistantAnswer {
  if (!point.hasData) {
    return {
      question: request.question,
      topic: "month",
      basis: "insufficient",
      headline: `Nothing was recorded in ${point.label}.`,
      detail: `That month is inside ${request.report.period.label.toLowerCase()} but holds no record in ${group.currency}, so no figure is given for it.`,
      figures: [],
      periodLabel: request.report.period.label,
      currency: group.currency,
      followUps: ["What was my revenue?", "How many sales did I record?"],
      source: "unknown",
    };
  }
  return {
    question: request.question,
    topic: "month",
    basis: "computed",
    headline: `In ${point.label}: ${formatAmount(point.revenueMinorUnits, group.currency)} recorded revenue and ${formatAmount(point.expenseMinorUnits, group.currency)} recorded expenses.`,
    detail: `Net profit for that month is ${formatAmount(point.netProfitMinorUnits, group.currency)} from ${point.saleCount} recorded sale${point.saleCount === 1 ? "" : "s"} and ${point.expenseCount} expense${point.expenseCount === 1 ? "" : "s"} in ${group.currency}.`,
    figures: [
      { label: "Revenue", value: formatAmount(point.revenueMinorUnits, group.currency) },
      { label: "Expenses", value: formatAmount(point.expenseMinorUnits, group.currency) },
      { label: "Net profit", value: formatAmount(point.netProfitMinorUnits, group.currency) },
    ],
    periodLabel: request.report.period.label,
    currency: group.currency,
    followUps: ["What was my revenue?", "How does this period compare with the last?"],
    source: "unknown",
  };
}

function comparisonAnswer(request: AssistantRequest, group: CurrencyGroup): AssistantAnswer {
  const comparison = group.comparison;
  if (!comparison.available) {
    return {
      question: request.question,
      topic: "comparison",
      basis: "insufficient",
      headline: "No comparison is shown for this period.",
      detail: `${comparison.reason} A percentage change would have to be invented, so none is displayed.`,
      figures: [
        { label: "Recorded revenue", value: formatAmount(group.revenueMinorUnits, group.currency) },
        { label: "Net profit", value: formatAmount(group.netProfitMinorUnits, group.currency) },
      ],
      periodLabel: request.report.period.label,
      currency: group.currency,
      followUps: ["What was my revenue?", "What did I spend most on?"],
      source: "unknown",
    };
  }
  return {
    question: request.question,
    topic: "comparison",
    basis: "computed",
    headline: `Recorded revenue moved ${formatAmountChange(comparison.revenueChangeMinorUnits, comparison.currency)} against ${comparison.previousLabel.toLowerCase()}.`,
    detail: `The window of the same length immediately before this one held ${formatAmount(comparison.previousRevenueMinorUnits, comparison.currency)} of recorded revenue and ${formatAmount(comparison.previousNetProfitMinorUnits, comparison.currency)} net profit. Both windows are computed from the same ledger rows.`,
    figures: [
      { label: "This period", value: formatAmount(group.revenueMinorUnits, group.currency) },
      { label: comparison.previousLabel, value: formatAmount(comparison.previousRevenueMinorUnits, comparison.currency) },
      { label: "Change in revenue", value: formatAmountChange(comparison.revenueChangeMinorUnits, comparison.currency) },
      { label: "Change in net profit", value: formatAmountChange(comparison.netProfitChangeMinorUnits, comparison.currency) },
    ],
    periodLabel: request.report.period.label,
    currency: comparison.currency,
    followUps: ["What did I spend most on?", "Which item earned the most?"],
    source: "unknown",
  };
}

function excludedAnswer(request: AssistantRequest): AssistantAnswer {
  const count = request.report.unusableCount;
  return {
    question: request.question,
    topic: "excluded_records",
    basis: "computed",
    headline: count === 0
      ? "Every record in this read was usable, so nothing was left out of the figures."
      : `${count} stored record${count === 1 ? "" : "s"} were excluded from every figure on this page.`,
    detail: count === 0
      ? "A record is excluded when its day, kind, amount or currency cannot be trusted; repairing one silently would change what the ledger means."
      : "The dashboard keeps those rows rather than guessing a clean value, and states the count instead of hiding it.",
    figures: [
      { label: "Included in this period", value: String(request.report.recordCount) },
      { label: "Excluded", value: String(count) },
    ],
    periodLabel: request.report.period.label,
    currency: "",
    followUps: ["What was my revenue?", "How many sales did I record?"],
    source: "unknown",
  };
}

function leadIsNotIncomeAnswer(request: AssistantRequest, group: CurrencyGroup | null): AssistantAnswer {
  return {
    question: request.question,
    topic: "lead_is_not_income",
    basis: "computed",
    headline: "No. A converted lead is a stage in the pipeline, not money received.",
    detail:
      "Revenue here is only what a recorded sale states. An enquiry is demand, a pipeline estimate is an estimate, and moving a lead to Converted proves nothing about payment — so nothing from the pipeline enters a total on this page.",
    figures: group
      ? [
          { label: "Recorded sales", value: String(group.saleCount) },
          { label: "Recorded revenue", value: formatAmount(group.revenueMinorUnits, group.currency) },
        ]
      : [],
    periodLabel: request.report.period.label,
    currency: group?.currency ?? "",
    followUps: ["What was my revenue?", "What did I spend most on?"],
    source: "unknown",
  };
}

function insightsAnswer(request: AssistantRequest): AssistantAnswer {
  const insights = request.report.insights;
  return {
    question: request.question,
    topic: "insights",
    basis: insights.length === 0 ? "insufficient" : "computed",
    headline: insights.length === 0
      ? `Nothing was recorded in ${request.report.period.label.toLowerCase()}, so there is no observation to make.`
      : `This period holds ${insights.length} computed observation${insights.length === 1 ? "" : "s"}, each listed with the figures behind it.`,
    detail: insights.length === 0
      ? "An observation has to be derived from records. With none, no statement is made."
      : "Observations and suggestions are kept apart on the page, and neither predicts future income.",
    figures: insights.map((insight) => ({
      label: insight.kind === "observation" ? "Observation" : "Suggestion",
      value: insight.statement,
    })),
    periodLabel: request.report.period.label,
    currency: request.report.primary?.currency ?? "",
    followUps: ["Which item earned the most?", "What did I spend most on?"],
    source: "unknown",
  };
}

function recordCountAnswer(request: AssistantRequest): AssistantAnswer {
  const report = request.report;
  return {
    question: request.question,
    topic: "record_count",
    basis: "computed",
    headline: `${report.recordCount} record${report.recordCount === 1 ? "" : "s"} fall inside ${report.period.label.toLowerCase()}.`,
    detail: `That is ${report.saleCount} recorded sale${report.saleCount === 1 ? "" : "s"} and ${report.expenseCount} recorded expense${report.expenseCount === 1 ? "" : "s"} across every currency in the period.`,
    figures: [
      { label: "Records in period", value: String(report.recordCount) },
      { label: "Recorded sales", value: String(report.saleCount) },
      { label: "Recorded expenses", value: String(report.expenseCount) },
      { label: "Excluded", value: String(report.unusableCount) },
    ],
    periodLabel: report.period.label,
    currency: "",
    followUps: ["What was my revenue?", "What did I spend most on?"],
    source: "unknown",
  };
}

function periodAnswer(request: AssistantRequest): AssistantAnswer {
  const report = request.report;
  return {
    question: request.question,
    topic: "period",
    basis: "computed",
    headline: `These figures cover ${report.period.label}.`,
    detail: `The window runs from ${report.period.from ?? "the earliest record"} to ${report.period.to ?? "today"}, inclusive. Every card, chart, list and answer on this page uses this same period and these same records.`,
    figures: [
      { label: "Preset", value: report.period.preset },
      { label: "Records", value: String(report.recordCount) },
      { label: "Currencies", value: report.currencies.join(", ") || "none" },
    ],
    periodLabel: report.period.label,
    currency: report.singleCurrency ? (report.primary?.currency ?? "") : "",
    followUps: ["What was my revenue?", "How many sales did I record?"],
    source: "unknown",
  };
}

/* ------------------------------------------------------------------ */
/* The rule table                                                     */
/* ------------------------------------------------------------------ */

/**
 * Ordered from the most specific phrase to the least. Anything not matched is
 * handled by an entity lookup (a month, a category, an item name) before the
 * answerer refuses, so a question about a real product never becomes a generic
 * revenue answer.
 */
function topicFor(text: string): AssistantTopic | null {
  if (mentions(text, "converted lead", "is a lead", "lead income", "lead count as")) {
    return "lead_is_not_income";
  }
  if (mentions(text, "compare", "comparison", "previous", "last period", "growth", "changed", "change")) {
    return "comparison";
  }
  if (mentions(text, "average", "typical sale", "per sale")) return "average_sale";
  if (
    mentions(text, "best", "top item", "top product", "most earned", "earned the most",
      "earning the most", "highest earning", "which item", "which product")
  ) {
    return "best_product";
  }
  if (mentions(text, "excluded", "left out", "unusable", "ignored")) return "excluded_records";
  if (mentions(text, "how many", "number of sales", "number of records", "count of")) {
    return "record_count";
  }
  if (mentions(text, "insight", "observation", "what stands out", "what do the numbers")) {
    return "insights";
  }
  if (mentions(text, "profit", "loss", "net", "margin", "in the red", "losing money")) {
    return "profit";
  }
  if (mentions(text, "expense", "spent", "spend", "cost", "outflow")) return "expenses";
  if (mentions(text, "revenue", "income", "earned", "earn", "turnover", "did i make")) {
    return "revenue";
  }
  if (mentions(text, "which period", "what period", "date range", "which dates", "time range")) {
    return "period";
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Entry point                                                        */
/* ------------------------------------------------------------------ */

/**
 * Answers from the figures of one named month, catalogue item or expense
 * category, or returns null when the question names none of them. Longest
 * label wins, so "handloom tote" cannot be answered with "tote".
 */
function namedEntityAnswer(
  request: AssistantRequest,
  group: CurrencyGroup,
  text: string,
): AssistantAnswer | null {
  const month = findMonth(group, text);
  if (month) return monthAnswer(request, group, month);
  const product = findProduct(group, text);
  if (product) return productAnswer(request, group, product);
  const category = findCategory(group, text);
  if (category) return categoryAnswer(request, group, category);
  return null;
}

/**
 * The only public way to get an answer. Every branch below is stamped, so a
 * turn that reaches the screen always states which dataset its figures came
 * from — or says plainly that the caller could not identify it.
 */
export function answerFinancialQuestion(request: AssistantRequest): AssistantAnswer {
  return stamp(request, answerFromRequest(request));
}

function answerFromRequest(request: AssistantRequest): AssistantAnswer {
  const text = normalise(request.question ?? "");
  const report = request.report;

  if (text.length === 0) {
    return {
      ...notFinancial(request),
      headline: "Ask a question about the records on this page.",
      detail:
        "Revenue, expenses, profit, an average sale, a specific item, a month, a comparison, or what counts as income.",
    };
  }

  const group = report.primary;
  const topic = topicFor(text);

  if (topic === "lead_is_not_income") return leadIsNotIncomeAnswer(request, group);
  if (topic === "excluded_records") return excludedAnswer(request);
  if (topic === "insights") return insightsAnswer(request);
  if (topic === "period") return periodAnswer(request);

  if (!group) {
    if (topic === "record_count") return recordCountAnswer(request);
    return emptyAnswer(request, topic ?? "revenue");
  }

  // Nothing matched a topic, so the question may name a month, a category or a
  // catalogue item. A named entity wins; otherwise the answerer refuses.
  if (topic === null) {
    return namedEntityAnswer(request, group, text) ?? notFinancial(request);
  }

  switch (topic) {
    case "revenue":
    case "profit": {
      // "What does the Handloom tote earn?" asks about one item, not about the
      // whole period, even though the sentence uses a money word.
      const named = namedEntityAnswer(request, group, text);
      if (named) return named;
      return totalAnswer(request, group, topic === "revenue" ? "revenue" : "profit");
    }
    case "expenses":
      // "what did I spend most on" asks for a ranking, not a total.
      if (mentions(text, "most", "highest", "biggest", "largest")) {
        return topCategoryAnswer(request, group);
      }
      return namedEntityAnswer(request, group, text) ?? totalAnswer(request, group, "expenses");
    case "average_sale":
      return averageSaleAnswer(request, group);
    case "best_product": {
      const named = findProduct(group, text);
      return named ? productAnswer(request, group, named) : bestProductAnswer(request, group);
    }
    case "record_count":
      return recordCountAnswer(request);
    case "comparison":
      return comparisonAnswer(request, group);
    default:
      return notFinancial(request);
  }
}
