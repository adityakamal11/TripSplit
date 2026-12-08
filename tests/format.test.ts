import { describe, expect, it } from "vitest";
import { daysBetween } from "../src/lib/analytics";
import {
  formatDay,
  formatDuration,
  formatLocalDateTime,
  formatMoney,
  initials,
  minorToInput,
  parseAmount,
  tripDayNumber,
} from "../src/lib/format";

describe("parseAmount (user input -> minor units)", () => {
  it("accepts plain, comma-grouped and decimal amounts", () => {
    expect(parseAmount("1234")).toBe(123400);
    expect(parseAmount("1,234.5")).toBe(123450);
    expect(parseAmount(" 0.05 ")).toBe(5);
  });
  it("rejects anything that is not a non-negative amount with at most 2 decimals", () => {
    for (const bad of ["", "abc", "-5", "1.234", "1e5", "12..3", "₹100"]) expect(parseAmount(bad), bad).toBeNull();
  });
  it("rejects amounts too large to store exactly", () => {
    expect(parseAmount("9".repeat(20))).toBeNull();
  });
  it("round-trips through minorToInput", () => {
    for (const v of [0, 5, 100, 123450, 99999]) expect(parseAmount(minorToInput(v))).toBe(v);
  });
});

describe("formatMoney", () => {
  it("uses Indian grouping for INR and drops .00", () => {
    expect(formatMoney(12345600, "INR")).toBe("₹1,23,456");
    expect(formatMoney(5050, "INR")).toBe("₹50.50");
  });
  it("shows a sign only when asked", () => {
    expect(formatMoney(1000, "USD", { sign: true })).toBe("+$10");
    expect(formatMoney(-1000, "USD", { sign: true })).toBe("-$10");
    expect(formatMoney(0, "USD", { sign: true })).toBe("$0");
  });
  it("falls back gracefully for an unknown currency code", () => {
    expect(formatMoney(100, "NOT_A_CODE")).toBe("NOT_A_CODE 1.00");
  });
});

describe("dates and times", () => {
  it("formats days and local date-times", () => {
    expect(formatDay("2026-12-04")).toBe("4 Dec");
    expect(formatDay("2026-12-04", true)).toBe("4 Dec 2026");
    expect(formatLocalDateTime("2026-12-04T14:30")).toBe("4 Dec, 2:30 pm");
    expect(formatLocalDateTime("2026-12-04T00:05")).toBe("4 Dec, 12:05 am");
    expect(formatLocalDateTime(null)).toBe("");
  });
  it("formats durations and ignores invalid ranges", () => {
    expect(formatDuration("2026-12-04T10:00", "2026-12-05T14:00")).toBe("1d 4h");
    expect(formatDuration("2026-12-04T10:00", "2026-12-04T10:45")).toBe("45m");
    expect(formatDuration("2026-12-04T10:00", "2026-12-04T09:00")).toBeNull();
    expect(formatDuration(null, "2026-12-04T09:00")).toBeNull();
  });
  it("numbers trip days from 1, across month boundaries", () => {
    expect(tripDayNumber("2026-11-30", "2026-11-30")).toBe(1);
    expect(tripDayNumber("2026-11-30", "2026-12-02")).toBe(3);
  });
  it("lists every day in a range, inclusive, and nothing for a reversed or invalid range", () => {
    expect(daysBetween("2026-12-30", "2027-01-02")).toEqual(["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
    expect(daysBetween("2026-12-05", "2026-12-04")).toEqual([]);
    expect(daysBetween("nope", "2026-12-04")).toEqual([]);
  });
});

describe("initials", () => {
  it("uses first and last name, and never returns an empty avatar", () => {
    expect(initials("riya sharma")).toBe("RS");
    expect(initials("  Neha  ")).toBe("N");
    expect(initials("Arjun Kumar Singh")).toBe("AS");
    expect(initials("   ")).toBe("?");
  });
});
