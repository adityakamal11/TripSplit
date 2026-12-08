// Foreign-currency expenses. An expense can be entered in another currency; it is converted
// once, when saved, into the trip's currency at a stored rate. Balances and settlement only
// ever see the converted amount, so the money logic stays the same and fully deterministic.
//
// Rates are decimal strings with at most 8 decimal places ("83.4512"), and all conversion
// math is done on integers (BigInt), never on floating point numbers.

export const FX_CURRENCIES = [
  "INR",
  "USD",
  "EUR",
  "GBP",
  "AED",
  "SGD",
  "THB",
  "JPY",
  "AUD",
  "CAD",
  "CHF",
  "CNY",
  "HKD",
  "IDR",
  "KRW",
  "LKR",
  "MYR",
  "NPR",
  "NZD",
  "PHP",
  "QAR",
  "SAR",
  "VND",
  "ZAR",
  "BTN",
  "MVR",
  "TRY",
  "SEK",
] as const;

const DECIMALS = 8;
const SCALE = 10n ** BigInt(DECIMALS);

/**
 * Normalise a typed or fetched rate to a canonical decimal string (max 8 decimals, rounded
 * half-up, no trailing zeros). Returns null if it is not a positive number in a sane range.
 */
export function normalizeRate(input: unknown): string | null {
  let s: string;
  if (typeof input === "number") {
    if (!Number.isFinite(input) || input <= 0) return null;
    s = input.toFixed(10);
  } else if (typeof input === "string") {
    s = input.trim().replace(/,/g, "");
  } else return null;
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const [whole, frac = ""] = s.split(".");
  let scaled = BigInt(whole) * SCALE + BigInt((frac + "0".repeat(DECIMALS)).slice(0, DECIMALS) || "0");
  if (frac.length > DECIMALS && Number(frac[DECIMALS]) >= 5) scaled += 1n; // half-up
  if (scaled <= 0n || scaled > 10_000_000n * SCALE) return null;
  const w = scaled / SCALE;
  const f = (scaled % SCALE).toString().padStart(DECIMALS, "0").replace(/0+$/, "");
  return f ? `${w}.${f}` : `${w}`;
}

function scaledRate(rate: string): bigint {
  const norm = normalizeRate(rate);
  if (!norm) throw new Error(`Invalid exchange rate: ${rate}`);
  const [whole, frac = ""] = norm.split(".");
  return BigInt(whole) * SCALE + BigInt(frac.padEnd(DECIMALS, "0"));
}

/** Convert an amount in minor units at `rate` (trip currency per 1 unit), rounded half-up. */
export function convertMinor(minor: number, rate: string): number {
  const r = scaledRate(rate);
  return Number((BigInt(minor) * r + SCALE / 2n) / SCALE);
}

/**
 * Convert exact per-person amounts so that they add up EXACTLY to the converted total.
 * Everyone gets the floor of their converted share, and the few leftover minor units go
 * to the largest fractional parts (ties: earlier in the list). Same idea as splitEqual.
 */
export function convertShares<T extends { amount: number }>(items: T[], rate: string): T[] {
  const r = scaledRate(rate);
  const total = items.reduce((s, p) => s + p.amount, 0);
  const target = BigInt(convertMinor(total, rate));
  const raw = items.map((p) => BigInt(p.amount) * r);
  const floors = raw.map((x) => x / SCALE);
  let left = target - floors.reduce((s, x) => s + x, 0n);
  const order = raw.map((x, i) => ({ i, rem: x % SCALE })).sort((a, b) => (a.rem === b.rem ? a.i - b.i : a.rem > b.rem ? -1 : 1));
  for (const { i } of order) {
    if (left <= 0n) break;
    floors[i] += 1n;
    left--;
  }
  return items.map((p, i) => ({ ...p, amount: Number(floors[i]) }));
}

export function isCurrencyCode(v: unknown): v is string {
  return typeof v === "string" && /^[A-Z]{3}$/.test(v);
}
