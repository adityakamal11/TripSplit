// Formatting helpers shared by the client and the server.

export const CURRENCIES = ["INR", "USD", "EUR", "GBP", "AED", "SGD", "THB", "JPY", "AUD", "CAD"] as const;

export function formatMoney(minor: number, currency: string, opts: { compact?: boolean; sign?: boolean } = {}): string {
  const value = minor / 100;
  try {
    const s = new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", {
      style: "currency",
      currency,
      notation: opts.compact ? "compact" : "standard",
      minimumFractionDigits: opts.compact ? 0 : Number.isInteger(value) ? 0 : 2,
      maximumFractionDigits: opts.compact ? 1 : 2,
      signDisplay: opts.sign ? "exceptZero" : "auto",
    }).format(value);
    return s;
  } catch {
    return `${currency} ${value.toFixed(2)}`;
  }
}

export function currencySymbol(currency: string): string {
  try {
    return (
      new Intl.NumberFormat("en-IN", { style: "currency", currency, currencyDisplay: "narrowSymbol" })
        .formatToParts(0)
        .find((p) => p.type === "currency")?.value ?? currency
    );
  } catch {
    return currency;
  }
}

/** Parse a user-typed amount ("1,234.5") into minor units. Returns null if invalid. */
export function parseAmount(input: string): number | null {
  const cleaned = input.replace(/[,\s]/g, "");
  if (!/^\d+(\.\d{0,2})?$/.test(cleaned)) return null;
  const [whole, frac = ""] = cleaned.split(".");
  const minor = Number(whole) * 100 + Number((frac + "00").slice(0, 2));
  return Number.isSafeInteger(minor) ? minor : null;
}

export function minorToInput(minor: number): string {
  return (minor / 100).toFixed(2).replace(/\.00$/, "");
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-12-04" -> "4 Dec" */
export function formatDay(day: string, withYear = false): string {
  const [y, m, d] = day.split("-").map(Number);
  if (!y || !m || !d) return day;
  return `${d} ${MONTHS[m - 1]}${withYear ? ` ${y}` : ""}`;
}

/** "2026-12-04T14:30" -> "4 Dec, 2:30 pm" */
export function formatLocalDateTime(v: string | null): string {
  if (!v) return "";
  const [day, time] = v.split("T");
  if (!time) return formatDay(day);
  const [hh, mm] = time.split(":").map(Number);
  const h12 = hh % 12 || 12;
  return `${formatDay(day)}, ${h12}:${String(mm).padStart(2, "0")} ${hh < 12 ? "am" : "pm"}`;
}

/** Duration between two local "YYYY-MM-DDTHH:mm" values, e.g. "1d 4h". */
export function formatDuration(from: string | null, to: string | null): string | null {
  if (!from || !to) return null;
  const a = Date.parse(`${from}:00Z`);
  const b = Date.parse(`${to}:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b) || b <= a) return null;
  const mins = Math.round((b - a) / 60000);
  const d = Math.floor(mins / 1440);
  const h = Math.floor((mins % 1440) / 60);
  const m = mins % 60;
  return [d && `${d}d`, h && `${h}h`, !d && m && `${m}m`].filter(Boolean).join(" ") || "0m";
}

/** Day number within the trip (1-based). */
export function tripDayNumber(startDate: string, day: string): number {
  const a = Date.parse(`${startDate}T00:00:00Z`);
  const b = Date.parse(`${day}T00:00:00Z`);
  return Math.round((b - a) / 86_400_000) + 1;
}

export function timeAgo(iso: string): string {
  const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  if (s < 45) return "just now";
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase() || "?";
}
