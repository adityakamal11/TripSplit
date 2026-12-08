"use client";

import { analyzeTrip } from "./analytics";
import { computeShares, sortMembers } from "./money";
import type { TripState } from "./types";

const esc = (v: unknown) => {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const amt = (minor: number) => (minor / 100).toFixed(2);

/** Download all expenses (one column per person's share) plus the settlement plan as CSV. */
export function exportCsv(state: TripState) {
  const members = sortMembers(state.members);
  const order = members.map((m) => m.id);
  const name = (id: string) => state.members.find((m) => m.id === id)?.name ?? "?";
  const rows: unknown[][] = [
    ["Date", "Title", "Category", "Type", "Amount", "Original amount", "Exchange rate", "Paid by", "Split", ...members.map((m) => `${m.name} share`), "Notes"],
  ];
  for (const e of [...state.expenses].sort((a, b) => (a.spentOn < b.spentOn ? -1 : 1))) {
    const shares = computeShares(e, order);
    rows.push([
      e.spentOn,
      e.title,
      e.kind === "settlement" ? "repayment" : e.category,
      e.kind === "settlement" ? "repayment" : e.isPlanned ? "fixed cost" : "expense",
      amt(e.amount),
      e.fx ? `${e.fx.currency} ${amt(e.fx.amount)}` : "",
      e.fx ? `1 ${e.fx.currency} = ${e.fx.rate} ${state.trip.currency} (${e.fx.source}${e.fx.rateDate ? `, ${e.fx.rateDate}` : ""})` : "",
      name(e.paidBy),
      e.splitType,
      ...members.map((m) => (shares.has(m.id) ? amt(shares.get(m.id)!) : "")),
      e.notes,
    ]);
  }
  const a = analyzeTrip(state.members, state.expenses);
  rows.push([], ["Person", "Paid", "Consumed", "Net balance"]);
  for (const p of a.perPerson) rows.push([name(p.memberId), amt(p.paid), amt(p.consumed), amt(p.net)]);
  rows.push([], ["Settlement: from", "to", "amount"]);
  for (const t of a.settlement) rows.push([name(t.from), name(t.to), amt(t.amount)]);

  const csv = rows.map((r) => r.map(esc).join(",")).join("\n");
  const blob = new Blob([`﻿${csv}`], { type: "text/csv;charset=utf-8" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `${state.trip.name.replace(/[^\w-]+/g, "_")}_${state.trip.currency}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
