// Request-body validators. Each throws an ApiError(400) with a readable message on bad input.

import { TRAVEL_MODES } from "@/lib/types";
import { ApiError } from "./errors";

/** Trimmed string with a required check and a length cap. */
export const str = (v: unknown, field: string, max = 120, required = true): string => {
  const s = typeof v === "string" ? v.trim() : "";
  if (required && !s) throw new ApiError(400, `${field} is required.`);
  if (s.length > max) throw new ApiError(400, `${field} is too long (max ${max} characters).`);
  return s;
};
/** A calendar date in YYYY-MM-DD form. */
export const dateStr = (v: unknown, field: string): string => {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) {
    throw new ApiError(400, `${field} must be a valid date.`);
  }
  return v;
};
/** A local date-time (YYYY-MM-DDTHH:mm), or null when empty. */
export const localDateTime = (v: unknown, field: string): string | null => {
  if (v == null || v === "") return null;
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) throw new ApiError(400, `${field} must be a date and time.`);
  return v;
};
/** Any parseable date/time, returned as an ISO string. */
export const timestamp = (v: unknown, field: string): string => {
  if (typeof v !== "string" || Number.isNaN(Date.parse(v))) throw new ApiError(400, `${field} must be a valid date/time.`);
  return new Date(v).toISOString();
};
/** One of TRAVEL_MODES, or null when empty. */
export const mode = (v: unknown) => {
  if (v == null || v === "") return null;
  if (!TRAVEL_MODES.includes(v as never)) throw new ApiError(400, "Unknown travel mode.");
  return v as string;
};
/** An IANA time zone the runtime knows, falling back to Asia/Kolkata. */
export function validTimezone(tz: unknown): string {
  if (typeof tz === "string") {
    try {
      new Intl.DateTimeFormat("en", { timeZone: tz });
      return tz;
    } catch {}
  }
  return "Asia/Kolkata";
}
