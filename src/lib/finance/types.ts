/**
 * M10.5 — Financial Intelligence domain types.
 *
 * Two rules shape every type in this milestone, and they are the reason the
 * layer exists at all:
 *
 *   1. **An estimate is not income.** `enquiries` and `leads` (M10.4) hold
 *      *expected* values. Only a `FinancialRecord` — a sale or an expense that
 *      someone actually recorded — contributes to revenue, expenses or profit.
 *      A lead reaching `converted` never creates a sale here, and it does not
 *      prove that money was received.
 *   2. **Money is an integer.** Every amount is a count of minor units
 *      (`₹1,250.50` is `125050`) paired with an explicit ISO currency code.
 *      Nothing in this layer multiplies or divides money by a floating-point
 *      number; ratios are computed as integer basis points.
 *
 * Amounts are always non-negative magnitudes and the `kind` says which way the
 * money moved, so a negative value can never appear by accident and a total can
 * be checked by adding one column.
 */

/* ------------------------------------------------------------------ */
/* Kinds                                                              */
/* ------------------------------------------------------------------ */

export const FINANCIAL_KINDS = ["sale", "expense"] as const;

export type FinancialKind = (typeof FINANCIAL_KINDS)[number];

export const FINANCIAL_KIND_LABELS: Record<FinancialKind, string> = {
  sale: "Recorded sale",
  expense: "Recorded expense",
};

/**
 * The expense vocabulary. Categories are a closed list rather than free text so
 * "expenses by category" groups truthfully instead of charting every spelling a
 * person typed.
 */
export const EXPENSE_CATEGORIES = [
  "materials",
  "labour",
  "delivery",
  "marketing",
  "tools",
  "rent",
  "other",
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  materials: "Materials",
  labour: "Labour",
  delivery: "Delivery",
  marketing: "Marketing",
  tools: "Tools & software",
  rent: "Rent & space",
  other: "Other",
};

export function isFinancialKind(value: unknown): value is FinancialKind {
  return typeof value === "string"
    && (FINANCIAL_KINDS as readonly string[]).includes(value);
}

export function isExpenseCategory(value: unknown): value is ExpenseCategory {
  return typeof value === "string"
    && (EXPENSE_CATEGORIES as readonly string[]).includes(value);
}

/* ------------------------------------------------------------------ */
/* Records                                                            */
/* ------------------------------------------------------------------ */

/**
 * One financial record as the application reads and writes it.
 *
 * `demonstration` is part of the row, not a UI decoration: the dashboard, the
 * charts and the assistant all read it, so demonstration figures can be
 * labelled everywhere and can never be quietly blended with stored records.
 */
export interface FinancialRecord {
  id: string;
  businessId: string;
  kind: FinancialKind;
  /** Integer minor units. Never negative, never fractional. */
  amountMinorUnits: number;
  /** ISO-4217-style three uppercase letters, taken from the row itself. */
  currency: string;
  /** Inclusive calendar day, `YYYY-MM-DD`. Month grouping derives from this. */
  occurredOn: string;
  title: string;
  productId: string | null;
  /** Resolved product name, or null when the item left the catalogue. */
  productName: string | null;
  /**
   * The M10.4 lead this sale was filed against, when there is one. The database
   * allows at most one sale per lead, so a lead can never be counted twice.
   */
  leadId: string | null;
  category: ExpenseCategory | null;
  note: string | null;
  demonstration: boolean;
  createdAt: string | null;
}

/** What a client may ask to record; everything else is derived server-side. */
export interface FinancialInput {
  kind: FinancialKind;
  amountMinorUnits: number;
  currency: string;
  occurredOn: string;
  title: string;
  productId: string | null;
  leadId: string | null;
  category: ExpenseCategory | null;
  note: string | null;
}

/* ------------------------------------------------------------------ */
/* Periods                                                            */
/* ------------------------------------------------------------------ */

export const PERIOD_PRESETS = ["30d", "90d", "12m", "all"] as const;

export type PeriodPreset = (typeof PERIOD_PRESETS)[number];

export const PERIOD_PRESET_LABELS: Record<PeriodPreset, string> = {
  "30d": "Last 30 days",
  "90d": "Last 90 days",
  "12m": "Last 12 months",
  all: "All recorded time",
};

export function isPeriodPreset(value: unknown): value is PeriodPreset {
  return typeof value === "string"
    && (PERIOD_PRESETS as readonly string[]).includes(value);
}

/** An inclusive reporting window of calendar days. */
export interface FinancialPeriod {
  /** `YYYY-MM-DD`, or null for an open-ended "all time" start. */
  from: string | null;
  /** `YYYY-MM-DD`, or null for an open-ended "all time" end. */
  to: string | null;
  preset: PeriodPreset;
  label: string;
}

/* ------------------------------------------------------------------ */
/* Reports                                                            */
/* ------------------------------------------------------------------ */

/**
 * Everything the dashboard shows for one currency. A currency is its own group
 * because adding 100 INR to 100 USD would be a fabricated number: two
 * currencies in the data means two groups on the screen, each labelled, never
 * one blended total.
 */
export interface CurrencyGroup {
  currency: string;
  revenueMinorUnits: number;
  expenseMinorUnits: number;
  netProfitMinorUnits: number;
  saleCount: number;
  expenseCount: number;
  /** Mean recorded sale, integer minor units. 0 when there is no sale. */
  averageSaleMinorUnits: number;
  series: ReportSeriesPoint[];
  revenueByProduct: ProductRevenue[];
  expensesByCategory: CategoryExpense[];
  comparison: PeriodComparison;
  /** Calendar months inside the period that hold at least one record. */
  monthsWithData: number;
  recordCount: number;
  empty: boolean;
}

export interface ReportSeriesPoint {
  /** `YYYY-MM` bucket key. */
  month: string;
  label: string;
  revenueMinorUnits: number;
  expenseMinorUnits: number;
  netProfitMinorUnits: number;
  saleCount: number;
  expenseCount: number;
  hasData: boolean;
}

export interface ProductRevenue {
  productId: string | null;
  label: string;
  revenueMinorUnits: number;
  saleCount: number;
  /** Share of this currency's period revenue, in basis points (10000 = 100%). */
  shareBasisPoints: number;
  currency: string;
}

export interface CategoryExpense {
  category: ExpenseCategory;
  label: string;
  amountMinorUnits: number;
  count: number;
  shareBasisPoints: number;
  currency: string;
}

/**
 * Comparison with the immediately preceding window of the same length.
 * `available` is false whenever the previous window holds no records, and the
 * reason is shown instead of a growth percentage.
 */
export type PeriodComparison =
  | {
      available: true;
      previousLabel: string;
      previousRevenueMinorUnits: number;
      previousExpenseMinorUnits: number;
      previousNetProfitMinorUnits: number;
      revenueChangeMinorUnits: number;
      netProfitChangeMinorUnits: number;
      currency: string;
    }
  | { available: false; reason: string };

export type InsightKind = "observation" | "recommendation";

/**
 * An insight always carries the figures it was computed from. A recommendation
 * is a suggestion about where to look, never a forecast of future income.
 */
export interface FinancialInsight {
  id: string;
  kind: InsightKind;
  statement: string;
  /** The exact computed figures behind the statement. */
  evidence: string[];
}

/** Pipeline context from M10.4, supplied only when those records were read. */
export interface PipelineContext {
  productLabel: string;
  enquiries: number;
  convertedLeads: number;
}

export interface FinancialReport {
  period: FinancialPeriod;
  /** Every currency with records inside the period. */
  currencies: string[];
  /** True when all records share one currency, so one total is honest. */
  singleCurrency: boolean;
  /** Ordered with the primary currency first. */
  groups: CurrencyGroup[];
  /** The group the charts and insights are drawn from, or null when empty. */
  primary: CurrencyGroup | null;
  insights: FinancialInsight[];
  /** Records inside the period, all kinds, all currencies. */
  recordCount: number;
  saleCount: number;
  expenseCount: number;
  /** Records excluded because their day, kind, amount or currency could not be trusted. */
  unusableCount: number;
  /** True when every record in this report came from the demonstration dataset. */
  demonstration: boolean;
  /** "none" when no usable record was in the period at all. */
  source: "demo" | "stored" | "none";
}

export type ReportOutcome =
  | { ok: true; report: FinancialReport }
  | { ok: false; reason: "mixed_sources"; message: string };
