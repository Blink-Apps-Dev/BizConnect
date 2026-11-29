"use client";

/**
 * M10.5 — the one financial dashboard.
 *
 * One screen, one report object, one array of records. The cards, the charts,
 * the breakdowns, the insights and the record list are all drawn from the same
 * `FinancialReport` that the service built from the rows inside the period, so a
 * figure cannot disagree with itself depending on which part of the page a
 * person looks at. Nothing in this file adds, divides or rounds money; every
 * amount is already computed in `src/lib/finance/report.ts`.
 *
 * Two shapes matter here:
 *
 *   - **A period with no records has no totals.** When `report.primary` is null
 *     the dashboard says so and offers a wider window instead of drawing cards
 *     full of zeros that would read like a real result.
 *   - **Two currencies are two dashboards-worth of figures, side by side.**
 *     `report.groups` is one group per currency; each group names its currency
 *     and none of them are ever summed together.
 *
 * The demo dataset and the stored ledger are the same view with the same
 * components — the difference is a labelled pill and the note under the header,
 * never a different set of numbers.
 */

import { useId, useState } from "react";
import { RefreshCw, Scale } from "lucide-react";
import {
  Button,
  Card,
  SectionTitle,
  TextInput,
} from "@/components/ui";
import { cn } from "@/lib/utils";
import { formatAmount } from "@/lib/finance/money";
import { describePeriod } from "@/lib/finance/period";
import { DEMO_MODE_PILL } from "@/lib/finance/demo";
import {
  PERIOD_PRESETS,
  PERIOD_PRESET_LABELS,
  type CurrencyGroup,
  type FinancialPeriod,
  type FinancialRecord,
  type FinancialReport,
  type PeriodPreset,
  type ProductRevenue,
} from "@/lib/finance/types";
import type { FinanceLeadRef, FinanceProductOption } from "@/lib/finance/service";
import { BreakdownBars, MonthlyTrendChart } from "./FinanceCharts";
import {
  GroupMetrics,
  InsightList,
  MultiCurrencyNotice,
  RecordList,
} from "./FinanceFacts";
import { RecordForm, type RecordBody, type RecordFormResult } from "./RecordForm";

/** What the person asked to see; the source resolves it into `FinancialPeriod`. */
export interface FinancePeriodChoice {
  preset: PeriodPreset | "custom";
  /** `YYYY-MM-DD` or empty. Only used when `preset` is `"custom"`. */
  from: string;
  to: string;
  /** Empty means "no preference": the report leads with the busiest currency. */
  currency: string;
}

export const CUSTOM_PERIOD = "custom" as const;

export interface FinanceDashboardProps {
  /** Server-supplied calendar day, used as the latest entryable date. */
  today: string;
  businessName: string;
  /** True when the rows on screen come from the demonstration dataset. */
  demonstration: boolean;
  period: FinancialPeriod;
  report: FinancialReport;
  rows: FinancialRecord[];
  products: FinanceProductOption[];
  openLeads: FinanceLeadRef[];
  choice: FinancePeriodChoice;
  onChoice: (next: FinancePeriodChoice) => void;
  onRefresh: () => void;
  onRecord: (body: RecordBody) => Promise<RecordFormResult>;
  loading: boolean;
}

function SubHead({ title, note }: { title: string; note: string }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-2 min-w-0">
      <h3 className="font-display text-sm font-bold text-foreground-primary">{title}</h3>
      <p className="max-w-xl text-[11px] leading-relaxed text-foreground-muted min-w-0">{note}</p>
    </div>
  );
}

function chip(active: boolean): string {
  return cn(
    "shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45",
    active
      ? "border-accent bg-accent text-white"
      : "border-border bg-surface-sunken text-foreground-secondary hover:border-border-strong hover:text-foreground-primary",
  );
}

export function PeriodPicker({
  choice,
  onChoice,
  today,
  currencies,
  onRefresh,
  loading,
  demonstration,
}: {
  choice: FinancePeriodChoice;
  onChoice: (next: FinancePeriodChoice) => void;
  today: string;
  currencies: readonly string[];
  onRefresh: () => void;
  loading: boolean;
  demonstration: boolean;
}) {
  const custom = choice.preset === CUSTOM_PERIOD;
  const refreshNoteId = useId();
  const refreshDisabled = loading || demonstration;
  return (
    <Card className="p-4 space-y-3 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          className="flex flex-wrap gap-1.5 min-w-0"
          role="group"
          aria-label="Reporting period"
        >
          {[...PERIOD_PRESETS, CUSTOM_PERIOD].map((preset) => (
            <button
              key={preset}
              type="button"
              aria-pressed={choice.preset === preset}
              onClick={() => onChoice({ ...choice, preset })}
              className={chip(choice.preset === preset)}
            >
              {preset === CUSTOM_PERIOD ? "Custom range" : PERIOD_PRESET_LABELS[preset]}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="ghost"
            size="xs"
            onClick={onRefresh}
            disabled={refreshDisabled}
            aria-describedby={demonstration ? refreshNoteId : undefined}
          >
            <RefreshCw size={13} className={cn("mr-1", loading && "animate-spin")} />
            {loading ? "Loading" : "Refresh"}
          </Button>
          {demonstration && (
            <p id={refreshNoteId} className="text-[11px] text-foreground-muted">
              Demonstration figures rebuild from the selected day and browser records; there is no remote report to refresh.
            </p>
          )}
        </div>
      </div>

      {custom && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-md">
          <TextInput
            label="From"
            type="date"
            value={choice.from}
            max={choice.to.length > 0 ? choice.to : today}
            onChange={(event) =>
              onChoice({ ...choice, from: event.target.value })
            }
          />
          <TextInput
            label="To"
            type="date"
            value={choice.to}
            min={choice.from.length > 0 ? choice.from : undefined}
            max={today}
            onChange={(event) => onChoice({ ...choice, to: event.target.value })}
          />
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {currencies.length > 1 && (
          <div
            className="flex flex-wrap gap-1.5 min-w-0"
            role="group"
            aria-label="Currency shown first"
          >
            <button
              type="button"
              aria-pressed={choice.currency.length === 0}
              onClick={() => onChoice({ ...choice, currency: "" })}
              className={chip(choice.currency.length === 0)}
            >
              Most recorded
            </button>
            {currencies.map((entry) => (
              <button
                key={entry}
                type="button"
                aria-pressed={choice.currency === entry}
                onClick={() => onChoice({ ...choice, currency: entry })}
                className={chip(choice.currency === entry)}
              >
                {entry}
              </button>
            ))}
          </div>
        )}
        <p className="text-[11px] text-foreground-muted">
          {currencies.length > 1
            ? "Picking a currency changes which figures lead the page. Amounts are still reported per currency and never added together."
            : "The period changes which records are counted. Comparisons use the window of the same length immediately before it."}
        </p>
      </div>
    </Card>
  );
}

function EmptyPeriod({
  period,
  demonstration,
  onChoice,
  choice,
}: {
  period: FinancialPeriod;
  demonstration: boolean;
  onChoice: (next: FinancePeriodChoice) => void;
  choice: FinancePeriodChoice;
}) {
  return (
    <Card className="p-6 max-w-2xl">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-surface-raised flex items-center justify-center shrink-0">
          <Scale size={18} className="text-foreground-muted" />
        </div>
        <div className="min-w-0">
          <h3 className="text-base font-bold text-foreground-primary font-display">
            No usable record falls inside {period.label.toLowerCase()}
          </h3>
          <p className="text-sm text-foreground-secondary mt-1.5">
            {demonstration
              ? "The demonstration dataset has no usable sale or expense inside this window. A wider window may show its labelled example figures."
              : "The stored report returned no usable sale or expense inside this window; it does not prove that the ledger itself is empty. Only recorded money counts as revenue — a converted lead is not a sale."}
          </p>
          <div className="mt-4 flex flex-wrap gap-1.5">
            {(["90d", "12m", "all"] as const).map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => onChoice({ ...choice, preset, from: "", to: "" })}
                className={chip(false)}
              >
                {PERIOD_PRESET_LABELS[preset]}
              </button>
            ))}
          </div>
        </div>
      </div>
    </Card>
  );
}

function BestPerformers({
  rows,
  currency,
  periodLabel,
}: {
  rows: readonly ProductRevenue[];
  currency: string;
  periodLabel: string;
}) {
  const leaders = rows.slice(0, 3);
  if (leaders.length === 0) {
    return (
      <Card className="p-5">
        <SubHead
          title="Best-performing items"
          note={`for ${periodLabel}`}
        />
        <p className="text-sm text-foreground-secondary mt-3">
          No recorded sale in {currency} names a catalogue item in this period, so
          there is nothing to rank. Ranking needs recorded sales, not enquiries.
        </p>
      </Card>
    );
  }
  return (
    <Card className="p-4 min-w-0">
      <SubHead
        title="Best-performing items"
        note={`ranked by recorded revenue in ${periodLabel}, not by enquiries or lead estimates`}
      />
      <ol className="mt-4 space-y-2">
        {leaders.map((row, index) => (
          <li
            key={`${row.productId ?? row.label}`}
            className="flex flex-wrap items-center gap-2 rounded-xl border border-border px-3 py-2.5"
          >
            <span className="w-6 h-6 rounded-lg bg-accent-soft text-accent-text text-[11px] font-bold flex items-center justify-center shrink-0">
              {index + 1}
            </span>
            <span className="text-sm font-semibold text-foreground-primary min-w-0 flex-1">
              {row.label}
            </span>
            <span className="text-sm font-bold text-foreground-primary tabular-nums">
              {formatAmount(row.revenueMinorUnits, row.currency)}
            </span>
            <span className="text-[11px] text-foreground-muted tabular-nums">
              {row.saleCount} recorded sale{row.saleCount === 1 ? "" : "s"} ·{" "}
              {currency}
            </span>
          </li>
        ))}
      </ol>
      <p className="text-[11px] text-foreground-muted mt-3">
        Share of period revenue is computed as integer basis points over recorded
        sales only.
      </p>
    </Card>
  );
}

function GroupSection({
  group,
  periodLabel,
  primary,
}: {
  group: CurrencyGroup;
  periodLabel: string;
  primary: boolean;
}) {
  return (
    <div className="space-y-4 min-w-0">
      <GroupMetrics group={group} periodLabel={periodLabel} />
      {primary && (
        <>
          <Card className="p-4 min-w-0">
            <SubHead
              title="Recorded revenue, expenses and net profit by month"
              note={`only months inside ${periodLabel} · ${group.currency}`}
            />
            <div className="mt-4">
              <MonthlyTrendChart points={group.series} currency={group.currency} />
            </div>
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 min-w-0">
            <Card className="p-4 min-w-0">
              <SubHead
                title="Recorded revenue by item"
                note={`${periodLabel} · ${group.currency}`}
              />
              <div className="mt-4">
                <BreakdownBars
                  rows={group.revenueByProduct.map((row) => ({
                    label: row.label,
                    amountMinorUnits: row.revenueMinorUnits,
                    shareBasisPoints: row.shareBasisPoints,
                    count: row.saleCount,
                  }))}
                  currency={group.currency}
                  tone="revenue"
                  emptyLabel="No recorded sale names a catalogue item in this period"
                  countUnit="recorded sales"
                />
              </div>
            </Card>

            <Card className="p-4 min-w-0">
              <SubHead
                title="Recorded expenses by category"
                note={`${periodLabel} · ${group.currency}`}
              />
              <div className="mt-4">
                <BreakdownBars
                  rows={group.expensesByCategory.map((row) => ({
                    label: row.label,
                    amountMinorUnits: row.amountMinorUnits,
                    shareBasisPoints: row.shareBasisPoints,
                    count: row.count,
                  }))}
                  currency={group.currency}
                  tone="expense"
                  emptyLabel="No expense was recorded in this period"
                  countUnit="records"
                />
              </div>
            </Card>
          </div>

          <BestPerformers
            rows={group.revenueByProduct}
            currency={group.currency}
            periodLabel={periodLabel}
          />
        </>
      )}
    </div>
  );
}

export function FinanceDashboard({
  today,
  businessName,
  demonstration,
  period,
  report,
  rows,
  products,
  openLeads,
  choice,
  onChoice,
  onRefresh,
  onRecord,
  loading,
}: FinanceDashboardProps) {
  const [formOpen, setFormOpen] = useState(false);
  const primary = report.primary;

  return (
    <div className="space-y-5 min-w-0">
      <SectionTitle
        eyebrow="Financial Intelligence"
        title={businessName}
        subtitle={
          demonstration
            ? "Every figure below comes from the labelled demonstration dataset and browser-added example records for the chosen period, never from the stored ledger. Enquiries and lead estimates are not revenue, and nothing is sent anywhere."
            : "Every figure below comes from this business's stored ledger records for the chosen period. Enquiries and lead estimates are never counted as revenue, and nothing here is sent anywhere."
        }
        action={
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
              demonstration
                ? "border-warning-border bg-warning-soft text-warning-text"
                : "border-border bg-surface text-foreground-secondary",
            )}
          >
            {demonstration ? DEMO_MODE_PILL : "Stored records"}
          </span>
        }
      />

      <PeriodPicker
        choice={choice}
        onChoice={onChoice}
        today={today}
        currencies={report.currencies}
        onRefresh={onRefresh}
        loading={loading}
        demonstration={demonstration}
      />

      {primary === null ? (
        <EmptyPeriod
          period={period}
          demonstration={demonstration}
          onChoice={onChoice}
          choice={choice}
        />
      ) : (
        <div className="space-y-6 min-w-0">
          {!report.singleCurrency && (
            <MultiCurrencyNotice
              currencies={report.currencies}
              primaryCurrency={primary.currency}
            />
          )}

          {report.groups.map((group) => (
            <GroupSection
              key={group.currency}
              group={group}
              periodLabel={period.label}
              primary={group.currency === primary.currency}
            />
          ))}

          <div className="min-w-0">
            <SubHead
              title="What the records say"
              note="observations computed from this period, kept apart from suggestions"
            />
            <div className="mt-3">
              <InsightList insights={report.insights} />
            </div>
          </div>
        </div>
      )}

      <div className="min-w-0">
        <SubHead
          title="The records behind every figure"
          note={`${report.recordCount} in ${describePeriod(period)}${
            report.unusableCount > 0
              ? ` · ${report.unusableCount} excluded as unusable`
              : ""
          }`}
        />
        <div className="mt-3">
          <RecordList records={rows} />
        </div>
      </div>

      <Card className="p-4 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SubHead
            title={demonstration ? "Add a demonstration record" : "Record a sale or expense"}
            note={
              demonstration
                ? "stored in this browser, labelled as demonstration data"
                : "one sale per converted lead, and a date cannot be in the future"
            }
          />
          <Button
            variant={formOpen ? "secondary" : "primary"}
            size="xs"
            onClick={() => setFormOpen((open) => !open)}
          >
            {formOpen ? "Close" : "Add a record"}
          </Button>
        </div>
        {formOpen && (
          <div className="mt-4">
            <RecordForm
              today={today}
              products={products}
              openLeads={openLeads}
              demonstration={demonstration}
              onRecord={onRecord}
            />
          </div>
        )}
      </Card>
    </div>
  );
}
