/**
 * M10.5 — the report builder.
 *
 * One function turns one array of financial records into every figure the
 * dashboard, the charts, the insights and the assistant show. That is the
 * deliberate design: a metric can never disagree with a chart because they are
 * the same computed value read from the same object, and the assistant is given
 * this output rather than the raw rows.
 *
 * The rules this file enforces:
 *
 * - Only a `sale` record is revenue and only an `expense` record is a cost.
 *   Nothing here reads `leads.value_minor_units`, so an estimate cannot become
 *   income by being aggregated.
 * - Amounts are summed as integer minor units and every ratio is integer basis
 *   points (`money.ts`).
 * - Records are grouped by currency and the groups are never added together.
 * - Demonstration rows and stored rows are never blended: a request containing
 *   both is refused, not averaged.
 * - A month with no record is a real point on the series with zero in it, and a
 *   comparison with no previous data says so instead of reporting growth.
 */

import { CURRENCY_PATTERN } from "../catalog/validation";
import {
  averageMinorUnits,
  basisPoints,
  formatAmount,
  formatBasisPoints,
  isValidAmount,
  netProfitMinorUnits,
  sumMinorUnits,
} from "./money";
import {
  describePeriod,
  isIsoDate,
  monthKeysBetween,
  monthLabel,
  periodInPeriod,
  previousPeriod,
} from "./period";
import {
  EXPENSE_CATEGORIES,
  EXPENSE_CATEGORY_LABELS,
  isExpenseCategory,
  isFinancialKind,
} from "./types";
import type {
  CategoryExpense,
  CurrencyGroup,
  ExpenseCategory,
  FinancialInsight,
  FinancialPeriod,
  FinancialRecord,
  FinancialReport,
  PeriodComparison,
  PipelineContext,
  ProductRevenue,
  ReportOutcome,
  ReportSeriesPoint,
} from "./types";

export interface ReportRequest {
  /**
   * The records for one business and one source (demonstration or stored),
   * already scoped by membership elsewhere. This layer does not re-check
   * permissions; it does refuse a request that mixes sources, because that is a
   * data-integrity statement rather than an access one.
   */
  records: readonly FinancialRecord[];
  period: FinancialPeriod;
  /** Chart this currency first when the business records in more than one. */
  preferredCurrency?: string | null;
  /**
   * M10.4 pipeline counts, supplied when the caller read them. They are used
   * only for enquiry-versus-recorded-sale observations: no figure in this file
   * is derived from them.
   */
  pipeline?: readonly PipelineContext[];
}

/** A record excluded because a stored field could not be trusted. */
export interface UnusableRecord {
  id: string;
  reason: string;
}

const EMPTY_REVENUE_LABEL = "Sale without a catalogue item";
const MISSING_ITEM_LABEL = "Item no longer in the catalogue";
/** Share thresholds used for concentration observations, in basis points. */
const PRODUCT_CONCENTRATION_BASIS = 4_000;
const CATEGORY_SHARE_BASIS = 3_000;
const CHANGE_NOTICE_BASIS = 1_000;

function partition(records: readonly FinancialRecord[]): {
  usable: FinancialRecord[];
  unusable: UnusableRecord[];
} {
  const usable: FinancialRecord[] = [];
  const unusable: UnusableRecord[] = [];

  for (const record of records) {
    if (!record || typeof record !== "object") continue;
    if (!isFinancialKind(record.kind)) {
      unusable.push({ id: record.id, reason: "unknown kind" });
      continue;
    }
    if (!isValidAmount(record.amountMinorUnits)) {
      unusable.push({ id: record.id, reason: "amount is not an integer minor-unit total" });
      continue;
    }
    if (typeof record.currency !== "string" || !CURRENCY_PATTERN.test(record.currency)) {
      unusable.push({ id: record.id, reason: "currency is not three uppercase letters" });
      continue;
    }
    if (!isIsoDate(record.occurredOn)) {
      unusable.push({ id: record.id, reason: "date is not a calendar day" });
      continue;
    }
    if (typeof record.demonstration !== "boolean") {
      unusable.push({ id: record.id, reason: "demonstration flag is missing" });
      continue;
    }
    usable.push(record);
  }

  return { usable, unusable };
}

function revenueOf(rows: readonly FinancialRecord[]): number {
  return sumMinorUnits(rows.filter((row) => row.kind === "sale").map((row) => row.amountMinorUnits));
}

function expensesOf(rows: readonly FinancialRecord[]): number {
  return sumMinorUnits(rows.filter((row) => row.kind === "expense").map((row) => row.amountMinorUnits));
}

/**
 * The months a chart spans. A bounded period uses its own calendar months, so a
 * quiet month appears as a zero instead of disappearing from the axis. An
 * open-ended one is spanned by the records that exist, because "all time" has
 * no honest fixed width.
 */
function monthsFor(period: FinancialPeriod, rows: readonly FinancialRecord[]): string[] {
  if (period.from !== null && period.to !== null) {
    return monthKeysBetween(period.from, period.to);
  }
  const days = rows.map((row) => row.occurredOn).sort();
  const start = period.from ?? days[0];
  const end = period.to ?? days[days.length - 1];
  if (!start || !end) return [];
  return monthKeysBetween(start, end);
}

function seriesFor(period: FinancialPeriod, rows: readonly FinancialRecord[]): ReportSeriesPoint[] {
  interface Bucket { revenue: number[]; expense: number[]; sales: number; costs: number }
  const buckets = new Map<string, Bucket>();
  for (const key of monthsFor(period, rows)) {
    buckets.set(key, { revenue: [], expense: [], sales: 0, costs: 0 });
  }

  for (const row of rows) {
    const bucket = buckets.get(row.occurredOn.slice(0, 7));
    if (!bucket) continue;
    if (row.kind === "sale") {
      bucket.revenue.push(row.amountMinorUnits);
      bucket.sales += 1;
    } else {
      bucket.expense.push(row.amountMinorUnits);
      bucket.costs += 1;
    }
  }

  const points: ReportSeriesPoint[] = [];
  for (const [month, bucket] of buckets) {
    const revenue = sumMinorUnits(bucket.revenue);
    const expense = sumMinorUnits(bucket.expense);
    points.push({
      month,
      label: monthLabel(month),
      revenueMinorUnits: revenue,
      expenseMinorUnits: expense,
      netProfitMinorUnits: netProfitMinorUnits(revenue, expense),
      saleCount: bucket.sales,
      expenseCount: bucket.costs,
      hasData: bucket.sales + bucket.costs > 0,
    });
  }

  points.sort((a, b) => (a.month === b.month ? 0 : a.month < b.month ? -1 : 1));
  return points;
}

/**
 * Recorded revenue per catalogue item. Ties break on the label, so the ordering
 * of a chart is a property of the data and not of insertion order.
 */
function productsFor(rows: readonly FinancialRecord[], currency: string): ProductRevenue[] {
  interface Bucket { productId: string | null; label: string; amounts: number[] }
  const buckets = new Map<string, Bucket>();
  let total = 0;

  for (const row of rows) {
    if (row.kind !== "sale") continue;
    const productId = typeof row.productId === "string" && row.productId.length > 0
      ? row.productId
      : null;
    const named = typeof row.productName === "string" ? row.productName.trim() : "";
    const label = named.length > 0
      ? named
      : (productId === null ? EMPTY_REVENUE_LABEL : MISSING_ITEM_LABEL);
    const key = productId === null ? `label:${label}` : `product:${productId}`;
    const bucket = buckets.get(key) ?? { productId, label, amounts: [] };
    bucket.amounts.push(row.amountMinorUnits);
    buckets.set(key, bucket);
    total += row.amountMinorUnits;
  }

  const entries: ProductRevenue[] = [];
  for (const bucket of buckets.values()) {
    const amount = sumMinorUnits(bucket.amounts);
    entries.push({
      productId: bucket.productId,
      label: bucket.label,
      revenueMinorUnits: amount,
      saleCount: bucket.amounts.length,
      shareBasisPoints: basisPoints(amount, total) ?? 0,
      currency,
    });
  }

  entries.sort((a, b) => {
    if (a.revenueMinorUnits !== b.revenueMinorUnits) return b.revenueMinorUnits - a.revenueMinorUnits;
    if (a.label !== b.label) return a.label < b.label ? -1 : 1;
    return (a.productId ?? "") < (b.productId ?? "") ? -1 : 1;
  });
  return entries;
}

/**
 * Recorded spend per category. An expense with no category is counted as
 * `other` rather than dropped: the money left the business either way, and
 * silently losing it would understate the total on the card above this chart.
 */
function categoriesFor(rows: readonly FinancialRecord[], currency: string): CategoryExpense[] {
  const amounts = new Map<ExpenseCategory, number[]>();
  const counts = new Map<ExpenseCategory, number>();
  let total = 0;

  for (const row of rows) {
    if (row.kind !== "expense") continue;
    const category: ExpenseCategory = isExpenseCategory(row.category) ? row.category : "other";
    amounts.set(category, [...(amounts.get(category) ?? []), row.amountMinorUnits]);
    counts.set(category, (counts.get(category) ?? 0) + 1);
    total += row.amountMinorUnits;
  }

  const entries: CategoryExpense[] = [];
  for (const [category, list] of amounts) {
    const amount = sumMinorUnits(list);
    entries.push({
      category,
      label: EXPENSE_CATEGORY_LABELS[category],
      amountMinorUnits: amount,
      count: counts.get(category) ?? 0,
      shareBasisPoints: basisPoints(amount, total) ?? 0,
      currency,
    });
  }

  const order = (category: ExpenseCategory): number => EXPENSE_CATEGORIES.indexOf(category);
  entries.sort((a, b) => {
    if (a.amountMinorUnits !== b.amountMinorUnits) return b.amountMinorUnits - a.amountMinorUnits;
    return order(a.category) - order(b.category);
  });
  return entries;
}

/**
 * The previous window of the same length. `null` (an open-ended period) and an
 * empty previous window both refuse a change figure: with nothing to compare
 * against, a percentage would be invented.
 */
function comparisonFor(
  period: FinancialPeriod,
  periodRows: readonly FinancialRecord[],
  currencyRows: readonly FinancialRecord[],
  currency: string,
): PeriodComparison {
  const previous = previousPeriod(period);
  if (previous === null) {
    return {
      available: false,
      reason: `${describePeriod(period)} has no fixed length, so there is no previous window to compare it with.`,
    };
  }

  const probe: FinancialPeriod = {
    from: previous.from,
    to: previous.to,
    preset: "all",
    label: previous.label,
  };
  const before = currencyRows.filter((row) => periodInPeriod(row.occurredOn, probe));
  if (before.length === 0) {
    return {
      available: false,
      reason: `Nothing was recorded in ${currency} during ${previous.label}, so this build shows no change instead of a growth figure.`,
    };
  }

  const previousRevenue = revenueOf(before);
  const previousExpense = expensesOf(before);
  const revenue = revenueOf(periodRows);
  const expense = expensesOf(periodRows);

  return {
    available: true,
    previousLabel: previous.label,
    previousRevenueMinorUnits: previousRevenue,
    previousExpenseMinorUnits: previousExpense,
    previousNetProfitMinorUnits: netProfitMinorUnits(previousRevenue, previousExpense),
    revenueChangeMinorUnits: revenue - previousRevenue,
    netProfitChangeMinorUnits: netProfitMinorUnits(revenue, expense)
      - netProfitMinorUnits(previousRevenue, previousExpense),
    currency,
  };
}

function buildGroup(
  currency: string,
  period: FinancialPeriod,
  periodRows: readonly FinancialRecord[],
  currencyRows: readonly FinancialRecord[],
): CurrencyGroup {
  const revenue = revenueOf(periodRows);
  const expense = expensesOf(periodRows);
  const saleCount = periodRows.filter((row) => row.kind === "sale").length;
  const expenseCount = periodRows.filter((row) => row.kind === "expense").length;
  const series = seriesFor(period, periodRows);

  return {
    currency,
    revenueMinorUnits: revenue,
    expenseMinorUnits: expense,
    netProfitMinorUnits: netProfitMinorUnits(revenue, expense),
    saleCount,
    expenseCount,
    averageSaleMinorUnits: averageMinorUnits(revenue, saleCount),
    series,
    revenueByProduct: productsFor(periodRows, currency),
    expensesByCategory: categoriesFor(periodRows, currency),
    comparison: comparisonFor(period, periodRows, currencyRows, currency),
    monthsWithData: series.filter((point) => point.hasData).length,
    recordCount: periodRows.length,
    empty: periodRows.length === 0,
  };
}

function percentText(part: number, whole: number): string {
  return formatBasisPoints(basisPoints(part, whole));
}

/**
 * Insights are computed from the same group the charts use, and each one carries
 * the figures it came from. Observations state recorded facts; the few
 * recommendations suggest where to look and never promise future income.
 */
function insightsFor(
  group: CurrencyGroup,
  groups: readonly CurrencyGroup[],
  period: FinancialPeriod,
  pipeline: readonly PipelineContext[] | undefined,
  unusableCount: number,
): FinancialInsight[] {
  const insights: FinancialInsight[] = [];
  const window = describePeriod(period);
  const money = (amount: number): string => formatAmount(amount, group.currency);

  const topProduct = group.revenueByProduct[0];
  if (topProduct && group.saleCount > 0) {
    insights.push({
      id: "best-product",
      kind: "observation",
      statement: `${topProduct.label} generated the most recorded revenue in ${window}.`,
      evidence: [
        `${money(topProduct.revenueMinorUnits)} across ${topProduct.saleCount} recorded sale${topProduct.saleCount === 1 ? "" : "s"}`,
        `${percentText(topProduct.revenueMinorUnits, group.revenueMinorUnits)} of the ${money(group.revenueMinorUnits)} recorded as revenue in this period`,
      ],
    });
  }

  if (topProduct && group.saleCount >= 2 && topProduct.shareBasisPoints >= PRODUCT_CONCENTRATION_BASIS) {
    insights.push({
      id: "revenue-concentration",
      kind: "observation",
      statement: `Recorded revenue here rests on one item: ${topProduct.label}.`,
      evidence: [
        `${percentText(topProduct.revenueMinorUnits, group.revenueMinorUnits)} of ${money(group.revenueMinorUnits)} revenue came from that one item`,
        `the remaining ${group.revenueByProduct.length - 1} labelled source${group.revenueByProduct.length - 1 === 1 ? "" : "s"} share ${money(group.revenueMinorUnits - topProduct.revenueMinorUnits)}`,
      ],
    });
    insights.push({
      id: "concentration-review",
      kind: "recommendation",
      statement: `Check that ${topProduct.label} can hold its demand before promoting other items.`,
      evidence: [
        `the concentration figure above is the only basis for this suggestion`,
        `no forecast is made: recorded revenue in ${window} is ${money(group.revenueMinorUnits)}`,
      ],
    });
  }

  const topCategory = group.expensesByCategory[0];
  if (topCategory && group.expenseCount > 0) {
    insights.push({
      id: "expense-leader",
      kind: "observation",
      statement: `${topCategory.label} is the largest recorded expense category in ${window}.`,
      evidence: [
        `${money(topCategory.amountMinorUnits)} across ${topCategory.count} recorded expense${topCategory.count === 1 ? "" : "s"}`,
        `${percentText(topCategory.amountMinorUnits, group.expenseMinorUnits)} of ${money(group.expenseMinorUnits)} recorded as expenses`,
      ],
    });
    if (group.expensesByCategory.length > 1 && topCategory.shareBasisPoints >= CATEGORY_SHARE_BASIS) {
      insights.push({
        id: "expense-share-note",
        kind: "observation",
        statement: `One category carries a large share of recorded spend: ${topCategory.label}.`,
        evidence: group.expensesByCategory
          .slice(0, 4)
          .map((entry) => `${entry.label}: ${money(entry.amountMinorUnits)} (${percentText(entry.amountMinorUnits, group.expenseMinorUnits)})`),
      });
    }
  }

  if (group.comparison.available) {
    const revenueChange = group.comparison.revenueChangeMinorUnits;
    const revenueShare = basisPoints(revenueChange, group.comparison.previousRevenueMinorUnits);
    if (group.comparison.previousRevenueMinorUnits > 0
      && revenueShare !== null
      && Math.abs(revenueShare) >= CHANGE_NOTICE_BASIS) {
      insights.push({
        id: "revenue-change",
        kind: "observation",
        statement: `Recorded revenue in ${window} is ${revenueChange > 0 ? "higher" : "lower"} than in ${group.comparison.previousLabel}.`,
        evidence: [
          `${money(group.revenueMinorUnits)} against ${money(group.comparison.previousRevenueMinorUnits)} in ${group.comparison.previousLabel}`,
          `${revenueChange > 0 ? "+" : ""}${money(revenueChange)} (${percentText(revenueChange, group.comparison.previousRevenueMinorUnits)})`,
        ],
      });
    }

    const expenseChange = group.expenseMinorUnits - group.comparison.previousExpenseMinorUnits;
    const expenseShare = basisPoints(expenseChange, group.comparison.previousExpenseMinorUnits);
    if (group.comparison.previousExpenseMinorUnits > 0
      && expenseShare !== null
      && Math.abs(expenseShare) >= CHANGE_NOTICE_BASIS) {
      insights.push({
        id: "expense-change",
        kind: "observation",
        statement: `Recorded expenses in ${window} ${expenseChange > 0 ? "rose" : "fell"} against ${group.comparison.previousLabel}.`,
        evidence: [
          `${money(group.expenseMinorUnits)} against ${money(group.comparison.previousExpenseMinorUnits)}`,
          `${expenseChange > 0 ? "+" : ""}${money(expenseChange)} (${percentText(expenseChange, group.comparison.previousExpenseMinorUnits)})`,
        ],
      });
    }
  } else {
    insights.push({
      id: "no-comparison",
      kind: "observation",
      statement: "No previous-period comparison is shown.",
      evidence: [group.comparison.reason],
    });
  }

  if (group.netProfitMinorUnits < 0) {
    insights.push({
      id: "negative-profit",
      kind: "observation",
      statement: `Recorded expenses exceeded recorded revenue in ${window}.`,
      evidence: [
        `${money(group.revenueMinorUnits)} revenue against ${money(group.expenseMinorUnits)} expenses`,
        `net ${money(group.netProfitMinorUnits)} over ${group.saleCount} sale and ${group.expenseCount} expense record${group.saleCount + group.expenseCount === 1 ? "" : "s"}`,
      ],
    });
    if (topCategory) {
      insights.push({
        id: "profit-review",
        kind: "recommendation",
        statement: `Read the ${topCategory.label} records first — they are the largest recorded outflow in this period.`,
        evidence: [
          `${money(topCategory.amountMinorUnits)} of ${money(group.expenseMinorUnits)} recorded expenses sit in that category`,
          `the shortfall is ${money(-group.netProfitMinorUnits)}`,
        ],
      });
    }
  }

  if (group.saleCount <= 1 && group.recordCount > 0) {
    insights.push({
      id: "thin-data",
      kind: "observation",
      statement: "Too few recorded sales in this period to describe a trend.",
      evidence: [
        `${group.saleCount} recorded sale${group.saleCount === 1 ? "" : "s"} and ${group.expenseCount} recorded expense${group.expenseCount === 1 ? "" : "s"}`,
        `spread across ${group.monthsWithData} calendar month${group.monthsWithData === 1 ? "" : "s"} with data`,
      ],
    });
  }

  for (const context of pipeline ?? []) {
    const recordedHere = group.revenueByProduct.find(
      (entry) => entry.label.toLowerCase() === context.productLabel.toLowerCase(),
    );
    if (context.enquiries < 3) continue;
    if ((recordedHere?.saleCount ?? 0) > 0) continue;
    insights.push({
      id: `enquiry-gap-${context.productLabel.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
      kind: "observation",
      statement: `${context.productLabel} has enquiries but no recorded sale in ${window}.`,
      evidence: [
        `${context.enquiries} enquiries and ${context.convertedLeads} converted lead${context.convertedLeads === 1 ? "" : "s"} in the pipeline`,
        `a converted lead is an estimate, not a recorded sale: ${money(0)} revenue was filed against this item in the period`,
      ],
    });
    insights.push({
      id: `enquiry-gap-review-${context.productLabel.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
      kind: "recommendation",
      statement: `Read the recorded replies for ${context.productLabel} enquiries before treating that demand as income.`,
      evidence: [
        `pipeline counts above`,
        `no revenue is claimed for these ${context.enquiries} enquiries`,
      ],
    });
  }

  const others = groups.filter((entry) => entry.currency !== group.currency);
  if (others.length > 0) {
    insights.push({
      id: "other-currencies",
      kind: "observation",
      statement: `Amounts in ${others.map((entry) => entry.currency).join(", ")} are reported separately and are not added into ${group.currency}.`,
      evidence: others.map((entry) =>
        `${entry.currency}: ${entry.saleCount} sale and ${entry.expenseCount} expense records, ${formatAmount(entry.revenueMinorUnits, entry.currency)} revenue, ${formatAmount(entry.expenseMinorUnits, entry.currency)} expenses`),
    });
  }

  if (unusableCount > 0) {
    insights.push({
      id: "excluded-records",
      kind: "observation",
      statement: `${unusableCount} stored record${unusableCount === 1 ? "" : "s"} were excluded from every figure on this page.`,
      evidence: ["a record is excluded when its date, kind, amount or currency is not usable; nothing is repaired or guessed"],
    });
  }

  return insights;
}

function pickPrimary(groups: readonly CurrencyGroup[], preferred: string | null | undefined): CurrencyGroup | null {
  if (groups.length === 0) return null;
  const wanted = preferred
    ? groups.find((group) => group.currency === preferred.toUpperCase())
    : undefined;
  if (wanted) return wanted;

  const ranked = [...groups].sort((a, b) => {
    if (a.recordCount !== b.recordCount) return b.recordCount - a.recordCount;
    const aTotal = a.revenueMinorUnits + a.expenseMinorUnits;
    const bTotal = b.revenueMinorUnits + b.expenseMinorUnits;
    if (aTotal !== bTotal) return bTotal - aTotal;
    return a.currency < b.currency ? -1 : 1;
  });
  return ranked[0] ?? null;
}

/**
 * Builds the one report object this milestone shows. Deterministic: the same
 * records, period and currency produce the same numbers, series and insights.
 */
export function buildFinancialReport(request: ReportRequest): ReportOutcome {
  const { records, period } = request;
  const { usable, unusable } = partition(records ?? []);

  const demoRows = usable.filter((row) => row.demonstration);
  const storedRows = usable.filter((row) => !row.demonstration);

  if (demoRows.length > 0 && storedRows.length > 0) {
    return {
      ok: false,
      reason: "mixed_sources",
      message: "Demonstration records and this business's own records were requested together. Choose one source so the totals mean what they say.",
    };
  }

  const inWindow = usable.filter((row) => periodInPeriod(row.occurredOn, period));

  const byCurrency = new Map<string, FinancialRecord[]>();
  for (const row of usable) {
    byCurrency.set(row.currency, [...(byCurrency.get(row.currency) ?? []), row]);
  }
  const inWindowByCurrency = new Map<string, FinancialRecord[]>();
  for (const row of inWindow) {
    inWindowByCurrency.set(row.currency, [...(inWindowByCurrency.get(row.currency) ?? []), row]);
  }

  const groups: CurrencyGroup[] = [];
  for (const [currency, windowRows] of inWindowByCurrency) {
    const currencyRows = byCurrency.get(currency) ?? [];
    groups.push(buildGroup(currency, period, windowRows, currencyRows));
  }
  groups.sort((a, b) => {
    if (a.recordCount !== b.recordCount) return b.recordCount - a.recordCount;
    return a.currency < b.currency ? -1 : 1;
  });

  const primary = pickPrimary(groups, request.preferredCurrency);
  if (primary) {
    groups.sort((a, b) => {
      if (a.currency === primary.currency) return -1;
      if (b.currency === primary.currency) return 1;
      if (a.recordCount !== b.recordCount) return b.recordCount - a.recordCount;
      return a.currency < b.currency ? -1 : 1;
    });
  }

  const currencies = [...byCurrency.keys()]
    .filter((currency) => inWindowByCurrency.has(currency))
    .sort();

  const report = {
    period,
    currencies,
    singleCurrency: currencies.length <= 1,
    groups,
    primary,
    insights: primary
      ? insightsFor(primary, groups, period, request.pipeline, unusable.length)
      : [],
    recordCount: inWindow.length,
    saleCount: inWindow.filter((row) => row.kind === "sale").length,
    expenseCount: inWindow.filter((row) => row.kind === "expense").length,
    unusableCount: unusable.length,
    demonstration: usable.length > 0 && demoRows.length === usable.length,
    source: inWindow.length === 0
      ? "none" as const
      : (demoRows.length > 0 ? "demo" as const : "stored" as const),
  } satisfies FinancialReport;

  return { ok: true, report };
}
