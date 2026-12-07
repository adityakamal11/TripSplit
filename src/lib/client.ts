"use client";
// Browser-side helpers: API calls and the per-trip member token kept in localStorage.

export class ClientError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

const tokenKey = (code: string) => `tripsplit:token:${code.toUpperCase()}`;

export function getToken(code: string): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(tokenKey(code));
}
export function setToken(code: string, token: string) {
  localStorage.setItem(tokenKey(code), token);
}
export function clearToken(code: string) {
  localStorage.removeItem(tokenKey(code));
}

export interface RecentTrip {
  code: string;
  name: string;
  at: number;
}
export function getRecentTrips(): RecentTrip[] {
  try {
    return JSON.parse(localStorage.getItem("tripsplit:recent") ?? "[]");
  } catch {
    return [];
  }
}
export function rememberTrip(code: string, name: string) {
  const list = getRecentTrips().filter((t) => t.code !== code);
  list.unshift({ code, name, at: Date.now() });
  localStorage.setItem("tripsplit:recent", JSON.stringify(list.slice(0, 8)));
}
export function forgetTrip(code: string) {
  localStorage.setItem("tripsplit:recent", JSON.stringify(getRecentTrips().filter((t) => t.code !== code)));
  clearToken(code);
}

export async function api<T = unknown>(path: string, opts: { method?: string; body?: unknown; code?: string } = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  const token = opts.code ? getToken(opts.code) : null;
  if (token) headers["x-member-token"] = token;
  let res: Response;
  try {
    res = await fetch(path, {
      method: opts.method ?? "GET",
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      cache: "no-store",
    });
  } catch {
    throw new ClientError(0, "You seem to be offline. Check your connection and try again.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ClientError(res.status, (data as { error?: string }).error ?? `Request failed (${res.status}).`);
  return data as T;
}
