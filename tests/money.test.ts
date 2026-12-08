import { describe, expect, it } from "vitest";
import { analyzeTrip } from "../src/lib/analytics";
import { computeBalances, computeShares, isEligible, splitEqual, validateExpense } from "../src/lib/money";
import { settle } from "../src/lib/settle";
import type { Expense, Member } from "../src/lib/types";

const TZ = "Asia/Kolkata";
const member = (id: string, joinedAt: string, leftAt: string | null = null, role: "admin" | "member" = "member"): Member => ({
  id,
  name: id,
  role,
  color: "#000",
  upiId: null,
  joinedAt,
  leftAt,
  createdAt: joinedAt,
});
let seq = 0;
const expense = (p: Partial<Expense> & Pick<Expense, "amount" | "paidBy" | "spentOn" | "participants">): Expense => ({
  id: `e${++seq}`,
  title: "x",
  category: "food",
  splitType: "equal",
  kind: "expense",
  isPlanned: false,
  notes: "",
  createdBy: null,
  createdAt: "",
  version: 1,
  fx: null,
  ...p,
});
const ids = (...xs: string[]) => xs.map((memberId) => ({ memberId, amount: null }));
const sum = (m: Map<string, number>) => [...m.values()].reduce((a, b) => a + b, 0);

describe("splitEqual / rounding", () => {
  it("always adds up exactly to the total", () => {
    for (const total of [1, 2, 100, 1000, 9999, 100_001, 123_456_789]) {
      for (let n = 1; n <= 13; n++) {
        const s = splitEqual(
          total,
          Array.from({ length: n }, (_, i) => `m${i}`),
        );
        expect(sum(s)).toBe(total);
        const vals = [...s.values()];
        expect(Math.max(...vals) - Math.min(...vals)).toBeLessThanOrEqual(1);
      }
    }
  });
  it("splits 100.00 three ways as 33.34 / 33.33 / 33.33", () => {
    expect([...splitEqual(10000, ["a", "b", "c"]).values()]).toEqual([3334, 3333, 3333]);
  });
});

describe("late joiner / early leaver rule", () => {
  const neha = member("neha", "2026-12-04T09:30:00+05:30");
  const karan = member("karan", "2026-12-01T08:00:00+05:30", "2026-12-04T18:00:00+05:30");
  it("excludes days before joining", () => {
    expect(isEligible(neha, "2026-12-02", TZ)).toBe(false);
    expect(isEligible(neha, "2026-12-04", TZ)).toBe(true);
    expect(isEligible(neha, "2026-12-05", TZ)).toBe(true);
  });
  it("excludes days after leaving", () => {
    expect(isEligible(karan, "2026-12-04", TZ)).toBe(true);
    expect(isEligible(karan, "2026-12-05", TZ)).toBe(false);
  });
  it("uses the trip time zone, not UTC", () => {
    // 00:30 IST on Dec 4 is still Dec 3 in UTC
    const m = member("x", "2026-12-04T00:30:00+05:30");
    expect(isEligible(m, "2026-12-04", TZ)).toBe(true);
    expect(isEligible(m, "2026-12-03", TZ)).toBe(false);
  });
  it("only an admin can include someone on a day they were absent", () => {
    const aman = member("aman", "2026-12-01T08:00:00+05:30", null, "admin");
    const input = {
      title: "Dinner",
      amount: 2400_00,
      category: "food",
      spentOn: "2026-12-02",
      paidBy: "aman",
      splitType: "equal",
      participants: ids("aman", "neha"),
    };
    expect(validateExpense(input, [aman, neha], TZ, false).join()).toMatch(/neha was not on the trip/);
    expect(validateExpense(input, [aman, neha], TZ, true)).toEqual([]);
  });
});

describe("validation", () => {
  const a = member("a", "2026-01-01T00:00:00Z");
  const b = member("b", "2026-01-01T00:00:00Z");
  const base = { title: "T", amount: 1000, category: "food", spentOn: "2026-01-02", paidBy: "a", splitType: "exact" };
  it("rejects exact splits that don't add up", () => {
    const errs = validateExpense(
      {
        ...base,
        participants: [
          { memberId: "a", amount: 400 },
          { memberId: "b", amount: 500 },
        ],
      },
      [a, b],
      TZ,
      false,
    );
    expect(errs.join()).toMatch(/add up/);
  });
  it("accepts exact splits that add up", () => {
    expect(
      validateExpense(
        {
          ...base,
          participants: [
            { memberId: "a", amount: 400 },
            { memberId: "b", amount: 600 },
          ],
        },
        [a, b],
        TZ,
        false,
      ),
    ).toEqual([]);
  });
  it("rejects zero / negative / fractional amounts", () => {
    for (const amount of [0, -5, 10.5]) {
      expect(validateExpense({ ...base, amount, splitType: "equal", participants: ids("a") }, [a, b], TZ, false).length).toBeGreaterThan(0);
    }
  });
});

describe("balances", () => {
  it("payer's own share is not owed to themselves", () => {
    const a = member("a", "2026-01-01T00:00:00Z");
    const b = member("b", "2026-01-01T00:00:00Z");
    const bal = computeBalances([a, b], [expense({ amount: 1000, paidBy: "a", spentOn: "2026-01-01", participants: ids("a", "b") })]);
    expect(bal.find((x) => x.memberId === "a")!.net).toBe(500);
    expect(bal.find((x) => x.memberId === "b")!.net).toBe(-500);
  });
  it("split among only some people only affects them", () => {
    const [a, b, c] = ["a", "b", "c"].map((id) => member(id, "2026-01-01T00:00:00Z"));
    const bal = computeBalances([a, b, c], [expense({ amount: 900, paidBy: "a", spentOn: "2026-01-01", participants: ids("a", "b") })]);
    expect(bal.find((x) => x.memberId === "c")).toMatchObject({ paid: 0, consumed: 0, net: 0 });
  });
  it("balances at a point in time ignore later expenses", () => {
    const [a, b] = ["a", "b"].map((id) => member(id, "2026-01-01T00:00:00Z"));
    const es = [
      expense({ amount: 1000, paidBy: "a", spentOn: "2026-01-01", participants: ids("a", "b") }),
      expense({ amount: 3000, paidBy: "b", spentOn: "2026-01-03", participants: ids("a", "b") }),
    ];
    expect(computeBalances([a, b], es, "2026-01-02").find((x) => x.memberId === "a")!.net).toBe(500);
    expect(computeBalances([a, b], es).find((x) => x.memberId === "a")!.net).toBe(-1000);
  });
  it("shares of an uneven split are deterministic regardless of participant order", () => {
    const e1 = computeShares({ amount: 100, splitType: "equal", participants: ids("c", "b", "a") }, ["a", "b", "c"]);
    expect(e1.get("a")).toBe(34);
    expect(sum(e1)).toBe(100);
  });
});

describe("settlement", () => {
  it("cancels circular debts entirely", () => {
    expect(
      settle([
        { memberId: "a", net: 0 },
        { memberId: "b", net: 0 },
        { memberId: "c", net: 0 },
      ]),
    ).toEqual([]);
    // A owes B 100, B owes C 100, C owes A 100 -> nets are all zero
    const [a, b, c] = ["a", "b", "c"].map((id) => member(id, "2026-01-01T00:00:00Z"));
    const es = [
      expense({ amount: 100, paidBy: "b", spentOn: "2026-01-01", participants: ids("a") }),
      expense({ amount: 100, paidBy: "c", spentOn: "2026-01-01", participants: ids("b") }),
      expense({ amount: 100, paidBy: "a", spentOn: "2026-01-01", participants: ids("c") }),
    ];
    expect(settle(computeBalances([a, b, c], es))).toEqual([]);
  });
  it("finds the minimum number of transfers using zero-sum groups", () => {
    // Plain greedy needs 4 transfers here; the optimum is 3 ({b,c} and {a,d,e} settle separately).
    const nets = { a: 700, b: 600, c: -600, d: -400, e: -300 };
    const t = settle(Object.entries(nets).map(([memberId, net]) => ({ memberId, net })));
    expect(t.length).toBe(3);
    const after = { ...nets } as Record<string, number>;
    for (const x of t) {
      after[x.from] += x.amount;
      after[x.to] -= x.amount;
    }
    expect(Object.values(after).every((v) => v === 0)).toBe(true);
  });
  it("settles random groups exactly with at most n-1 transfers", () => {
    let rnd = 42;
    const rand = () => (rnd = (rnd * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
    for (let round = 0; round < 200; round++) {
      const n = 2 + Math.floor(rand() * 10);
      const nets = Array.from({ length: n }, () => Math.floor(rand() * 20000) - 10000);
      nets[n - 1] -= nets.reduce((s, v) => s + v, 0);
      const bal = nets.map((net, i) => ({ memberId: `m${i}`, net }));
      const t = settle(bal);
      const nonZero = nets.filter((v) => v !== 0).length;
      expect(t.length).toBeLessThanOrEqual(Math.max(0, nonZero - 1));
      const after = new Map(bal.map((b) => [b.memberId, b.net]));
      for (const x of t) {
        expect(x.amount).toBeGreaterThan(0);
        after.set(x.from, after.get(x.from)! + x.amount);
        after.set(x.to, after.get(x.to)! - x.amount);
      }
      expect([...after.values()].every((v) => v === 0)).toBe(true);
    }
  });
  it("repayments reduce what is owed", () => {
    const [a, b] = ["a", "b"].map((id) => member(id, "2026-01-01T00:00:00Z"));
    const es = [
      expense({ amount: 1000, paidBy: "a", spentOn: "2026-01-01", participants: ids("a", "b") }),
      expense({ amount: 500, paidBy: "b", spentOn: "2026-01-02", kind: "settlement", splitType: "exact", participants: [{ memberId: "a", amount: 500 }] }),
    ];
    expect(settle(computeBalances([a, b], es))).toEqual([]);
  });
});

describe("sample scenario: Rajasthan trip", () => {
  const aman = member("aman", "2026-12-01T08:00:00+05:30", null, "admin");
  const riya = member("riya", "2026-12-01T08:10:00+05:30");
  const karan = member("karan", "2026-12-01T08:20:00+05:30");
  const neha = member("neha", "2026-12-04T11:00:00+05:30");
  const members = [aman, riya, karan, neha];
  const es = [
    expense({
      title: "Jaipur hotel",
      amount: 9000_00,
      category: "stay",
      isPlanned: true,
      paidBy: "aman",
      spentOn: "2026-12-01",
      participants: ids("aman", "riya", "karan"),
    }),
    expense({ title: "Dinner", amount: 2400_00, paidBy: "riya", spentOn: "2026-12-02", participants: ids("aman", "riya", "karan") }),
    expense({
      title: "Scooter",
      amount: 1200_00,
      category: "transport",
      paidBy: "karan",
      spentOn: "2026-12-04",
      participants: ids("aman", "riya", "karan", "neha"),
    }),
  ];
  it("Neha is only charged for the scooter", () => {
    const a = analyzeTrip(members, es, { startDate: "2026-12-01", endDate: "2026-12-06" });
    expect(a.perPerson.find((p) => p.memberId === "neha")!.consumed).toBe(300_00);
    expect(a.total).toBe(12600_00);
    expect(a.byDay.length).toBe(6);
    expect(a.byCategory[0]).toEqual({ category: "stay", amount: 9000_00 });
  });
  it("produces a minimal, exact settlement", () => {
    const a = analyzeTrip(members, es);
    expect(a.settlement).toEqual([
      { from: "karan", to: "aman", amount: 2900_00 },
      { from: "riya", to: "aman", amount: 1700_00 },
      { from: "neha", to: "aman", amount: 300_00 },
    ]);
  });
});
