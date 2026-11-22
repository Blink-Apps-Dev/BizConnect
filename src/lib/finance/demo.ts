/**
 * M10.5 — the demonstration dataset.
 *
 * The figures below are fictional. They exist so the dashboard, the charts, the
 * insights and the assistant can be shown and tested on a machine that has no
 * real ledger, and three rules keep that honest:
 *
 * 1. **Deterministic.** Every record comes from the fixed table in this file.
 *    No `Math.random`, no `Date.now`: the same `today` always produces the same
 *    rows, so a test can assert an exact total and a judge sees the same numbers
 *    twice in a row.
 * 2. **Stable ids, so refreshing cannot double-seed.** Each record keeps the
 *    same id across runs. Rows are *derived* from this table rather than
 *    written into storage, so there is no second copy to append; the small
 *    overlay a person adds through the demo form is deduplicated by a
 *    fingerprint of its own contents (`demoRecordFingerprint`), which is also
 *    what stops the same sale being filed twice by a double click.
 * 3. **Labelled and quarantined.** `demonstration` is `true` on every row, the
 *    business id is the seeded demo business, and a report that mixes these
 *    rows with stored records is refused by `buildFinancialReport` instead of
 *    adding them together.
 *
 * Amounts are the seeded catalogue prices (`src/lib/domain/seed.ts`) in integer
 * minor units, so a sale of the Summer Floral Dress is `149900` = ₹1,499.00 and
 * the revenue-by-product chart matches the catalogue the Inbox quotes from.
 */

import type { ExpenseCategory, FinancialInput, FinancialKind, FinancialRecord } from "./types";
import { isIsoDate, resolvePeriod, shiftDays } from "./period";

export const DEMO_DATASET_VERSION = 1;

/** Shown wherever demonstration figures appear. */
export const DEMO_DATASET_LABEL =
  "Demonstration dataset — fictional records for the seeded Bloom Boutique workspace";

/** What the label says in one short pill. */
export const DEMO_MODE_PILL = "Demonstration data";

/** localStorage key for the small overlay a person adds through the demo form. */
export const DEMO_FINANCE_OVERLAY_KEY = "bizconnect.finance.demo.overlay.v1";

const CATALOGUE = {
  prod_floral: { name: "Summer Floral Dress", minor: 149_900 },
  prod_kurti: { name: "Classic Cotton Kurti", minor: 89_900 },
  prod_casual: { name: "Premium Casual Set", minor: 179_900 },
  prod_top: { name: "Everyday Cotton Top", minor: 69_900 },
  prod_party: { name: "Elegant Party Wear Dress", minor: 249_900 },
  prod_traditional: { name: "Traditional Collection", minor: 129_900 },
} as const;

type CatalogueKey = keyof typeof CATALOGUE;

interface DemoSpec {
  /** Stable across runs; `demo_fin_001` and up. */
  id: string;
  kind: FinancialKind;
  amountMinorUnits: number;
  currency: string;
  /** Days back from `today`. Used for the recent block so the 30-day period is never empty. */
  daysAgo?: number;
  /** Months back from the reporting month, plus the day of that month (1–26 so every month is valid). */
  monthsBack?: number;
  day?: number;
  title: string;
  productId?: CatalogueKey;
  category?: ExpenseCategory;
  note?: string;
}

/**
 * The recent block is expressed in days so that on the 1st of a month the
 * "last 30 days" period still has records to report, instead of showing an
 * empty dashboard on some days of the month.
 */
const RECENT: DemoSpec[] = [
  { id: "demo_fin_001", kind: "sale", amountMinorUnits: CATALOGUE.prod_floral.minor, currency: "INR", daysAgo: 2, title: "Summer Floral Dress · counter sale", productId: "prod_floral" },
  { id: "demo_fin_002", kind: "expense", amountMinorUnits: 42_500, currency: "INR", daysAgo: 4, title: "Fabric order · cotton and rayon", category: "materials", note: "Two rolls, invoiced by the mill." },
  { id: "demo_fin_003", kind: "sale", amountMinorUnits: CATALOGUE.prod_kurti.minor + 3_100, currency: "INR", daysAgo: 6, title: "Classic Cotton Kurti · two pieces", productId: "prod_kurti", note: "Sizes M and L, paid in one go." },
  { id: "demo_fin_004", kind: "sale", amountMinorUnits: CATALOGUE.prod_party.minor, currency: "INR", daysAgo: 9, title: "Elegant Party Wear Dress · enquiry reply", productId: "prod_party" },
  { id: "demo_fin_005", kind: "expense", amountMinorUnits: 18_900, currency: "INR", daysAgo: 11, title: "Courier and packaging", category: "delivery" },
  { id: "demo_fin_006", kind: "sale", amountMinorUnits: CATALOGUE.prod_traditional.minor, currency: "INR", daysAgo: 15, title: "Traditional Collection · festive order", productId: "prod_traditional" },
  { id: "demo_fin_007", kind: "expense", amountMinorUnits: 25_000, currency: "INR", daysAgo: 18, title: "Catalogue photos", category: "marketing" },
  { id: "demo_fin_008", kind: "sale", amountMinorUnits: CATALOGUE.prod_top.minor, currency: "INR", daysAgo: 21, title: "Everyday Cotton Top · counter sale", productId: "prod_top" },
  { id: "demo_fin_009", kind: "expense", amountMinorUnits: 60_000, currency: "INR", daysAgo: 24, title: "Studio rent instalment", category: "rent" },
  { id: "demo_fin_010", kind: "sale", amountMinorUnits: CATALOGUE.prod_casual.minor, currency: "INR", daysAgo: 27, title: "Premium Casual Set · repeat customer", productId: "prod_casual" },
];

/**
 * The history block is expressed in calendar months so a 12-month chart has a
 * shape to read: a busy festive quarter, a slow quarter, and two records in a
 * second currency that must not be added into the rupee totals.
 */
const HISTORY: DemoSpec[] = [
  { id: "demo_fin_011", kind: "sale", amountMinorUnits: CATALOGUE.prod_floral.minor, currency: "INR", monthsBack: 1, day: 6, title: "Summer Floral Dress", productId: "prod_floral" },
  { id: "demo_fin_012", kind: "expense", amountMinorUnits: 38_000, currency: "INR", monthsBack: 1, day: 12, title: "Thread, buttons and lining", category: "materials" },
  { id: "demo_fin_013", kind: "sale", amountMinorUnits: CATALOGUE.prod_kurti.minor, currency: "INR", monthsBack: 1, day: 19, title: "Classic Cotton Kurti", productId: "prod_kurti" },
  { id: "demo_fin_014", kind: "sale", amountMinorUnits: 1_850_000, currency: "USD", monthsBack: 1, day: 22, title: "Export parcel · two dresses paid in USD", productId: "prod_party", note: "Currency kept separate from the rupee totals on purpose." },
  { id: "demo_fin_015", kind: "expense", amountMinorUnits: 12_400, currency: "INR", monthsBack: 1, day: 25, title: "Sewing machine service" },
  { id: "demo_fin_016", kind: "sale", amountMinorUnits: CATALOGUE.prod_party.minor, currency: "INR", monthsBack: 2, day: 5, title: "Elegant Party Wear Dress", productId: "prod_party" },
  { id: "demo_fin_017", kind: "sale", amountMinorUnits: CATALOGUE.prod_traditional.minor, currency: "INR", monthsBack: 2, day: 11, title: "Traditional Collection", productId: "prod_traditional" },
  { id: "demo_fin_018", kind: "expense", amountMinorUnits: 55_000, currency: "INR", monthsBack: 2, day: 14, title: "Festival stall fee", category: "marketing" },
  { id: "demo_fin_019", kind: "expense", amountMinorUnits: 60_000, currency: "INR", monthsBack: 2, day: 20, title: "Studio rent instalment", category: "rent" },
  { id: "demo_fin_020", kind: "sale", amountMinorUnits: CATALOGUE.prod_floral.minor * 2, currency: "INR", monthsBack: 3, day: 7, title: "Summer Floral Dress · two pieces", productId: "prod_floral" },
  { id: "demo_fin_021", kind: "expense", amountMinorUnits: 47_500, currency: "INR", monthsBack: 3, day: 9, title: "Bulk fabric purchase", category: "materials" },
  { id: "demo_fin_022", kind: "sale", amountMinorUnits: CATALOGUE.prod_casual.minor, currency: "INR", monthsBack: 3, day: 18, title: "Premium Casual Set", productId: "prod_casual" },
  { id: "demo_fin_023", kind: "sale", amountMinorUnits: 980_000, currency: "USD", monthsBack: 3, day: 24, title: "Export parcel · kurtis paid in USD", productId: "prod_kurti" },
  { id: "demo_fin_024", kind: "expense", amountMinorUnits: 30_000, currency: "INR", monthsBack: 3, day: 26, title: "Part-time stitching help", category: "labour" },
  { id: "demo_fin_025", kind: "sale", amountMinorUnits: CATALOGUE.prod_top.minor * 3, currency: "INR", monthsBack: 4, day: 8, title: "Everyday Cotton Top · three pieces", productId: "prod_top" },
  { id: "demo_fin_026", kind: "expense", amountMinorUnits: 60_000, currency: "INR", monthsBack: 4, day: 15, title: "Studio rent instalment", category: "rent" },
  { id: "demo_fin_027", kind: "expense", amountMinorUnits: 22_000, currency: "INR", monthsBack: 4, day: 21, title: "Design and listing software", category: "tools" },
  { id: "demo_fin_028", kind: "sale", amountMinorUnits: CATALOGUE.prod_floral.minor, currency: "INR", monthsBack: 5, day: 6, title: "Summer Floral Dress", productId: "prod_floral" },
  { id: "demo_fin_029", kind: "sale", amountMinorUnits: CATALOGUE.prod_traditional.minor, currency: "INR", monthsBack: 5, day: 13, title: "Traditional Collection", productId: "prod_traditional" },
  { id: "demo_fin_030", kind: "expense", amountMinorUnits: 61_000, currency: "INR", monthsBack: 5, day: 19, title: "Studio rent instalment", category: "rent" },
  { id: "demo_fin_031", kind: "expense", amountMinorUnits: 34_000, currency: "INR", monthsBack: 5, day: 25, title: "Courier batch", category: "delivery" },
  { id: "demo_fin_032", kind: "sale", amountMinorUnits: CATALOGUE.prod_casual.minor, currency: "INR", monthsBack: 6, day: 7, title: "Premium Casual Set", productId: "prod_casual" },
  { id: "demo_fin_033", kind: "expense", amountMinorUnits: 58_000, currency: "INR", monthsBack: 6, day: 12, title: "Fabric and thread", category: "materials" },
  { id: "demo_fin_034", kind: "expense", amountMinorUnits: 60_000, currency: "INR", monthsBack: 6, day: 20, title: "Studio rent instalment", category: "rent" },
  { id: "demo_fin_035", kind: "sale", amountMinorUnits: CATALOGUE.prod_top.minor * 2, currency: "INR", monthsBack: 7, day: 5, title: "Everyday Cotton Top · two pieces", productId: "prod_top" },
  { id: "demo_fin_036", kind: "expense", amountMinorUnits: 39_000, currency: "INR", monthsBack: 7, day: 9, title: "Fabric restock", category: "materials" },
  { id: "demo_fin_037", kind: "sale", amountMinorUnits: CATALOGUE.prod_floral.minor, currency: "INR", monthsBack: 7, day: 16, title: "Summer Floral Dress", productId: "prod_floral" },
  { id: "demo_fin_038", kind: "expense", amountMinorUnits: 60_000, currency: "INR", monthsBack: 7, day: 20, title: "Studio rent instalment", category: "rent" },
  { id: "demo_fin_039", kind: "expense", amountMinorUnits: 21_000, currency: "INR", monthsBack: 7, day: 24, title: "Courier batch", category: "delivery" },
  // A deliberately slow month, so the negative-profit observation and the
  // "spend exceeded income" state are demonstrable on a custom range.
  { id: "demo_fin_040", kind: "sale", amountMinorUnits: CATALOGUE.prod_kurti.minor, currency: "INR", monthsBack: 8, day: 6, title: "Classic Cotton Kurti", productId: "prod_kurti" },
  { id: "demo_fin_041", kind: "expense", amountMinorUnits: 88_000, currency: "INR", monthsBack: 8, day: 8, title: "Festive stock for a fair that under-sold", category: "materials", note: "Bought before the season; most of it is still on the shelf." },
  { id: "demo_fin_042", kind: "expense", amountMinorUnits: 60_000, currency: "INR", monthsBack: 8, day: 14, title: "Studio rent instalment", category: "rent" },
  { id: "demo_fin_043", kind: "sale", amountMinorUnits: CATALOGUE.prod_top.minor, currency: "INR", monthsBack: 8, day: 17, title: "Everyday Cotton Top", productId: "prod_top" },
  { id: "demo_fin_044", kind: "expense", amountMinorUnits: 45_000, currency: "INR", monthsBack: 8, day: 19, title: "Fair stall fee", category: "marketing" },
  { id: "demo_fin_045", kind: "expense", amountMinorUnits: 40_000, currency: "INR", monthsBack: 8, day: 23, title: "Extra stitching help", category: "labour" },
  { id: "demo_fin_046", kind: "sale", amountMinorUnits: CATALOGUE.prod_party.minor, currency: "INR", monthsBack: 9, day: 7, title: "Elegant Party Wear Dress", productId: "prod_party" },
  { id: "demo_fin_047", kind: "sale", amountMinorUnits: CATALOGUE.prod_casual.minor, currency: "INR", monthsBack: 9, day: 12, title: "Premium Casual Set", productId: "prod_casual" },
  { id: "demo_fin_048", kind: "expense", amountMinorUnits: 36_000, currency: "INR", monthsBack: 9, day: 15, title: "Thread, buttons and lining", category: "materials" },
  { id: "demo_fin_049", kind: "expense", amountMinorUnits: 60_000, currency: "INR", monthsBack: 9, day: 21, title: "Studio rent instalment", category: "rent" },
  { id: "demo_fin_050", kind: "sale", amountMinorUnits: CATALOGUE.prod_floral.minor, currency: "INR", monthsBack: 10, day: 4, title: "Summer Floral Dress", productId: "prod_floral" },
  { id: "demo_fin_051", kind: "sale", amountMinorUnits: CATALOGUE.prod_traditional.minor, currency: "INR", monthsBack: 10, day: 11, title: "Traditional Collection", productId: "prod_traditional" },
  { id: "demo_fin_052", kind: "expense", amountMinorUnits: 26_000, currency: "INR", monthsBack: 10, day: 18, title: "Courier batch", category: "delivery" },
  { id: "demo_fin_053", kind: "expense", amountMinorUnits: 60_000, currency: "INR", monthsBack: 10, day: 22, title: "Studio rent instalment", category: "rent" },
  { id: "demo_fin_054", kind: "sale", amountMinorUnits: CATALOGUE.prod_kurti.minor * 2, currency: "INR", monthsBack: 11, day: 6, title: "Classic Cotton Kurti · two pieces", productId: "prod_kurti" },
  { id: "demo_fin_055", kind: "expense", amountMinorUnits: 41_000, currency: "INR", monthsBack: 11, day: 10, title: "Fabric restock", category: "materials" },
  { id: "demo_fin_056", kind: "sale", amountMinorUnits: CATALOGUE.prod_top.minor, currency: "INR", monthsBack: 11, day: 17, title: "Everyday Cotton Top", productId: "prod_top" },
  { id: "demo_fin_057", kind: "expense", amountMinorUnits: 60_000, currency: "INR", monthsBack: 11, day: 20, title: "Studio rent instalment", category: "rent" },
];

function lastDayOfMonth(monthKey: string): number {
  const [year, month] = monthKey.split("-").map(Number);
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function specDay(spec: DemoSpec, today: string, monthKeys: string[]): string | null {
  if (typeof spec.daysAgo === "number") {
    return shiftDays(today, -spec.daysAgo);
  }
  if (spec.monthsBack === undefined || spec.day === undefined) return null;
  const key = monthKeys[Math.max(0, monthKeys.length - 1 - spec.monthsBack)] ?? monthKeys[0];
  if (!key) return null;
  const day = Math.min(spec.day, lastDayOfMonth(key));
  return `${key}-${String(day).padStart(2, "0")}`;
}

function historyMonthKeys(today: string): string[] {
  if (!isIsoDate(today)) return [];
  // The reporting window is exactly the 12 months the history block spans.
  const period = resolvePeriod("12m", today);
  if (period.from === null) return [];
  const keys: string[] = [];
  let cursor = period.from.slice(0, 7);
  const last = today.slice(0, 7);
  while (cursor <= last) {
    keys.push(cursor);
    const [year, month] = cursor.split("-").map(Number);
    const next = month === 12 ? 1 : month + 1;
    cursor = `${month === 12 ? year + 1 : year}-${String(next).padStart(2, "0")}`;
    if (keys.length > 24) break;
  }
  return keys;
}

/**
 * The demonstration records for `businessId`, oldest first.
 *
 * A `today` that is not a calendar day yields an empty dataset rather than
 * guesses, and any row that would land after `today` is dropped, so the demo
 * never shows a sale dated in the future.
 */
export function demoFinancialRecords(businessId: string, today: string): FinancialRecord[] {
  if (!isIsoDate(today) || businessId.trim().length === 0) return [];
  const monthKeys = historyMonthKeys(today);
  const created = `${today}T00:00:00.000Z`;

  const rows: FinancialRecord[] = [];
  for (const spec of [...RECENT, ...HISTORY]) {
    const occurredOn = specDay(spec, today, monthKeys);
    if (occurredOn === null || !isIsoDate(occurredOn) || occurredOn > today) continue;
    const product = spec.productId ? CATALOGUE[spec.productId] : undefined;
    rows.push({
      id: spec.id,
      businessId,
      kind: spec.kind,
      amountMinorUnits: spec.amountMinorUnits,
      currency: spec.currency,
      occurredOn,
      title: spec.title,
      productId: product ? spec.productId! : null,
      productName: product ? product.name : null,
      leadId: null,
      category: spec.category ?? null,
      note: spec.note ?? null,
      demonstration: true,
      createdAt: created,
    });
  }

  rows.sort((a, b) => {
    if (a.occurredOn !== b.occurredOn) return a.occurredOn < b.occurredOn ? -1 : 1;
    return a.id < b.id ? -1 : 1;
  });
  return rows;
}

/** How many rows the dataset holds for a day — used by the honest empty state. */
export function demoFinancialRecordCount(businessId: string, today: string): number {
  return demoFinancialRecords(businessId, today).length;
}

/**
 * A fingerprint of the content of a record, so filing the same sale twice
 * through the demo form cannot create two rows. Deterministic and independent
 * of any clock.
 */
export function demoRecordFingerprint(input: FinancialInput): string {
  const source = [
    input.kind,
    input.amountMinorUnits,
    input.currency,
    input.occurredOn,
    input.title,
    input.productId ?? "",
    input.category ?? "",
  ].join("|");

  let hash = 5381;
  for (let index = 0; index < source.length; index += 1) {
    hash = ((hash << 5) + hash + source.charCodeAt(index)) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

export function demoOverlayId(input: FinancialInput): string {
  return `demo_fin_manual_${demoRecordFingerprint(input)}`;
}

/** A record the owner added through the demo form, already labelled. */
export function demoOverlayRecord(
  businessId: string,
  input: FinancialInput,
  options: { productName?: string | null; createdAt?: string | null } = {},
): FinancialRecord {
  const id = demoOverlayId(input);
  return {
    id,
    businessId,
    kind: input.kind,
    amountMinorUnits: input.amountMinorUnits,
    currency: input.currency,
    occurredOn: input.occurredOn,
    title: input.title,
    productId: input.productId,
    productName: options.productName ?? null,
    leadId: input.leadId,
    category: input.category,
    note: input.note,
    demonstration: true,
    createdAt: options.createdAt ?? null,
  };
}

/**
 * Seed rows first, then the overlay, deduplicated by id and by fingerprint:
 * refreshing the demo re-derives the same seed rows and keeps the same overlay
 * ids, so nothing is counted twice.
 */
export function mergeDemoRecords(
  seeded: readonly FinancialRecord[],
  overlay: readonly FinancialRecord[],
): FinancialRecord[] {
  const byId = new Map<string, FinancialRecord>();
  for (const row of seeded) byId.set(row.id, row);
  for (const row of overlay) {
    if (byId.has(row.id)) continue;
    byId.set(row.id, row);
  }
  const rows = [...byId.values()];
  rows.sort((a, b) => {
    if (a.occurredOn !== b.occurredOn) return a.occurredOn < b.occurredOn ? -1 : 1;
    return a.id < b.id ? -1 : 1;
  });
  return rows;
}

/**
 * True when a row with the same content is already present. A manual demo id is
 * derived from the record's own fields, so this is also the double-click guard.
 */
export function isDuplicateDemoRecord(
  existing: readonly FinancialRecord[],
  candidate: FinancialRecord,
): boolean {
  return existing.some((row) => row.id === candidate.id);
}

/**
 * Reads an overlay out of whatever the store returned. Anything that is not a
 * fully valid demonstration row is dropped rather than repaired, so a tampered
 * or half-written payload cannot put a figure on a chart.
 */
export function parseDemoOverlay(value: unknown, businessId: string): FinancialRecord[] {
  if (!Array.isArray(value)) return [];
  const rows: FinancialRecord[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object") continue;
    const row = entry as Record<string, unknown>;
    if (typeof row.id !== "string" || !row.id.startsWith("demo_fin_manual_")) continue;
    if (row.demonstration !== true) continue;
    if (row.businessId !== businessId) continue;
    if (row.kind !== "sale" && row.kind !== "expense") continue;
    if (typeof row.amountMinorUnits !== "number" || !Number.isSafeInteger(row.amountMinorUnits)
      || row.amountMinorUnits <= 0) continue;
    if (typeof row.currency !== "string" || !/^[A-Z]{3}$/.test(row.currency)) continue;
    if (typeof row.occurredOn !== "string" || !isIsoDate(row.occurredOn)) continue;
    if (typeof row.title !== "string" || row.title.trim().length === 0) continue;
    rows.push({
      id: row.id,
      businessId,
      kind: row.kind,
      amountMinorUnits: row.amountMinorUnits,
      currency: row.currency,
      occurredOn: row.occurredOn,
      title: row.title.trim().slice(0, 120),
      productId: typeof row.productId === "string" ? row.productId : null,
      productName: typeof row.productName === "string" ? row.productName : null,
      leadId: null,
      category: typeof row.category === "string" ? (row.category as ExpenseCategory) : null,
      note: typeof row.note === "string" ? row.note : null,
      demonstration: true,
      createdAt: typeof row.createdAt === "string" ? row.createdAt : null,
    });
  }
  return rows;
}
