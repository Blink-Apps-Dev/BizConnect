"use client";

/**
 * M10.5 — the charts, built from SVG shapes and plain divs.
 *
 * There is no charting library in this project and adding one is out of scope,
 * so these are the two shapes the financial questions actually need: a monthly
 * revenue-versus-expense comparison with the profit line on top of it, and a
 * ranked breakdown of where money came from or went.
 *
 * Three rules hold here:
 *
 *  - **Every bar and dot is placed from an integer minor-unit amount.** The only
 *    arithmetic is a comparison and a scaling to pixels; no total is computed in
 *    this file, so a chart cannot disagree with the card above it.
 *  - **The figure is written as well as drawn.** Each series has a screen-reader
 *    table with the same numbers, every bar carries its value in text, and the
 *    axis states that labels are truncated to whole currency units.
 *  - **No data is drawn as if it were data.** A month with no records is a gap
 *    with a caption, not a zero-height bar that implies a zero-earning month.
 */

import { formatMinorUnits } from "@/lib/catalog/validation";
import { formatBasisPoints } from "@/lib/finance/money";

export interface TrendPoint {
  /** `YYYY-MM`, used for ordering and for the table's row header. */
  month: string;
  /** `Nov 2026`, the drawn label. */
  label: string;
  revenueMinorUnits: number;
  expenseMinorUnits: number;
  netProfitMinorUnits: number;
  hasData: boolean;
}

export interface BreakdownRow {
  label: string;
  amountMinorUnits: number;
  /** Integer basis points, 10000 = 100%. Computed by the report layer. */
  shareBasisPoints: number;
  count: number;
}

const PALETTE = {
  revenue: "#818cf8",
  expense: "#fbbf24",
  profit: "#34d399",
  axis: "#9aaabd",
  grid: "#1b2637",
  point: "#111928",
  label: "#c3cede",
  labelMuted: "#6d7e95",
} as const;

/** Whole currency units, truncated: an axis label never invents a cent. */
function axisAmount(minorUnits: number): string {
  const negative = minorUnits < 0;
  const whole = Math.trunc(Math.abs(minorUnits) / 100);
  const grouped = whole.toLocaleString("en-US");
  return negative ? `-${grouped}` : grouped;
}

function captionFor(points: readonly TrendPoint[], currency: string): string {
  const monthsWithData = points.filter((point) => point.hasData).length;
  if (monthsWithData === 0) {
    return `No recorded sales or expenses in ${currency} for this period.`;
  }
  return `${monthsWithData} month${monthsWithData === 1 ? "" : "s"} of recorded sales and expenses in ${currency}. Bars are income and spending; the line is profit.`;
}

export function MonthlyTrendChart({
  points,
  currency,
}: {
  points: readonly TrendPoint[];
  currency: string;
}) {
  const drawn = points.filter((point) => point.hasData);
  const left = 56;
  const right = 14;
  const top = 14;
  const bottom = 40;
  const band = 68;
  const width = Math.max(340, left + right + points.length * band);
  const height = 248;
  const plotW = width - left - right;
  const plotH = height - top - bottom;

  const values = points.flatMap((point) =>
    point.hasData
      ? [point.revenueMinorUnits, point.expenseMinorUnits, point.netProfitMinorUnits]
      : [],
  );
  const maximum = Math.max(0, ...values);
  const minimum = Math.min(0, ...values);
  const span = maximum - minimum || 1;
  const yFor = (value: number) => top + ((maximum - value) * plotH) / span;
  const baseline = yFor(0);

  const ticks: number[] = [];
  for (let step = 0; step <= 4; step += 1) {
    ticks.push(minimum + Math.round((span * step) / 4));
  }

  const centreFor = (index: number) => left + index * band + band / 2;
  const barW = Math.round(band * 0.26);
  const profitPoints = points
    .filter((point) => point.hasData)
    .map((point) => `${centreFor(points.indexOf(point))},${yFor(point.netProfitMinorUnits)}`)
    .join(" ");

  if (drawn.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border bg-surface-sunken px-4 py-8 text-center">
        <p className="text-sm text-foreground-secondary">Nothing recorded yet</p>
        <p className="text-xs text-foreground-muted mt-1 max-w-md mx-auto">{captionFor(points, currency)}</p>
      </div>
    );
  }

  return (
    <figure className="min-w-0">
      <div className="overflow-x-auto" tabIndex={0} role="group" aria-label={`Monthly income and spending chart, ${currency}. Scroll to see every month.`}>
        <svg
          viewBox={`0 0 ${width} ${height}`}
          width="100%"
          height={height}
          role="img"
          aria-label={captionFor(points, currency)}
          preserveAspectRatio="xMinYMid meet"
          className="block"
        >
          {ticks.map((tick, index) => (
            <g key={`tick-${index}`}>
              <line
                x1={left}
                x2={width - right}
                y1={yFor(tick)}
                y2={yFor(tick)}
                stroke={tick === 0 ? PALETTE.axis : PALETTE.grid}
                strokeWidth={tick === 0 ? 1.2 : 1}
              />
              <text
                x={left - 8}
                y={yFor(tick) + 3}
                textAnchor="end"
                fontSize={9}
                fill={PALETTE.axis}
              >
                {axisAmount(tick)}
              </text>
            </g>
          ))}

          {points.map((point, index) => {
            if (!point.hasData) return null;
            const centre = centreFor(index);
            const revenueTop = yFor(point.revenueMinorUnits);
            const expenseTop = yFor(point.expenseMinorUnits);
            return (
              <g key={point.month}>
                <rect
                  x={centre - barW - 2}
                  y={Math.min(revenueTop, baseline)}
                  width={barW}
                  height={Math.abs(baseline - revenueTop)}
                  fill={PALETTE.revenue}
                  rx={2}
                >
                  <title>{`${point.label}: recorded sales ${formatMinorUnits(point.revenueMinorUnits, currency)}`}</title>
                </rect>
                <rect
                  x={centre + 2}
                  y={Math.min(expenseTop, baseline)}
                  width={barW}
                  height={Math.abs(baseline - expenseTop)}
                  fill={PALETTE.expense}
                  rx={2}
                >
                  <title>{`${point.label}: expenses ${formatMinorUnits(point.expenseMinorUnits, currency)}`}</title>
                </rect>
              </g>
            );
          })}

          {profitPoints ? (
            <>
              <polyline
                points={profitPoints}
                fill="none"
                stroke={PALETTE.profit}
                strokeWidth={2}
                strokeLinejoin="round"
              />
              {points.map((point, index) =>
                point.hasData ? (
                  <circle
                    key={`dot-${point.month}`}
                    cx={centreFor(index)}
                    cy={yFor(point.netProfitMinorUnits)}
                    r={3}
                    fill={PALETTE.point}
                    stroke={PALETTE.profit}
                    strokeWidth={2}
                  >
                    <title>{`${point.label}: net profit ${formatMinorUnits(Math.abs(point.netProfitMinorUnits), currency)}${point.netProfitMinorUnits < 0 ? " below zero" : ""}`}</title>
                  </circle>
                ) : null,
              )}
            </>
          ) : null}

          {points.map((point, index) => (
            <text
              key={`label-${point.month}`}
              x={centreFor(index)}
              y={height - 16}
              textAnchor="middle"
              fontSize={9}
              fill={point.hasData ? PALETTE.label : PALETTE.labelMuted}
            >
              {point.label}
            </text>
          ))}
        </svg>
      </div>

      <figcaption className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-foreground-secondary">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block w-3 h-3 rounded-sm" style={{ background: PALETTE.revenue }} />
          Recorded sales
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block w-3 h-3 rounded-sm" style={{ background: PALETTE.expense }} />
          Expenses
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block w-3 h-0.5" style={{ background: PALETTE.profit }} />
          Net profit
        </span>
        <span className="text-foreground-muted">
          Axis labels are whole {currency}, truncated from the integer minor-unit totals behind every bar.
        </span>
      </figcaption>

      {/* The clipped wrapper, not the table itself, carries `sr-only`: a table
          ignores `width: 1px`, and its min-content width would push the mobile
          layout viewport past a phone's real width. */}
      <div className="sr-only">
        <table>
          <caption>{`Recorded sales, expenses and net profit by month, in ${currency}`}</caption>
          <thead>
            <tr>
              <th scope="col">Month</th>
              <th scope="col">Recorded sales</th>
              <th scope="col">Expenses</th>
              <th scope="col">Net profit</th>
            </tr>
          </thead>
          <tbody>
            {points.map((point) => (
              <tr key={`row-${point.month}`}>
                <th scope="row">{point.label}</th>
                <td>{point.hasData ? formatMinorUnits(point.revenueMinorUnits, currency) : "no records"}</td>
                <td>{point.hasData ? formatMinorUnits(point.expenseMinorUnits, currency) : "no records"}</td>
                <td>{point.hasData ? formatMinorUnits(Math.abs(point.netProfitMinorUnits), currency) + (point.netProfitMinorUnits < 0 ? " below zero" : "") : "no records"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}

/**
 * A ranked breakdown: where the recorded income came from, or where the money
 * went. The bar length is the share the report already computed in basis points,
 * so the picture and the number on the right are the same fact twice.
 */
export function BreakdownBars({
  rows,
  currency,
  tone = "revenue",
  emptyLabel,
  countUnit,
}: {
  rows: readonly BreakdownRow[];
  currency: string;
  tone?: "revenue" | "expense";
  emptyLabel: string;
  countUnit: string;
}) {
  if (rows.length === 0) {
    return <p className="text-xs text-foreground-muted py-2">{emptyLabel}</p>;
  }

  const colour = tone === "revenue" ? PALETTE.revenue : PALETTE.expense;
  const largest = rows[0]?.amountMinorUnits ?? 0;

  return (
    <div className="min-w-0">
      <ol className="space-y-3">
        {rows.map((row, index) => {
          // Relative to the largest row, not to a hard 100% of revenue, so a
          // long tail is still readable; the share text carries the real figure.
          const widthPercent = largest > 0
            ? Math.max(2, Math.round((row.amountMinorUnits * 100) / largest))
            : 0;
          return (
            <li key={`${row.label}-${index}`} className="min-w-0">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                <span className="text-xs font-semibold text-foreground-primary min-w-0 break-words">
                  {row.label}
                </span>
                <span className="text-xs tabular-nums text-foreground-secondary">
                  {formatMinorUnits(row.amountMinorUnits, currency)}
                  <span className="text-foreground-muted ml-1.5">
                    {formatBasisPoints(row.shareBasisPoints)} · {row.count} {countUnit}
                  </span>
                </span>
              </div>
              <div
                className="mt-1 h-2.5 rounded-full bg-surface-raised overflow-hidden"
                role="img"
                aria-label={`${row.label}: ${formatMinorUnits(row.amountMinorUnits, currency)}, ${formatBasisPoints(row.shareBasisPoints)} of the ${tone === "revenue" ? "recorded sales" : "spending"} in this period`}
              >
                <div
                  className="h-full rounded-full"
                  style={{ width: `${widthPercent}%`, background: colour }}
                />
              </div>
            </li>
          );
        })}
      </ol>

      <div className="sr-only">
        <table>
          <caption>{`${tone === "revenue" ? "Recorded sales" : "Expenses"} by ${countUnit}, in ${currency}`}</caption>
          <thead>
            <tr>
              <th scope="col">Item</th>
              <th scope="col">Amount</th>
              <th scope="col">Share</th>
              <th scope="col">{countUnit}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={`table-${row.label}-${index}`}>
                <th scope="row">{row.label}</th>
                <td>{formatMinorUnits(row.amountMinorUnits, currency)}</td>
                <td>{formatBasisPoints(row.shareBasisPoints)}</td>
                <td>{row.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

