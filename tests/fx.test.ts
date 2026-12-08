import { describe, expect, it } from "vitest";
import { convertMinor, convertShares, normalizeRate } from "../src/lib/fx";

describe("exchange rates", () => {
  it("normalises rates to at most 8 decimals, half-up, and rejects bad input", () => {
    expect(normalizeRate("83.45")).toBe("83.45");
    expect(normalizeRate("83.450000")).toBe("83.45");
    expect(normalizeRate("1,234.5")).toBe("1234.5");
    expect(normalizeRate("0.000061234567")).toBe("0.00006123");
    expect(normalizeRate("0.123456785")).toBe("0.12345679");
    expect(normalizeRate(0.1 + 0.2)).toBe("0.3");
    expect(normalizeRate(83.123456)).toBe("83.123456");
    for (const bad of ["", "0", "0.000000001", "-1", "abc", "1e3", "1.2.3", null, undefined, NaN, Infinity, -5, 0]) {
      expect(normalizeRate(bad)).toBeNull();
    }
  });

  it("converts minor units with integer math, rounding half-up", () => {
    expect(convertMinor(40_00, "83.45")).toBe(3338_00);
    expect(convertMinor(1, "0.5")).toBe(1); // 0.5 paise rounds up
    expect(convertMinor(1, "0.49999999")).toBe(0);
    expect(convertMinor(999_99, "83.12345678")).toBe(8312263); // 8312262.55 -> 8312263
  });

  it("converts exact shares so they add up exactly to the converted total", () => {
    const rates = ["83.45", "0.0112", "1.33333333", "3.14159265", "0.5", "12.3456789"];
    for (const rate of rates) {
      for (const amounts of [
        [1, 1, 1],
        [100, 33, 67, 1],
        [3333, 3333, 3334],
        [1, 2, 3, 4, 5, 6, 7, 8, 9],
      ]) {
        const items = amounts.map((amount, i) => ({ memberId: `m${i}`, amount }));
        const out = convertShares(items, rate);
        const total = convertMinor(
          amounts.reduce((a, b) => a + b, 0),
          rate,
        );
        expect(out.reduce((s, p) => s + p.amount, 0)).toBe(total);
        // each share is within one minor unit of its exact converted value
        out.forEach((p, i) => expect(Math.abs(p.amount - amounts[i] * Number(rate))).toBeLessThan(1));
      }
    }
  });

  it("is deterministic: leftover units go to the largest remainders, ties to the earlier person", () => {
    const out = convertShares(
      [
        { memberId: "a", amount: 1 },
        { memberId: "b", amount: 1 },
        { memberId: "c", amount: 1 },
      ],
      "0.5",
    );
    // total 3 * 0.5 = 1.5 -> 2; floors are 0,0,0; all remainders equal -> first two get 1
    expect(out.map((p) => p.amount)).toEqual([1, 1, 0]);
  });
});
