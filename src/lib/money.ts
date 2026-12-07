// Deterministic expense-splitting logic. No floating point is used for money:
// every amount is an integer number of minor units (paise, cents, ...).

import type { Expense, Member, Participant } from "./types";

/** Trip-local calendar day (YYYY-MM-DD) of an ISO timestamp. */
export function dayOf(iso: string, timeZone: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  try {
    // en-CA formats as YYYY-MM-DD
    return new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(d);
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

/**
 * Late-joiner / early-leaver rule.
 * A member is included by default in an expense if it is dated on or after the day they
 * joined, and on or before the day they left (if they left).
 */
export function isEligible(member: Pick<Member, "joinedAt" | "leftAt">, spentOn: string, timeZone: string): boolean {
  const joinDay = dayOf(member.joinedAt, timeZone);
  if (spentOn < joinDay) return false;
  if (member.leftAt) {
    const leftDay = dayOf(member.leftAt, timeZone);
    if (spentOn > leftDay) return false;
  }
  return true;
}

/** Stable member ordering used everywhere a tie must be broken (join time, then id). */
export function sortMembers<T extends Pick<Member, "id" | "joinedAt">>(members: T[]): T[] {
  return [...members].sort((a, b) =>
    a.joinedAt === b.joinedAt ? (a.id < b.id ? -1 : a.id > b.id ? 1 : 0) : a.joinedAt < b.joinedAt ? -1 : 1,
  );
}

/** Members who are charged by default for an expense on the given day. */
export function defaultParticipantIds(members: Member[], spentOn: string, timeZone: string): string[] {
  return sortMembers(members)
    .filter((m) => isEligible(m, spentOn, timeZone))
    .map((m) => m.id);
}

/**
 * Split `total` equally among `ids` (in the given order).
 * Uses the largest-remainder method: everyone gets floor(total / n), and the leftover
 * minor units (always < n) go one each to the first people in the list.
 * The result always sums exactly to `total`.
 */
export function splitEqual(total: number, ids: string[]): Map<string, number> {
  const out = new Map<string, number>();
  const n = ids.length;
  if (n === 0) return out;
  const base = Math.floor(total / n);
  let remainder = total - base * n;
  for (const id of ids) {
    out.set(id, base + (remainder > 0 ? 1 : 0));
    if (remainder > 0) remainder--;
  }
  return out;
}

/** Per-member share of one expense, in minor units. Sums exactly to `expense.amount`. */
export function computeShares(
  expense: Pick<Expense, "amount" | "splitType" | "participants">,
  memberOrder?: string[],
): Map<string, number> {
  if (expense.splitType === "exact") {
    const out = new Map<string, number>();
    for (const p of expense.participants) out.set(p.memberId, (out.get(p.memberId) ?? 0) + (p.amount ?? 0));
    return out;
  }
  let ids = [...new Set(expense.participants.map((p) => p.memberId))];
  if (memberOrder) {
    const rank = new Map(memberOrder.map((id, i) => [id, i]));
    ids = ids.sort((a, b) => (rank.get(a) ?? 1e9) - (rank.get(b) ?? 1e9) || (a < b ? -1 : 1));
  }
  return splitEqual(expense.amount, ids);
}

export interface ExpenseInput {
  title: string;
  amount: number;
  category: string;
  spentOn: string;
  paidBy: string;
  splitType: string;
  participants: Participant[];
  kind?: string;
}

/**
 * Validates an expense. `isAdmin` controls whether the late-joiner rule may be overridden:
 * only the trip admin may explicitly include someone on a day they were not on the trip.
 */
export function validateExpense(
  input: ExpenseInput,
  members: Member[],
  timeZone: string,
  isAdmin: boolean,
): string[] {
  const errors: string[] = [];
  const byId = new Map(members.map((m) => [m.id, m]));
  if (!input.title?.trim()) errors.push("Title is required.");
  if (!Number.isInteger(input.amount) || input.amount <= 0) errors.push("Amount must be greater than zero.");
  if (input.amount > 1_000_000_000_00) errors.push("Amount is too large.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.spentOn ?? "")) errors.push("Date is invalid.");
  if (!byId.has(input.paidBy)) errors.push("Choose who paid.");
  if (!input.participants?.length) errors.push("Select at least one person to split with.");
  const seen = new Set<string>();
  for (const p of input.participants ?? []) {
    if (seen.has(p.memberId)) errors.push("A person appears twice in the split.");
    seen.add(p.memberId);
    const m = byId.get(p.memberId);
    if (!m) {
      errors.push("Split includes an unknown person.");
      continue;
    }
    if (input.kind !== "settlement" && !isAdmin && !isEligible(m, input.spentOn, timeZone)) {
      errors.push(
        `${m.name} was not on the trip on ${input.spentOn}. Only the trip admin can include them in this expense.`,
      );
    }
  }
  if (input.splitType === "exact") {
    let sum = 0;
    for (const p of input.participants ?? []) {
      if (!Number.isInteger(p.amount) || (p.amount as number) < 0) {
        errors.push("Each exact amount must be zero or more.");
        break;
      }
      sum += p.amount as number;
    }
    if (errors.length === 0 && sum !== input.amount) {
      errors.push(`Exact amounts add up to ${(sum / 100).toFixed(2)}, but the total is ${(input.amount / 100).toFixed(2)}.`);
    }
  } else if (input.splitType !== "equal") {
    errors.push("Unknown split type.");
  }
  if (input.kind === "settlement") {
    if (input.participants?.length !== 1) errors.push("A repayment goes to exactly one person.");
    else if (input.participants[0].memberId === input.paidBy) errors.push("Someone can't repay themselves.");
  }
  return errors;
}

export interface Balance {
  memberId: string;
  paid: number; // total this person paid (expenses + repayments made)
  consumed: number; // total share this person consumed (incl. repayments received)
  net: number; // paid - consumed. > 0: is owed money. < 0: owes money.
}

/**
 * Running balances. If `upToDay` is given, only expenses dated on or before it are counted,
 * which gives "balance at any point in the trip".
 *
 * Note: if the payer is part of the split, their own share is both "paid" and "consumed",
 * so it cancels out and is never counted as owed to themselves.
 */
export function computeBalances(members: Member[], expenses: Expense[], upToDay?: string): Balance[] {
  const order = sortMembers(members).map((m) => m.id);
  const map = new Map<string, Balance>(order.map((id) => [id, { memberId: id, paid: 0, consumed: 0, net: 0 }]));
  const get = (id: string) => {
    let b = map.get(id);
    if (!b) {
      b = { memberId: id, paid: 0, consumed: 0, net: 0 };
      map.set(id, b);
    }
    return b;
  };
  for (const e of expenses) {
    if (upToDay && e.spentOn > upToDay) continue;
    get(e.paidBy).paid += e.amount;
    for (const [id, share] of computeShares(e, order)) get(id).consumed += share;
  }
  for (const b of map.values()) b.net = b.paid - b.consumed;
  return [...map.values()];
}
