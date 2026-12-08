// Optional AI suggestions for a stop (places to visit, local food, travel time to the next stop).
// Uses Google Gemini when GEMINI_API_KEY is set. Suggestions are informational only and never
// touch money. Any failure returns a friendly message and the rest of the app is unaffected.

import { NextResponse } from "next/server";
import { readJson } from "@/server/http";

export const dynamic = "force-dynamic";

const cache = new Map<string, { at: number; data: unknown }>();
const hits = new Map<string, number[]>();

export interface Suggestion {
  summary: string;
  places: string[];
  food: string[];
  tips: string[];
  travelToNext: string | null;
}

const clean = (v: unknown, max = 80) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export async function POST(req: Request) {
  const body = await readJson(req);
  const place = clean(body.place);
  const next = clean(body.next);
  const mode = clean(body.mode, 20);
  const when = clean(body.when, 40);
  if (!place) return NextResponse.json({ error: "Which stop?" }, { status: 400 });

  const key = process.env.GEMINI_API_KEY;
  if (!key) {
    return NextResponse.json(
      { error: "AI suggestions aren't configured on this deployment (no GEMINI_API_KEY). Everything else works normally." },
      { status: 503 },
    );
  }

  // Simple per-IP rate limit: 10 requests / minute.
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
  if (recent.length >= 10) return NextResponse.json({ error: "Too many requests - try again in a minute." }, { status: 429 });
  if (hits.size > 5000) hits.clear(); // bound memory on a long-lived instance
  hits.set(ip, [...recent, now]);

  const cacheKey = [place, next, mode, when].join("|").toLowerCase();
  if (cache.size > 500) cache.clear();
  const hit = cache.get(cacheKey);
  if (hit && now - hit.at < 6 * 3600_000) return NextResponse.json(hit.data);

  const prompt = `You are a concise local travel guide. A group of friends is visiting "${place}"${when ? ` (${when})` : ""}.${
    next ? ` Afterwards they travel to "${next}"${mode ? ` by ${mode}` : ""}.` : ""
  }
Reply with JSON only, matching exactly:
{"summary": string (one sentence), "places": string[] (4 must-visit places, each "Name - why, max 12 words"), "food": string[] (3 local dishes or eateries, each max 12 words), "tips": string[] (2 practical tips, max 15 words each), "travelToNext": ${
    next ? `string (typical travel time and distance to ${next}${mode ? ` by ${mode}` : ""}, max 15 words)` : "null"
  }}`;

  try {
    // gemini-2.5-flash is retired; this is the model Google now routes it to.
    const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "application/json", temperature: 0.5, maxOutputTokens: 4096 },
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (res.status === 429) return NextResponse.json({ error: "The AI free-tier limit was reached. Try again later." }, { status: 503 });
    if (!res.ok) {
      // Log Google's reason (never the key) so a bad key or model name is easy to spot in the logs.
      const detail = await res.text().catch(() => "");
      console.error(`[suggest] Gemini ${model} returned ${res.status}: ${detail.slice(0, 300)}`);
      const keyProblem = (res.status === 400 && /API key/i.test(detail)) || res.status === 401 || res.status === 403;
      return NextResponse.json(
        { error: keyProblem ? "AI suggestions are switched off: the AI key was rejected." : "AI suggestions are unavailable right now." },
        { status: 502 },
      );
    }
    const json = await res.json();
    const text: string = json?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ?? "";
    let parsed;
    try {
      parsed = JSON.parse(text.replace(/^```(json)?|```$/g, "").trim());
    } catch {
      console.error(`[suggest] Gemini ${model} gave unreadable JSON (finish: ${json?.candidates?.[0]?.finishReason}): ${text.slice(0, 200)}`);
      throw new Error("bad json");
    }
    const list = (v: unknown, n: number) =>
      Array.isArray(v)
        ? v
            .filter((x) => typeof x === "string")
            .slice(0, n)
            .map((x) => clean(x, 140))
        : [];
    const data: Suggestion = {
      summary: clean(parsed.summary, 240),
      places: list(parsed.places, 5),
      food: list(parsed.food, 4),
      tips: list(parsed.tips, 3),
      travelToNext: next ? clean(parsed.travelToNext, 140) || null : null,
    };
    cache.set(cacheKey, { at: now, data });
    return NextResponse.json(data);
  } catch (err) {
    if ((err as Error).message !== "bad json") console.error(`[suggest] request failed: ${(err as Error).message}`);
    return NextResponse.json({ error: "AI suggestions are unavailable right now." }, { status: 502 });
  }
}
