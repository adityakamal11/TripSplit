"use client";

import { ArrowRight, History, MapPin, Receipt, Target, TrendingDown, TrendingUp, Wallet } from "lucide-react";
import { useMemo, useState } from "react";
import { daysBetween } from "@/lib/analytics";
import { formatDay, formatLocalDateTime, formatMoney, timeAgo, tripDayNumber } from "@/lib/format";
import { computeBalances, computeShares, sortMembers } from "@/lib/money";
import { settle } from "@/lib/settle";
import { useTrip } from "./TripApp";
import { MODE_META, Avatar, cx, EmptyState } from "./ui";

export function OverviewTab() {
  const { state, me, members, today, setTab } = useTrip();
  const { trip, expenses, stops, activity } = state;
  const cur = trip.currency;
  const days = useMemo(() => daysBetween(trip.startDate, trip.endDate), [trip.startDate, trip.endDate]);
  const [asOf, setAsOf] = useState<string>("now");

  const balances = useMemo(() => computeBalances(state.members, expenses, asOf === "now" ? undefined : asOf), [state.members, expenses, asOf]);
  const transfers = useMemo(() => settle(balances), [balances]);
  const spending = expenses.filter((e) => e.kind !== "settlement");
  const total = spending.reduce((s, e) => s + e.amount, 0);
  const order = sortMembers(state.members).map((m) => m.id);
  const myShare = spending.reduce((s, e) => s + (computeShares(e, order).get(me.id) ?? 0), 0);
  const myNet = computeBalances(state.members, expenses).find((b) => b.memberId === me.id)?.net ?? 0;
  const maxAbs = Math.max(1, ...balances.map((b) => Math.abs(b.net)));
  const todayTotal = spending.filter((e) => e.spentOn === today).reduce((s, e) => s + e.amount, 0);

  // Where is the group now? First stop whose departure is in the future.
  const nowLocal = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const nextIdx = stops.findIndex((s) => (s.departAt ?? s.arriveAt ?? "9999") > nowLocal);
  const dayNo = tripDayNumber(trip.startDate, today);
  const tripDays = days.length;

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <div className="grid grid-cols-2 gap-3 lg:col-span-3 lg:grid-cols-4">
        <Stat
          icon={Wallet}
          label="Group spend"
          value={formatMoney(total, cur)}
          sub={todayTotal ? `${formatMoney(todayTotal, cur)} today` : `${spending.length} expenses`}
        />
        <Stat icon={Receipt} label="Your share" value={formatMoney(myShare, cur)} sub="what you've consumed" />
        <Stat
          icon={myNet >= 0 ? TrendingUp : TrendingDown}
          label="Your balance"
          value={myNet === 0 ? "Settled" : formatMoney(Math.abs(myNet), cur)}
          sub={myNet > 0 ? "you are owed" : myNet < 0 ? "you owe" : "nothing owed"}
          tone={myNet > 0 ? "pos" : myNet < 0 ? "neg" : undefined}
        />
        <Stat
          icon={MapPin}
          label={dayNo >= 1 && dayNo <= tripDays ? `Day ${dayNo} of ${tripDays}` : dayNo < 1 ? "Starts in" : "Trip ended"}
          value={dayNo < 1 ? `${1 - dayNo} day${1 - dayNo === 1 ? "" : "s"}` : nextIdx >= 0 ? stops[nextIdx].name : (stops[stops.length - 1]?.name ?? "-")}
          sub={dayNo < 1 ? formatDay(trip.startDate, true) : nextIdx >= 0 ? (nextIdx === 0 ? "starting point" : "current / next stop") : "final stop"}
        />
      </div>

      {trip.budget && (
        <div className="card p-4 lg:col-span-3">
          <div className="flex items-center justify-between text-sm">
            <span className="flex items-center gap-2 font-semibold text-slate-700">
              <Target className="h-4 w-4 text-brand-600" /> Budget
            </span>
            <span className="text-slate-600">
              {formatMoney(total, cur)} of {formatMoney(trip.budget, cur)}
            </span>
          </div>
          <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-slate-100">
            <div
              className={cx(
                "h-full rounded-full transition-all",
                total > trip.budget ? "bg-rose-500" : total > trip.budget * 0.85 ? "bg-amber-500" : "bg-brand-500",
              )}
              style={{ width: `${Math.min(100, (total / trip.budget) * 100)}%` }}
            />
          </div>
          <p className="mt-1.5 text-xs text-slate-500">
            {total > trip.budget
              ? `Over budget by ${formatMoney(total - trip.budget, cur)}.`
              : `${formatMoney(trip.budget - total, cur)} left · about ${formatMoney(Math.round((trip.budget - total) / Math.max(1, state.members.filter((m) => !m.leftAt).length)), cur)} per active person.`}
          </p>
        </div>
      )}

      <section className="card p-4 sm:p-5 lg:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-semibold">Live balances</h2>
            <p className="text-xs text-slate-500">Who is owed and who owes, {asOf === "now" ? "right now" : `at the end of ${formatDay(asOf)}`}.</p>
          </div>
          <select className="input !w-auto !py-1.5 text-sm" value={asOf} onChange={(e) => setAsOf(e.target.value)} aria-label="Balance as of">
            <option value="now">Now</option>
            {days.map((d, i) => (
              <option key={d} value={d}>
                End of Day {i + 1} ({formatDay(d)})
              </option>
            ))}
          </select>
        </div>
        <ul className="mt-4 space-y-3">
          {balances.map((b) => {
            const m = members.get(b.memberId)!;
            const pct = (Math.abs(b.net) / maxAbs) * 50;
            return (
              <li key={b.memberId} className="grid grid-cols-[minmax(0,8rem)_1fr_auto] items-center gap-3 sm:grid-cols-[10rem_1fr_7rem]">
                <span className="flex min-w-0 items-center gap-2">
                  <Avatar name={m.name} color={m.color} size={28} dim={!!m.leftAt} />
                  <span className="truncate text-sm font-medium">
                    {m.name}
                    {m.id === me.id && <span className="text-slate-500"> (you)</span>}
                  </span>
                </span>
                <div className="relative h-3 rounded-full bg-slate-100">
                  <div className="absolute top-0 left-1/2 h-full w-px bg-slate-300" />
                  <div
                    className={cx("absolute top-0 h-full rounded-full", b.net >= 0 ? "left-1/2 bg-emerald-500" : "right-1/2 bg-rose-500")}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <span className={cx("text-right text-sm font-semibold tabular-nums", b.net > 0 ? "text-pos" : b.net < 0 ? "text-neg" : "text-slate-500")}>
                  {b.net === 0 ? "settled" : formatMoney(b.net, cur, { sign: true })}
                </span>
              </li>
            );
          })}
        </ul>
        {transfers.length > 0 && (
          <div className="mt-5 rounded-xl bg-slate-50 p-3">
            <p className="text-xs font-semibold text-slate-500 uppercase">To settle {asOf === "now" ? "now" : "at that point"}</p>
            <ul className="mt-2 space-y-1.5 text-sm">
              {transfers.slice(0, 4).map((t, i) => (
                <li key={i} className="flex items-center gap-2">
                  <b>{members.get(t.from)?.name}</b> <ArrowRight className="h-3.5 w-3.5 text-slate-500" /> <b>{members.get(t.to)?.name}</b>
                  <span className="ml-auto font-semibold tabular-nums">{formatMoney(t.amount, cur)}</span>
                </li>
              ))}
            </ul>
            <button className="mt-2 text-sm font-semibold text-brand-600" onClick={() => setTab("summary")}>
              Full analysis & settle up →
            </button>
          </div>
        )}
      </section>

      <section className="card p-4 sm:p-5">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Route</h2>
          <button className="text-sm font-semibold text-brand-600" onClick={() => setTab("route")}>
            Edit
          </button>
        </div>
        <ol className="mt-3">
          {stops.map((s, i) => {
            const Mode = s.modeToNext ? MODE_META[s.modeToNext].icon : null;
            const passed = nextIdx === -1 || i < nextIdx;
            return (
              <li key={s.id} className="relative pb-3 pl-6 last:pb-0">
                {i < stops.length - 1 && <span className="absolute top-3 left-[7px] h-full w-0.5 bg-slate-200" />}
                <span
                  className={cx(
                    "absolute top-1 left-0 h-4 w-4 rounded-full border-2",
                    passed ? "border-brand-600 bg-brand-600" : i === nextIdx ? "border-accent-500 bg-white" : "border-slate-300 bg-white",
                  )}
                />
                <p className="text-sm font-medium">{s.name}</p>
                <p className="text-xs text-slate-500">{formatLocalDateTime(s.arriveAt ?? s.departAt) || "No time set"}</p>
                {Mode && (
                  <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                    <Mode className="h-3.5 w-3.5" /> {MODE_META[s.modeToNext!].label}
                  </p>
                )}
              </li>
            );
          })}
        </ol>
      </section>

      <section className="card p-4 sm:p-5 lg:col-span-3">
        <h2 className="flex items-center gap-2 font-semibold">
          <History className="h-4 w-4 text-slate-500" /> Recent activity
        </h2>
        {activity.length === 0 ? (
          <EmptyState icon={History} title="Nothing yet" text="Changes made by anyone on the trip will show up here." />
        ) : (
          <ul className="mt-3 divide-y divide-slate-100">
            {activity.slice(0, 12).map((a) => {
              const m = a.memberId ? members.get(a.memberId) : null;
              return (
                <li key={a.id} className="flex items-center gap-3 py-2.5 text-sm">
                  {m ? <Avatar name={m.name} color={m.color} size={26} /> : <span className="h-[26px] w-[26px] rounded-full bg-slate-200" />}
                  <span className="min-w-0 flex-1 text-slate-700">{a.message}</span>
                  <span className="shrink-0 text-xs text-slate-500">{timeAgo(a.createdAt)}</span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

function Stat({ icon: Icon, label, value, sub, tone }: { icon: typeof Wallet; label: string; value: string; sub: string; tone?: "pos" | "neg" }) {
  return (
    <div className="card p-4">
      <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
        <Icon className="h-3.5 w-3.5" /> {label}
      </p>
      <p
        className={cx(
          "mt-1.5 truncate text-xl font-bold tabular-nums sm:text-2xl",
          tone === "pos" ? "text-pos" : tone === "neg" ? "text-neg" : "text-slate-900",
        )}
      >
        {value}
      </p>
      <p className="truncate text-xs text-slate-500">{sub}</p>
    </div>
  );
}
