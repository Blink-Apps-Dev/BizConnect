/** Deterministic, locale-safe formatting helpers used across the new views. */

export function formatInr(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  return `₹${value.toLocaleString("en-IN")}`;
}

export function formatContact(value: string | null | undefined): string {
  return value && value.trim().length > 0 ? value : "Not shared";
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export function formatRelative(iso: string, nowMs: number = Date.now()): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "—";
  const diff = Math.max(0, nowMs - then);

  if (diff < MINUTE) return "just now";
  if (diff < HOUR) {
    const m = Math.floor(diff / MINUTE);
    return `${m}m ago`;
  }
  if (diff < DAY) {
    const h = Math.floor(diff / HOUR);
    return `${h}h ago`;
  }
  if (diff < 7 * DAY) {
    const d = Math.floor(diff / DAY);
    return `${d}d ago`;
  }
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
  });
}

export function formatClock(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
  });
}

function pad(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/** Local calendar day key — deliberately local, not UTC. */
export function dayKeyOf(ms: number = Date.now()): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function dayKeyFromIso(iso: string): string {
  const ms = new Date(iso).getTime();
  return Number.isNaN(ms) ? "" : dayKeyOf(ms);
}

export function formatDayLabel(iso: string, nowMs: number = Date.now()): string {
  const key = dayKeyFromIso(iso);
  if (!key) return "Unknown date";

  const today = dayKeyOf(nowMs);
  const yesterday = dayKeyOf(nowMs - DAY);
  if (key === today) return "Today";
  if (key === yesterday) return "Yesterday";

  return new Date(iso).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export function formatTimeRange(open: string, close: string): string {
  const fmt = (t: string) => {
    if (!t) return "—";
    if (t === "flexible") return "Flexible";
    const [h, m] = t.split(":");
    const hour = Number(h);
    if (Number.isNaN(hour)) return t;
    const suffix = hour >= 12 ? "PM" : "AM";
    const display = hour % 12 === 0 ? 12 : hour % 12;
    return `${display}:${m ?? "00"} ${suffix}`;
  };
  return `${fmt(open)} – ${fmt(close)}`;
}

export function stockLabel(stock: string): string {
  if (stock === "in_stock") return "In stock";
  if (stock === "low_stock") return "Low stock";
  return "Out of stock";
}

export function truncate(value: string, max = 120): string {
  if (value.length <= max) return value;
  return `${value.slice(0, max - 1).trimEnd()}…`;
}

export function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}
