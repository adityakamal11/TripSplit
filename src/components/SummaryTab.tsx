"use client";

import { ArrowRight, Check, CheckCircle2, Copy, Download, IndianRupee, Lock, PartyPopper, Printer, Receipt, Unlock } from "lucide-react";
import { useMemo, useState } from "react";
import { analyzeTrip } from "@/lib/analytics";
import { exportCsv } from "@/lib/csv";
import { formatDay, formatMoney } from "@/lib/format";
import type { Member } from "@/lib/types";
import { upiSupported } from "@/lib/upi";
import { useTrip } from "./TripApp";
import { DayBars, Donut, PaidVsConsumed } from "./Charts";
import { UpiPaySheet } from "./UpiPay";
import { Avatar, CATEGORY_META, cx, EmptyState, Spinner, useToast } from "./ui";

export function SummaryTab() {
  const { state, me, members, isAdmin, closed, act, openExpense, today, setTab } = useTrip();
  const { trip } = state;
  const toast = useToast();
  const cur = trip.currency;
  const a = useMemo(() => analyzeTrip(state.members, state.expenses, trip), [state.members, state.expenses, trip]);
  const [busy, setBusy] = useState(false);
  const name = (id: string) => members.get(id)?.name ?? "?";
  const upi = upiSupported(cur);
  const [paying, setPaying] = useState<{ from: Member; to: Member & { upiId: string }; amount: number } | null>(null);
  const markPaid = (t: { from: string; to: string; amount: number }) =>
    openExpense(null, {
      kind: "settlement",
      paidBy: t.from,
      amount: t.amount,
      participants: [{ memberId: t.to, amount: t.amount }],
      spentOn: today,
    });

  const toggleClosed = async () => {
    if (
      !closed &&
      !confirm("Close the trip? Expenses and the route will be locked, and the final settlement will be shown to everyone. You can reopen it later.")
    )
      return;
    setBusy(true);
    await act("", "PATCH", { action: closed ? "reopen" : "close" }, closed ? "Trip reopened" : "Trip closed - final report ready");
    setBusy(false);
  };
  const settlementText = () =>
    `${trip.name} - settle up\n` +
    a.settlement
      .map((t) => {
        const upiId = upi ? members.get(t.to)?.upiId : null;
        return `• ${name(t.from)} pays ${name(t.to)} ${formatMoney(t.amount, cur)}${upiId ? ` (UPI: ${upiId})` : ""}`;
      })
      .join("\n") +
    `\nTotal trip cost: ${formatMoney(a.total, cur)}`;

  if (!state.expenses.length) {
    return (
      <div className="card">
        <EmptyState icon={Receipt} title="Nothing to analyse yet" text="Once expenses are added you'll see totals, charts and who owes whom here." />
      </div>
    );
  }

  const people = a.perPerson.map((p) => ({ ...p, m: members.get(p.memberId)! }));

  return (
    <div className="grid min-w-0 grid-cols-1 gap-4 print:block">
      <div className={cx("card flex flex-wrap items-center gap-3 p-4", closed ? "border-emerald-200 bg-emerald-50" : "")}>
        {closed ? <PartyPopper className="h-6 w-6 text-emerald-600" /> : <Lock className="h-5 w-5 text-slate-400" />}
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{closed ? "Final trip report" : "Live analysis"}</p>
          <p className="text-sm text-slate-600">
            {closed
              ? `Trip closed${trip.closedAt ? ` on ${formatDay(trip.closedAt.slice(0, 10), true)}` : ""}. These numbers are final.`
              : isAdmin
                ? "When the trip is over, close it to lock expenses and share the final settlement."
                : "This updates as expenses are added. The admin closes the trip at the end."}
          </p>
        </div>
        <div className="no-print flex w-full flex-wrap gap-2 sm:w-auto">
          <button className="btn-outline h-9 px-3" onClick={() => exportCsv(state)}>
            <Download className="h-4 w-4" /> CSV
          </button>
          <button className="btn-outline h-9 px-3" onClick={() => window.print()}>
            <Printer className="h-4 w-4" /> PDF
          </button>
          {isAdmin && (
            <button className={cx("h-9 px-3", closed ? "btn-outline" : "btn-primary")} onClick={toggleClosed} disabled={busy}>
              {busy ? <Spinner /> : closed ? <Unlock className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
              {closed ? "Reopen trip" : "Close trip"}
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Big label="Total trip cost" value={formatMoney(a.total, cur)} />
        <Big label="Average per person" value={formatMoney(a.averagePerPerson, cur)} />
        <Big label="Fixed / pre-booked" value={formatMoney(a.plannedTotal, cur)} />
        <Big label="Biggest expense" value={a.biggestExpense ? formatMoney(a.biggestExpense.amount, cur) : "-"} sub={a.biggestExpense?.title} />
      </div>

      <section className="card p-5">
        <h2 className="font-semibold">Settlement plan</h2>
        <p className="text-sm text-slate-500">
          The fewest payments that settle everything ({a.settlement.length} {a.settlement.length === 1 ? "payment" : "payments"}). Circular debts are cancelled
          out.
        </p>
        {a.settlement.length === 0 ? (
          <p className="mt-4 flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-sm font-medium text-emerald-700">
            <CheckCircle2 className="h-5 w-5" /> Everyone is settled up. Nobody owes anything.
          </p>
        ) : (
          <ul className="mt-4 space-y-2">
            {a.settlement.map((t, i) => {
              const from = members.get(t.from)!;
              const to = members.get(t.to)!;
              const involved = t.from === me.id || t.to === me.id;
              return (
                <li
                  key={i}
                  className={cx("flex flex-wrap items-center gap-3 rounded-2xl border p-3", involved ? "border-brand-200 bg-brand-50/60" : "border-slate-200")}
                >
                  <span className="flex items-center gap-2">
                    <Avatar name={from.name} color={from.color} size={30} />
                    <b className="text-sm">{from.id === me.id ? "You" : from.name}</b>
                  </span>
                  <span className="flex items-center gap-1 text-xs text-slate-500">
                    pay{from.id === me.id ? "" : "s"} <ArrowRight className="h-3.5 w-3.5" />
                  </span>
                  <span className="flex items-center gap-2">
                    <Avatar name={to.name} color={to.color} size={30} />
                    <b className="text-sm">{to.id === me.id ? "you" : to.name}</b>
                  </span>
                  <span className="ml-auto text-lg font-bold tabular-nums">{formatMoney(t.amount, cur)}</span>
                  <span className="no-print flex w-full flex-wrap justify-end gap-2 sm:w-auto">
                    {upi && to.upiId ? (
                      <button
                        className={cx("h-8 px-3 text-xs", from.id === me.id ? "btn-primary" : "btn-outline")}
                        onClick={() => setPaying({ from, to: { ...to, upiId: to.upiId! }, amount: t.amount })}
                      >
                        <IndianRupee className="h-3.5 w-3.5" /> Pay via UPI
                      </button>
                    ) : upi && to.id === me.id ? (
                      <button className="btn-ghost h-8 px-2 text-xs text-brand-700" onClick={() => setTab("people")}>
                        Add your UPI ID to get paid
                      </button>
                    ) : null}
                    <button className="btn-outline h-8 px-3 text-xs" onClick={() => markPaid(t)}>
                      <Check className="h-3.5 w-3.5" /> Mark paid
                    </button>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        {a.settlement.length > 0 && (
          <div className="no-print mt-3 flex flex-wrap gap-2">
            <button
              className="btn-ghost h-9 text-sm"
              onClick={async () => {
                await navigator.clipboard?.writeText(settlementText()).catch(() => {});
                toast("Settlement copied");
              }}
            >
              <Copy className="h-4 w-4" /> Copy
            </button>
            <a className="btn-ghost h-9 text-sm" target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(settlementText())}`}>
              Share on WhatsApp
            </a>
          </div>
        )}
      </section>

      {paying && (
        <UpiPaySheet
          {...paying}
          tripName={trip.name}
          isDemo={trip.isDemo}
          meId={me.id}
          onMarkPaid={() => markPaid({ from: paying.from.id, to: paying.to.id, amount: paying.amount })}
          onClose={() => setPaying(null)}
        />
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card p-5">
          <h2 className="mb-4 font-semibold">Spending by category</h2>
          <Donut
            currency={cur}
            center={formatMoney(a.total, cur, { compact: true })}
            data={a.byCategory.map((c) => ({ label: CATEGORY_META[c.category].label, value: c.amount, color: CATEGORY_META[c.category].color }))}
          />
        </section>
        <section className="card p-5">
          <h2 className="mb-6 font-semibold">Day-wise spending</h2>
          <DayBars data={a.byDay} currency={cur} startDate={trip.startDate} />
        </section>
      </div>

      <section className="card p-5">
        <h2 className="font-semibold">Paid vs. consumed</h2>
        <p className="mb-4 text-sm text-slate-500">How much each person paid, compared with their actual share of what was spent.</p>
        <PaidVsConsumed currency={cur} rows={people.map((p) => ({ name: p.m.name, color: p.m.color, paid: p.paid, consumed: p.consumed }))} />
        <div className="mt-5 overflow-x-auto">
          <table className="w-full min-w-[28rem] text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs text-slate-500 uppercase">
                <th className="py-2 font-semibold">Person</th>
                <th className="py-2 text-right font-semibold">Paid</th>
                <th className="py-2 text-right font-semibold">Consumed</th>
                <th className="py-2 text-right font-semibold">Balance</th>
              </tr>
            </thead>
            <tbody>
              {people.map((p) => (
                <tr key={p.memberId} className="border-b border-slate-100 last:border-0">
                  <td className="py-2.5">
                    <span className="flex items-center gap-2">
                      <Avatar name={p.m.name} color={p.m.color} size={24} /> {p.m.name}
                      {p.m.leftAt && <span className="badge bg-slate-100 text-slate-500">left</span>}
                    </span>
                  </td>
                  <td className="py-2.5 text-right tabular-nums">{formatMoney(p.paid, cur)}</td>
                  <td className="py-2.5 text-right tabular-nums">{formatMoney(p.consumed, cur)}</td>
                  <td className={cx("py-2.5 text-right font-semibold tabular-nums", p.net > 0 ? "text-pos" : p.net < 0 ? "text-neg" : "text-slate-400")}>
                    {p.net === 0 ? "settled" : p.net > 0 ? `gets ${formatMoney(p.net, cur)}` : `owes ${formatMoney(-p.net, cur)}`}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-slate-200 font-semibold">
                <td className="py-2.5">Total</td>
                <td className="py-2.5 text-right tabular-nums">{formatMoney(a.total, cur)}</td>
                <td className="py-2.5 text-right tabular-nums">
                  {formatMoney(
                    people.reduce((s, p) => s + p.consumed, 0),
                    cur,
                  )}
                </td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
        <p className="mt-3 text-xs text-slate-500">
          Balance = paid − consumed, after any repayments already recorded. Shares are computed in whole paise/cents and always add up exactly to each expense.
        </p>
      </section>
    </div>
  );
}

function Big({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="card p-4">
      <p className="text-xs font-semibold text-slate-500">{label}</p>
      <p className="mt-1 truncate text-xl font-bold tabular-nums sm:text-2xl">{value}</p>
      {sub && <p className="truncate text-xs text-slate-500">{sub}</p>}
    </div>
  );
}
