import { NextResponse } from "next/server";
import { ApiError } from "./errors";

export function tokenFrom(req: Request): string | null {
  return req.headers.get("x-member-token") || null;
}

const MAX_BODY_BYTES = 64 * 1024; // the largest real payload (an expense with many splits) is a few KB

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) throw new ApiError(413, "Request is too large.");
  try {
    const body = await req.json();
    return body && typeof body === "object" ? body : {};
  } catch {
    return {};
  }
}

export async function handle(fn: () => Promise<unknown>) {
  try {
    const data = await fn();
    return NextResponse.json(data ?? { ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    if (err instanceof ApiError) {
      return NextResponse.json({ error: err.message, details: err.details }, { status: err.status });
    }
    console.error(err);
    const msg =
      err instanceof Error && /ECONNREFUSED|ENOTFOUND|timeout|password authentication/i.test(err.message)
        ? "Can't reach the database right now. Please try again in a moment."
        : "Something went wrong on our side. Please try again.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
