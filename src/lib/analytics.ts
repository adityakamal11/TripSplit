// End-of-trip analysis. Pure functions over the trip state, used by the summary screen and CSV export.

import { computeBalances, computeShares, sortMembers, type Balance } from "./money";
import { settle, type Transfer } from "./settle";
import { CATEGORIES, type Category, type Expense, type Member } from "./types";

export interface PersonSummary {
  memberId: string;
  paid: number; // spending this person paid for (repayments excluded)
  consumed: number; // this person's share of trip spending
  net: number; // final balance including repayments already made
}

export interface TripAnalysis {
  total: number;
  perPerson: PersonSummary[];
  byCategory: { category: Category; amount: number }[];
  byDay: { day: string; amount: number }[];
  balances: Balance[];
  settlement: Transfer[];
  averagePerPerson: number;
  plannedTotal: number;
  biggestExpense: Expense | null;
}

/** Every calendar day from `from` to `to` inclusive (YYYY-MM-DD). */
export function daysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  const start = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) return out;
  for (let d = start; d <= end && out.length < 400; d = new Date(d.getTime() + 86_400_000)) {
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

export function analyzeTrip(
  members: Member[],
  expenses: Expense[],
  range?: { startDate: string; endDate: string },
): TripAnalysis {
  const order = sortMembers(members).map((m) => m.id);
  const spending = expenses.filter((e) => e.kind !== "settlement");

  const paid = new Map<string, number>(order.map((id) => [id, 0]));
  const consumed = new Map<string, number>(order.map((id) => [id, 0]));
  const cat = new Map<Category, number>();
  const day = new Map<string, number>();
  let total = 0;
  let plannedTotal = 0;
  let biggest: Expense | null = null;

  for (const e of spending) {
    total += e.amount;
    if (e.isPlanned) plannedTotal += e.amount;
    paid.set(e.paidBy, (paid.get(e.paidBy) ?? 0) + e.amount);
    for (const [id, share] of computeShares(e, order)) consumed.set(id, (consumed.get(id) ?? 0) + share);
    cat.set(e.category, (cat.get(e.category) ?? 0) + e.amount);
    day.set(e.spentOn, (day.get(e.spentOn) ?? 0) + e.amount);
    if (!biggest || e.amount > biggest.amount) biggest = e;
  }

  const balances = computeBalances(members, expenses);
  const netById = new Map(balances.map((b) => [b.memberId, b.net]));

  // Day-wise trend covers the whole trip (including zero days) plus any out-of-range expense days.
  const allDays = new Set<string>(day.keys());
  if (range) for (const d of daysBetween(range.startDate, range.endDate)) allDays.add(d);

  const people = members.length || 1;
  return {
    total,
    perPerson: order.map((id) => ({
      memberId: id,
      paid: paid.get(id) ?? 0,
      consumed: consumed.get(id) ?? 0,
      net: netById.get(id) ?? 0,
    })),
    byCategory: CATEGORIES.map((c) => ({ category: c, amount: cat.get(c) ?? 0 }))
      .filter((c) => c.amount > 0)
      .sort((a, b) => b.amount - a.amount),
    byDay: [...allDays].sort().map((d) => ({ day: d, amount: day.get(d) ?? 0 })),
    balances,
    settlement: settle(balances),
    averagePerPerson: Math.round(total / people),
    plannedTotal,
    biggestExpense: biggest,
  };
}
