// Exchange rate lookup for foreign-currency expenses:
//   GET /api/fx?from=USD&to=INR&date=2026-12-04  ->  { rate, rateDate, source }
// Uses free, key-less APIs and tries the next one if a source is down or slow:
//   1. Frankfurter (European Central Bank reference rates, has history)
//   2. fawazahmed0/currency-api on jsDelivr (many more currencies, has history)
//   3. open.er-api.com (latest rates only)
// If every source fails the app still works: the expense form asks for the rate by hand.
// The rate is only a suggestion for the form; the server stores whatever rate the expense is saved with.

import { NextResponse } from "next/server";
import { isCurrencyCode, normalizeRate } from "@/lib/fx";

export const dynamic = "force-dynamic";

type Found = { rate: string; rateDate: string | null; source: string };
const cache = new Map<string, { at: number; data: Found }>();
const TTL = 6 * 60 * 60 * 1000;

async function getJson(url: string): Promise<Record<string, unknown> | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(3500), cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return null;
  }
}

async function frankfurter(from: string, to: string, day: string | null): Promise<Found | null> {
  const j = await getJson(`https://api.frankfurter.dev/v1/${day ?? "latest"}?base=${from}&symbols=${to}`);
  const rate = normalizeRate((j?.rates as Record<string, number> | undefined)?.[to]);
  return rate ? { rate, rateDate: typeof j?.date === "string" ? j.date : day, source: "ECB via Frankfurter" } : null;
}

async function currencyApi(from: string, to: string, day: string | null): Promise<Found | null> {
  const f = from.toLowerCase();
  const j = await getJson(`https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@${day ?? "latest"}/v1/currencies/${f}.json`);
  const rate = normalizeRate((j?.[f] as Record<string, number> | undefined)?.[to.toLowerCase()]);
  return rate ? { rate, rateDate: typeof j?.date === "string" ? j.date : day, source: "currency-api" } : null;
}

async function erApi(from: string, to: string): Promise<Found | null> {
  const j = await getJson(`https://open.er-api.com/v6/latest/${from}`);
  if (j?.result !== "success") return null;
  const rate = normalizeRate((j.rates as Record<string, number> | undefined)?.[to]);
  const at = typeof j.time_last_update_unix === "number" ? new Date(j.time_last_update_unix * 1000).toISOString().slice(0, 10) : null;
  return rate ? { rate, rateDate: at, source: "open.er-api.com" } : null;
}

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const from = (q.get("from") ?? "").toUpperCase();
  const to = (q.get("to") ?? "").toUpperCase();
  const date = q.get("date") ?? "";
  if (!isCurrencyCode(from) || !isCurrencyCode(to)) return NextResponse.json({ error: "Unknown currency." }, { status: 400 });
  if (from === to) return NextResponse.json({ rate: "1", rateDate: null, source: "same currency" });
  const today = new Date().toISOString().slice(0, 10);
  // Past days use that day's rate; today and future (planned) expenses use the latest rate.
  const day = /^\d{4}-\d{2}-\d{2}$/.test(date) && date < today && date >= "2000-01-01" ? date : null;

  const key = `${from}-${to}-${day ?? "latest"}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return NextResponse.json(hit.data);

  const found = (await frankfurter(from, to, day)) ?? (await currencyApi(from, to, day)) ?? (await erApi(from, to));
  if (!found) {
    return NextResponse.json({ error: "Couldn't fetch an exchange rate right now. Enter the rate by hand." }, { status: 503 });
  }
  cache.set(key, { at: Date.now(), data: found });
  if (cache.size > 500) cache.delete(cache.keys().next().value!);
  return NextResponse.json(found, { headers: { "Cache-Control": "public, max-age=3600" } });
}
