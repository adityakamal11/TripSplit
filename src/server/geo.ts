// Optional geocoding of stop names via OpenStreetMap Nominatim (free, no API key).
// Used only to draw the route map. Any failure (rate limit, timeout, offline) returns null,
// and the rest of the app keeps working without coordinates.

export interface Point {
  lat: number;
  lng: number;
}

const cache = new Map<string, Point | null>();
let lastCall = 0;

export async function geocode(place: string): Promise<Point | null> {
  const key = place.trim().toLowerCase();
  if (!key || process.env.GEOCODING === "off") return null;
  if (cache.has(key)) return cache.get(key)!;
  // Nominatim's usage policy allows ~1 request/second.
  const wait = lastCall + 1100 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, Math.min(wait, 1100)));
  lastCall = Date.now();
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(place)}`;
    const res = await fetch(url, {
      headers: { "User-Agent": "TripSplit/1.0 (group trip planner)", "Accept-Language": "en" },
      signal: AbortSignal.timeout(3500),
    });
    if (!res.ok) return null; // don't cache transient failures
    const data = (await res.json()) as { lat: string; lon: string }[];
    const pt = data[0] ? { lat: Number(data[0].lat), lng: Number(data[0].lon) } : null;
    cache.set(key, pt);
    return pt;
  } catch {
    return null;
  }
}
