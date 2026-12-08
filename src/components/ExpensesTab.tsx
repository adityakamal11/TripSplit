"use client";

import { AlertTriangle, ArrowRight, CalendarClock, Download, HandCoins, Pin, Receipt, RefreshCw, Search, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { exportCsv } from "@/lib/csv";
import { formatDay, formatMoney, minorToInput, parseAmount, tripDayNumber } from "@/lib/format";
import { convertMinor, FX_CURRENCIES, normalizeRate } from "@/lib/fx";
import { computeShares, dayOf, isEligible, sortMembers, splitEqual } from "@/lib/money";
import { CATEGORIES, type Category, type Expense } from "@/lib/types";
import { useTrip } from "./TripApp";
import { Avatar, CATEGORY_META, cx, EmptyState, ErrorBox, Field, Sheet, Spinner, useToast } from "./ui";

export function ExpensesTab() {
  const { state, me, members, openExpense, closed } = useTrip();
  const { trip, expenses } = state;
  const [cat, setCat] = useState<Category | "all" | "mine">("all");
  const [q, setQ] = useState("");
  const order = useMemo(() => sortMembers(state.members).map((m) => m.id), [state.members]);

  const filtered = expenses.filter((e) => {
    if (cat === "mine" && e.paidBy !== me.id && !e.participants.some((p) => p.memberId === me.id)) return false;
    if (cat !== "all" && cat !== "mine" && (e.kind === "settlement" || e.category !== cat)) return false;
    if (q && !e.title.toLowerCase().includes(q.toLowerCase())) return false;
    return true;
  });
  const byDay = new Map<string, Expense[]>();
  for (const e of filtered) byDay.set(e.spentOn, [...(byDay.get(e.spentOn) ?? []), e]);
  const days = [...byDay.keys()].sort().reverse();

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[12rem] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input className="input !pl-9" placeholder="Search expenses" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search expenses" />
        </div>
        <button className="btn-outline" onClick={() => exportCsv(state)} disabled={!expenses.length}>
          <Download className="h-4 w-4" /> CSV
        </button>
      </div>
      <div className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        {(["all", "mine", ...CATEGORIES] as const).map((c) => (
          <button key={c} className={cx("chip shrink-0", cat === c ? "chip-on" : "chip-off")} onClick={() => setCat(c)}>
            {c === "all" ? "All" : c === "mine" ? "Involving me" : CATEGORY_META[c].label}
          </button>
        ))}
      </div>

      {expenses.length === 0 ? (
        <div className="card mt-4">
          <EmptyState
            icon={Receipt}
            title="No expenses yet"
            text="Add the first one - it takes a few seconds. Pre-booked costs like hotels or tickets can be added up front as fixed costs."
            action={
              !closed && (
                <button className="btn-primary" onClick={() => openExpense(null)}>
                  Add an expense
                </button>
              )
            }
          />
        </div>
      ) : days.length === 0 ? (
        <p className="mt-10 text-center text-sm text-slate-500">No expenses match your filters.</p>
      ) : (
        <div className="mt-4 space-y-5">
          {days.map((day) => {
            const list = byDay.get(day)!;
            const n = tripDayNumber(trip.startDate, day);
            const dayTotal = list.filter((e) => e.kind !== "settlement").reduce((s, e) => s + e.amount, 0);
            return (
              <section key={day}>
                <h2 className="mb-2 flex items-baseline justify-between px-1 text-sm">
                  <span className="font-semibold text-slate-700">
                    {n >= 1 && n <= 400 ? `Day ${n} · ` : ""}
                    {formatDay(day, true)}
                  </span>
                  <span className="text-slate-500 tabular-nums">{formatMoney(dayTotal, trip.currency)}</span>
                </h2>
                <ul className="card divide-y divide-slate-100 overflow-hidden">
                  {list.map((e) => (
                    <ExpenseRow key={e.id} e={e} order={order} />
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );

  function ExpenseRow({ e, order }: { e: Expense; order: string[] }) {
    const payer = members.get(e.paidBy);
    const myShare = computeShares(e, order).get(me.id) ?? 0;
    if (e.kind === "settlement") {
      const to = members.get(e.participants[0]?.memberId);
      return (
        <li>
          <button className="flex w-full items-center gap-3 p-3 text-left hover:bg-slate-50 sm:p-4" onClick={() => openExpense(e)}>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <HandCoins className="h-5 w-5" />
            </span>
            <span className="min-w-0 flex-1 text-sm">
              <span className="flex items-center gap-1.5 font-medium">
                {payer?.name} <ArrowRight className="h-3.5 w-3.5 text-slate-500" /> {to?.name}
              </span>
              <span className="text-xs text-slate-500">Repayment</span>
            </span>
            <span className="font-semibold text-emerald-700 tabular-nums">{formatMoney(e.amount, trip.currency)}</span>
          </button>
        </li>
      );
    }
    const meta = CATEGORY_META[e.category];
    const names = e.participants.map((p) => members.get(p.memberId)?.name).filter(Boolean);
    const everyone = names.length === state.members.length;
    return (
      <li>
        <button className="flex w-full items-center gap-3 p-3 text-left hover:bg-slate-50 sm:p-4" onClick={() => openExpense(e)}>
          <span className={cx("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", meta.bg)}>
            <meta.icon className="h-5 w-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5">
              <span className="truncate text-sm font-medium">{e.title}</span>
              {e.isPlanned && (
                <span className="badge shrink-0 bg-indigo-50 text-indigo-600">
                  <Pin className="h-3 w-3" /> Fixed
                </span>
              )}
            </span>
            <span className="block truncate text-xs text-slate-500">
              {payer?.id === me.id ? "You" : payer?.name} paid · {e.splitType === "exact" ? "exact split" : "split"}{" "}
              {everyone ? "with everyone" : `between ${names.join(", ")}`}
            </span>
          </span>
          <span className="text-right">
            <span className="block text-sm font-semibold tabular-nums">{formatMoney(e.amount, trip.currency)}</span>
            {e.fx && <span className="block text-xs text-slate-500 tabular-nums">{formatMoney(e.fx.amount, e.fx.currency)}</span>}
            {myShare > 0 && <span className="block text-xs text-slate-500 tabular-nums">you: {formatMoney(myShare, trip.currency)}</span>}
          </span>
        </button>
      </li>
    );
  }
}

// ---------- add / edit expense ----------

export function ExpenseSheet({ expense, preset, onClose }: { expense: Expense | null; preset?: Partial<Expense>; onClose: () => void }) {
  const { state, me, isAdmin, act, closed, today } = useTrip();
  const toast = useToast();
  const { trip } = state;
  const base = expense ?? preset ?? null;
  const kind = base?.kind ?? "expense";
  const isSettlement = kind === "settlement";
  const members = useMemo(() => sortMembers(state.members), [state.members]);
  const tz = trip.timezone;

  const defaultDay = today < trip.startDate ? trip.startDate : today > trip.endDate && !isSettlement ? trip.endDate : today;
  const fx0 = base?.fx ?? null;
  const [amount, setAmount] = useState(fx0 ? minorToInput(fx0.amount) : base?.amount ? minorToInput(base.amount) : "");
  const [currency, setCurrency] = useState(fx0?.currency ?? trip.currency);
  const [rate, setRate] = useState(fx0?.rate ?? "");
  const [rateInfo, setRateInfo] = useState<{ source: string; rateDate: string | null } | null>(fx0 ? { source: fx0.source, rateDate: fx0.rateDate } : null);
  const [rateState, setRateState] = useState<"idle" | "loading" | "error">("idle");
  const [manualFor, setManualFor] = useState<string | null>(fx0?.source === "manual" ? fx0.currency : null);
  const [title, setTitle] = useState(base?.title ?? "");
  const [category, setCategory] = useState<Category>(base?.category ?? "food");
  const [spentOn, setSpentOn] = useState(base?.spentOn ?? defaultDay);
  const [paidBy, setPaidBy] = useState(base?.paidBy ?? me.id);
  const [splitType, setSplitType] = useState(base?.splitType ?? "equal");
  const eligibleOn = (day: string) => members.filter((m) => isEligible(m, day, tz)).map((m) => m.id);
  const [selected, setSelected] = useState<string[]>(base?.participants?.map((p) => p.memberId) ?? eligibleOn(defaultDay));
  const [touched, setTouched] = useState(!!base?.participants);
  const [exact, setExact] = useState<Record<string, string>>(
    fx0?.shares
      ? Object.fromEntries(Object.entries(fx0.shares).map(([id, a]) => [id, minorToInput(a)]))
      : Object.fromEntries((base?.participants ?? []).filter((p) => p.amount != null).map((p) => [p.memberId, minorToInput(p.amount!)])),
  );
  const [isPlanned, setIsPlanned] = useState(base?.isPlanned ?? false);
  const [notes, setNotes] = useState(base?.notes ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canEdit = !expense || isAdmin || expense.createdBy === me.id || expense.paidBy === me.id;
  const readOnly = (closed && !isSettlement) || !canEdit;
  const total = parseAmount(amount); // in `currency`
  const foreign = !isSettlement && currency !== trip.currency;
  const rateOk = foreign ? normalizeRate(rate) : "1";
  const converted = total && rateOk ? (foreign ? convertMinor(total, rateOk) : total) : null; // in trip currency
  const currencyOptions = [...new Set([trip.currency, ...(fx0 ? [fx0.currency] : []), ...FX_CURRENCIES])];

  // Suggest an exchange rate for the chosen currency and day. If the lookup fails the person
  // simply types the rate in; nothing else depends on the network.
  const fetchSeq = useRef(0);
  const fetchRate = useCallback(
    async (cur: string, day: string) => {
      const seq = ++fetchSeq.current;
      setRateState("loading");
      try {
        const res = await fetch(`/api/fx?from=${cur}&to=${trip.currency}&date=${day}`, { cache: "no-store" });
        const j = await res.json();
        if (seq !== fetchSeq.current) return;
        if (!res.ok || !j.rate) throw new Error();
        setRate(j.rate);
        setRateInfo({ source: j.source, rateDate: j.rateDate ?? null });
        setRateState("idle");
      } catch {
        if (seq !== fetchSeq.current) return;
        setRateInfo(null);
        setRateState("error");
      }
    },
    [trip.currency],
  );
  const skipFirst = useRef(!!fx0);
  useEffect(() => {
    if (skipFirst.current) {
      skipFirst.current = false;
      return;
    }
    if (!foreign || readOnly) return;
    if (manualFor === currency) return; // keep a rate the person typed in
    void fetchRate(currency, spentOn);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currency, spentOn, foreign]);
  const onRateInput = (v: string) => {
    fetchSeq.current++; // ignore a lookup still in flight
    setRate(v);
    setRateState("idle");
    setRateInfo({ source: "manual", rateDate: null });
    setManualFor(currency);
  };
  const onCurrency = (c: string) => {
    fetchSeq.current++;
    setCurrency(c);
    setRate("");
    setRateInfo(null);
    setRateState("idle");
    setManualFor(null);
  };

  const onDate = (d: string) => {
    setSpentOn(d);
    if (!touched) setSelected(eligibleOn(d));
  };
  const toggle = (id: string) => {
    const m = members.find((x) => x.id === id)!;
    const on = selected.includes(id);
    if (!on && !isEligible(m, spentOn, tz) && !isAdmin) {
      toast(`${m.name} wasn't on the trip on ${formatDay(spentOn)}. Only the admin can include them.`, "error");
      return;
    }
    setTouched(true);
    setSelected(on ? selected.filter((x) => x !== id) : members.map((x) => x.id).filter((x) => x === id || selected.includes(x)));
  };

  const exactSum = selected.reduce((s, id) => s + (parseAmount(exact[id] ?? "") ?? 0), 0);
  const remaining = (total ?? 0) - exactSum;
  const preview = splitType === "equal" && converted && selected.length ? splitEqual(converted, selected) : null;

  const save = async () => {
    setError(null);
    if (!total || total <= 0) return setError("Enter an amount greater than zero.");
    if (foreign && !rateOk) return setError(`Enter the exchange rate: how much is 1 ${currency} in ${trip.currency}?`);
    if (foreign && !converted) return setError(`That is less than ${formatMoney(1, trip.currency)} after conversion.`);
    if (!isSettlement && !title.trim()) return setError("Add a short title, e.g. “Dinner”.");
    if (!selected.length) return setError(isSettlement ? "Choose who received the money." : "Select at least one person to split with.");
    if (splitType === "exact" && !isSettlement && remaining !== 0) {
      return setError(
        `Exact amounts must add up to the total. ${remaining > 0 ? "Still to assign" : "Over by"}: ${formatMoney(Math.abs(remaining), currency)}.`,
      );
    }
    const participants = selected.map((id) => ({
      memberId: id,
      amount: splitType === "exact" ? (parseAmount(exact[id] ?? "") ?? 0) : null,
    }));
    const body = {
      title: title.trim(),
      amount: total,
      category,
      spentOn,
      paidBy,
      splitType: isSettlement ? "exact" : splitType,
      participants,
      isPlanned,
      notes,
      kind,
      version: expense?.version,
      // Amounts above are in `currency`; the server converts them with this rate and stores both.
      fx: foreign ? { currency, rate: rateOk, source: rateInfo?.source ?? "manual", rateDate: rateInfo?.rateDate ?? null } : null,
    };
    setBusy(true);
    const res = expense
      ? await act(`/expenses/${expense.id}`, "PATCH", body, "Expense updated")
      : await act("/expenses", "POST", body, isSettlement ? "Repayment recorded" : "Expense added");
    setBusy(false);
    if (res) onClose();
  };
  const remove = async () => {
    if (!expense || !confirm(`Delete "${expense.title}"? This can't be undone.`)) return;
    setBusy(true);
    const res = await act(`/expenses/${expense.id}`, "DELETE", undefined, "Deleted");
    setBusy(false);
    if (res) onClose();
  };

  const sheetTitle = isSettlement ? (expense ? "Repayment" : "Record a repayment") : expense ? (readOnly ? "Expense" : "Edit expense") : "Add expense";

  return (
    <Sheet
      open
      onClose={onClose}
      title={sheetTitle}
      footer={
        readOnly ? (
          <p className="pb-2 text-center text-sm text-slate-500">
            {closed ? "The trip is closed, so expenses are locked." : "Only the person who added or paid for this (or the admin) can edit it."}
          </p>
        ) : (
          <div className="flex gap-2">
            {expense && (
              <button className="btn-ghost text-rose-600" onClick={remove} disabled={busy} aria-label="Delete expense">
                <Trash2 className="h-4 w-4" />
              </button>
            )}
            <button className="btn-primary flex-1 py-3 text-base" onClick={save} disabled={busy}>
              {busy && <Spinner />} {expense ? "Save changes" : isSettlement ? "Record repayment" : "Add expense"}
            </button>
          </div>
        )
      }
    >
      <fieldset disabled={readOnly || busy} className="grid gap-4">
        <div className="flex items-center gap-2 rounded-2xl bg-slate-50 px-4 py-3 focus-within:ring-4 focus-within:ring-brand-100">
          {isSettlement ? (
            <span className="text-2xl font-semibold text-slate-500">{trip.currency}</span>
          ) : (
            <select
              className="-ml-1 shrink-0 cursor-pointer rounded-lg bg-transparent text-2xl font-semibold text-slate-500 outline-none hover:text-slate-600"
              value={currency}
              onChange={(e) => onCurrency(e.target.value)}
              aria-label="Currency"
            >
              {currencyOptions.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          )}
          <input
            className="w-full bg-transparent text-3xl font-bold tabular-nums outline-none placeholder:text-slate-300"
            inputMode="decimal"
            placeholder="0"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            aria-label="Amount"
            autoFocus={!expense}
          />
        </div>

        {foreign && (
          <div className="-mt-2 rounded-2xl border border-slate-200 px-3 py-2.5 text-sm">
            <div className="flex items-center gap-2">
              <span className="shrink-0 text-slate-500">1 {currency} =</span>
              <input
                className="input !w-32 !py-1.5 text-right tabular-nums"
                inputMode="decimal"
                placeholder="rate"
                value={rate}
                onChange={(e) => onRateInput(e.target.value)}
                aria-label={`Exchange rate, ${trip.currency} per 1 ${currency}`}
              />
              <span className="text-slate-500">{trip.currency}</span>
              <button
                type="button"
                className="btn-ghost ml-auto !p-2"
                onClick={() => {
                  setManualFor(null);
                  void fetchRate(currency, spentOn);
                }}
                disabled={rateState === "loading"}
                aria-label="Fetch the rate again"
                title="Fetch the rate again"
              >
                <RefreshCw className={cx("h-4 w-4", rateState === "loading" && "animate-spin")} />
              </button>
            </div>
            <p className={cx("mt-1 text-xs", rateState === "error" ? "text-amber-700" : "text-slate-500")}>
              {rateState === "loading"
                ? "Fetching the exchange rate..."
                : rateState === "error"
                  ? "Couldn't fetch a rate right now. Type it in by hand."
                  : rateInfo?.source === "manual"
                    ? "Rate entered by hand."
                    : rateInfo
                      ? `${rateInfo.source} rate${rateInfo.rateDate ? ` for ${formatDay(rateInfo.rateDate, true)}` : ""}. You can change it.`
                      : ""}
            </p>
            {converted ? (
              <p className="mt-1 font-semibold tabular-nums">
                = {formatMoney(converted, trip.currency)} <span className="font-normal text-slate-500">will be split</span>
              </p>
            ) : null}
          </div>
        )}

        {isSettlement ? (
          <>
            <Field label="Who paid">
              <PeoplePicker value={[paidBy]} onToggle={(id) => setPaidBy(id)} />
            </Field>
            <Field label="Who received it">
              <PeoplePicker value={selected} onToggle={(id) => setSelected([id])} disabledIds={[paidBy]} />
            </Field>
            <Field label="Date">
              <input className="input" type="date" value={spentOn} onChange={(e) => setSpentOn(e.target.value)} />
            </Field>
          </>
        ) : (
          <>
            <Field label="What for">
              <input className="input" maxLength={100} placeholder="e.g. Dinner, Hotel, Cab to fort" value={title} onChange={(e) => setTitle(e.target.value)} />
            </Field>
            <div>
              <span className="label">Category</span>
              <div className="flex flex-wrap gap-2">
                {CATEGORIES.map((c) => {
                  const M = CATEGORY_META[c];
                  return (
                    <button key={c} type="button" className={cx("chip", category === c ? "chip-on" : "chip-off")} onClick={() => setCategory(c)}>
                      <M.icon className="h-4 w-4" /> {M.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Date">
                <input className="input" type="date" value={spentOn} onChange={(e) => onDate(e.target.value)} />
              </Field>
              <Field label="Paid by">
                <select className="input" value={paidBy} onChange={(e) => setPaidBy(e.target.value)}>
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.id === me.id ? `${m.name} (you)` : m.name}
                    </option>
                  ))}
                </select>
              </Field>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="label !mb-0">Split between</span>
                <div className="flex rounded-lg bg-slate-100 p-0.5 text-xs font-semibold">
                  {(["equal", "exact"] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      className={cx("rounded-md px-3 py-1", splitType === t ? "bg-white text-brand-700 shadow-sm" : "text-slate-500")}
                      onClick={() => setSplitType(t)}
                    >
                      {t === "equal" ? "Equally" : "Exact amounts"}
                    </button>
                  ))}
                </div>
              </div>
              <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200">
                {members.map((m) => {
                  const on = selected.includes(m.id);
                  const eligible = isEligible(m, spentOn, tz);
                  return (
                    <li key={m.id} className="flex items-center gap-3 px-3 py-2">
                      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                        <input type="checkbox" className="h-5 w-5 accent-brand-600" checked={on} onChange={() => toggle(m.id)} />
                        <Avatar name={m.name} color={m.color} size={28} dim={!eligible} />
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium">{m.name}</span>
                          {!eligible && (
                            <span className={cx("flex items-center gap-1 text-xs", on ? "text-amber-700" : "text-slate-500")}>
                              {on && <AlertTriangle className="h-3 w-3" />}
                              {dayOf(m.joinedAt, tz) > spentOn ? `joined ${formatDay(dayOf(m.joinedAt, tz))}` : "had left by then"}
                              {on ? " · included by admin" : ""}
                            </span>
                          )}
                        </span>
                      </label>
                      {on && splitType === "exact" && (
                        <input
                          className="input !w-28 text-right tabular-nums"
                          inputMode="decimal"
                          placeholder="0"
                          value={exact[m.id] ?? ""}
                          onChange={(e) => setExact((x) => ({ ...x, [m.id]: e.target.value }))}
                          aria-label={`${m.name}'s amount`}
                        />
                      )}
                      {on && preview && <span className="text-sm text-slate-500 tabular-nums">{formatMoney(preview.get(m.id) ?? 0, trip.currency)}</span>}
                    </li>
                  );
                })}
              </ul>
              {splitType === "exact" && total ? (
                <p className={cx("mt-1.5 text-xs font-medium", remaining === 0 ? "text-emerald-700" : "text-amber-700")}>
                  {remaining === 0
                    ? `✓ Amounts add up to the total${foreign ? ` (in ${currency}; converted shares still add up exactly)` : ""}`
                    : `${remaining > 0 ? "Left to assign" : "Over by"}: ${formatMoney(Math.abs(remaining), currency)}`}
                </p>
              ) : preview && new Set(preview.values()).size > 1 ? (
                <p className="mt-1.5 text-xs text-slate-500">
                  Doesn&apos;t divide evenly - the extra paisa/cent goes to the first people so the total matches exactly.
                </p>
              ) : null}
            </div>

            <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-slate-200 p-3">
              <input type="checkbox" className="mt-0.5 h-5 w-5 accent-brand-600" checked={isPlanned} onChange={(e) => setIsPlanned(e.target.checked)} />
              <span>
                <span className="flex items-center gap-1.5 text-sm font-medium">
                  <CalendarClock className="h-4 w-4 text-indigo-500" /> Fixed / pre-booked cost
                </span>
                <span className="block text-xs text-slate-500">Hotel bookings, rentals, tickets known in advance. Choose exactly who must pay above.</span>
              </span>
            </label>
            <Field label="Notes (optional)">
              <input className="input" maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Booking ref, receipt details..." />
            </Field>
          </>
        )}
        <ErrorBox message={error} />
      </fieldset>
    </Sheet>
  );
}

function PeoplePicker({ value, onToggle, disabledIds = [] }: { value: string[]; onToggle: (id: string) => void; disabledIds?: string[] }) {
  const { state } = useTrip();
  return (
    <div className="flex flex-wrap gap-2">
      {sortMembers(state.members).map((m) => (
        <button
          key={m.id}
          type="button"
          disabled={disabledIds.includes(m.id)}
          className={cx("chip disabled:opacity-40", value.includes(m.id) ? "chip-on" : "chip-off")}
          onClick={() => onToggle(m.id)}
        >
          <Avatar name={m.name} color={m.color} size={20} /> {m.name}
        </button>
      ))}
    </div>
  );
}
