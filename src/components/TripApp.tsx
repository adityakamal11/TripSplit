"use client";

import {
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  Home as HomeIcon,
  Lock,
  MapPinned,
  Plus,
  Receipt,
  RefreshCw,
  Share2,
  UserRound,
  Users,
  WifiOff,
} from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { createContext, Suspense, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { api, ClientError, getToken, rememberTrip, setToken } from "@/lib/client";
import { formatDay } from "@/lib/format";
import { dayOf } from "@/lib/money";
import type { Expense, Member, TripState } from "@/lib/types";
import { ExpenseSheet, ExpensesTab } from "./ExpensesTab";
import { OverviewTab } from "./OverviewTab";
import { PeopleTab } from "./PeopleTab";
import { RouteTab } from "./RouteTab";
import { SummaryTab } from "./SummaryTab";
import { Avatar, cx, ErrorBox, Field, Spinner, ToastProvider, useToast } from "./ui";

// ---------- shared trip context ----------

export interface TripCtx {
  state: TripState;
  me: Member;
  isAdmin: boolean;
  closed: boolean;
  members: Map<string, Member>;
  today: string; // trip-local today
  /** Run a mutation against the trip API, show errors as toasts, and refresh state. */
  act: <T = unknown>(path: string, method: string, body?: unknown, success?: string) => Promise<T | null>;
  refresh: () => Promise<void>;
  openExpense: (e: Expense | null, preset?: Partial<Expense>) => void;
  setTab: (t: Tab) => void;
}

const Ctx = createContext<TripCtx | null>(null);
export function useTrip(): TripCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error("useTrip outside TripApp");
  return c;
}

type Tab = "overview" | "route" | "expenses" | "people" | "summary";
const TABS: { id: Tab; label: string; icon: typeof HomeIcon }[] = [
  { id: "overview", label: "Overview", icon: HomeIcon },
  { id: "route", label: "Route", icon: MapPinned },
  { id: "expenses", label: "Expenses", icon: Receipt },
  { id: "people", label: "People", icon: Users },
  { id: "summary", label: "Settle", icon: BarChart3 },
];

export default function TripApp({ code }: { code: string }) {
  return (
    <ToastProvider>
      <Suspense>
        <TripAppInner code={code} />
      </Suspense>
    </ToastProvider>
  );
}

function TripAppInner({ code }: { code: string }) {
  const toast = useToast();
  const search = useSearchParams();
  const [state, setState] = useState<TripState | null>(null);
  const [loadError, setLoadError] = useState<{ status: number; message: string } | null>(null);
  const [offline, setOffline] = useState(false);
  const [tab, setTabState] = useState<Tab>("overview");
  const [sheet, setSheet] = useState<{ expense: Expense | null; preset?: Partial<Expense> } | null>(null);
  const versionRef = useRef<number | null>(null);
  const inflight = useRef(false);

  const setTab = useCallback((t: Tab) => {
    setTabState(t);
    window.history.replaceState(null, "", `#${t}`);
    window.scrollTo({ top: 0 });
  }, []);
  useEffect(() => {
    const h = window.location.hash.slice(1) as Tab;
    if (TABS.some((t) => t.id === h)) setTabState(h);
  }, []);

  const load = useCallback(
    async (force = false) => {
      if (inflight.current && !force) return;
      inflight.current = true;
      try {
        const v = versionRef.current;
        const data = await api<TripState | { unchanged: true }>(`/api/trips/${code}${!force && v != null ? `?v=${v}` : ""}`, { code });
        setOffline(false);
        if ("unchanged" in data) return;
        versionRef.current = data.trip.version;
        setState(data);
        setLoadError(null);
        rememberTrip(data.trip.code, data.trip.name + (data.trip.isDemo ? " (demo)" : ""));
      } catch (e) {
        const err = e as ClientError;
        if (err.status === 0) setOffline(true);
        else if (!versionRef.current) setLoadError({ status: err.status, message: err.message });
      } finally {
        inflight.current = false;
      }
    },
    [code],
  );

  // Initial load + near-real-time sync: poll a cheap version number every 4s while the tab is visible.
  useEffect(() => {
    load(true);
    const id = setInterval(() => document.visibilityState === "visible" && load(), 4000);
    const onFocus = () => load();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      clearInterval(id);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [load]);

  const refresh = useCallback(() => load(true), [load]);

  const act = useCallback(
    async <T,>(path: string, method: string, body?: unknown, success?: string): Promise<T | null> => {
      try {
        const res = await api<T>(`/api/trips/${code}${path}`, { method, body, code });
        if (success) toast(success);
        await load(true);
        return res;
      } catch (e) {
        const err = e as ClientError;
        toast(err.message, "error");
        if (err.status === 409 || err.status === 404) await load(true); // pull the latest version after a conflict
        return null;
      }
    },
    [code, load, toast],
  );

  const ctx = useMemo<TripCtx | null>(() => {
    if (!state || !state.me) return null;
    const me = state.members.find((m) => m.id === state.me)!;
    return {
      state,
      me,
      isAdmin: me.role === "admin",
      closed: state.trip.status === "closed",
      members: new Map(state.members.map((m) => [m.id, m])),
      today: dayOf(new Date().toISOString(), state.trip.timezone),
      act,
      refresh,
      openExpense: (expense, preset) => setSheet({ expense, preset }),
      setTab,
    };
  }, [state, act, refresh, setTab]);

  useEffect(() => {
    if (search.get("new") && state?.me) {
      toast("Trip created! Invite your friends from the People tab.", "info");
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, [search, state?.me, toast]);

  if (loadError) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
        <h1 className="display text-2xl font-bold">{loadError.status === 404 ? "Trip not found" : "Couldn't load this trip"}</h1>
        <p className="max-w-sm text-slate-600">{loadError.message}</p>
        <div className="flex gap-2">
          <button className="btn-outline" onClick={() => load(true)}>
            <RefreshCw className="h-4 w-4" /> Retry
          </button>
          <Link className="btn-primary" href="/">
            Go home
          </Link>
        </div>
      </main>
    );
  }
  if (!state) return <LoadingSkeleton />;
  if (!state.me || !ctx) return <JoinScreen state={state} onJoined={refresh} />;

  const showFab = !ctx.closed && (tab === "overview" || tab === "expenses");

  return (
    <Ctx.Provider value={ctx}>
      <div className="min-h-dvh pb-24 sm:pb-10">
        <TripHeader tab={tab} setTab={setTab} offline={offline} />
        <main className="mx-auto max-w-5xl px-3 pt-4 sm:px-6 sm:pt-6">
          {ctx.closed && tab !== "summary" && (
            <button onClick={() => setTab("summary")} className="mb-4 flex w-full items-center gap-3 rounded-[18px] bg-[#e3f3e8] p-3 text-left text-sm text-[#14532d]">
              <CheckCircle2 className="h-5 w-5 shrink-0" />
              <span>
                <b>This trip is closed.</b> The final report and settlement are ready. Tap to view.
              </span>
            </button>
          )}
          {tab === "overview" && <OverviewTab />}
          {tab === "route" && <RouteTab />}
          {tab === "expenses" && <ExpensesTab />}
          {tab === "people" && <PeopleTab />}
          {tab === "summary" && <SummaryTab />}
        </main>
        {showFab && (
          <button
            className="btn-accent fixed right-4 bottom-20 z-30 h-14 rounded-full px-6 text-base shadow-pop sm:right-8 sm:bottom-8"
            onClick={() => setSheet({ expense: null })}
          >
            <Plus className="h-5 w-5" /> Add expense
          </button>
        )}
        <nav className="pb-safe no-print fixed inset-x-0 bottom-0 z-40 border-t border-ink/10 bg-white/95 backdrop-blur sm:hidden">
          <div className="grid grid-cols-5">
            {TABS.map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={cx("relative flex flex-col items-center gap-0.5 pt-2.5 pb-1 text-[11px] font-semibold", tab === t.id ? "text-ink" : "text-slate-500")}
                aria-current={tab === t.id ? "page" : undefined}
              >
                {tab === t.id && <span aria-hidden className="absolute top-0 h-[3px] w-8 rounded-b-full bg-ink" />}
                <t.icon className="h-5 w-5" />
                {t.label}
              </button>
            ))}
          </div>
        </nav>
        {sheet && <ExpenseSheet expense={sheet.expense} preset={sheet.preset} onClose={() => setSheet(null)} />}
      </div>
    </Ctx.Provider>
  );
}

function RouteLine({ names, className }: { names: string[]; className?: string }) {
  return (
    <p className={cx("flex min-w-0 items-center gap-2 overflow-hidden whitespace-nowrap", className)}>
      {names.map((n, i) => (
        <span key={i} className="flex shrink-0 items-center gap-2">
          {i > 0 && <span aria-hidden className="h-px w-4 bg-current opacity-50 sm:w-6" />}
          <span>{n}</span>
        </span>
      ))}
    </p>
  );
}

function TripHeader({ tab, setTab, offline }: { tab: Tab; setTab: (t: Tab) => void; offline: boolean }) {
  const { state, me, closed } = useTrip();
  const toast = useToast();
  const { trip, stops } = state;
  const people = state.members.filter((m) => !m.leftAt).length;
  const share = async () => {
    const url = `${window.location.origin}/t/${trip.code}`;
    const text = `Join "${trip.name}" on TripSplit. Code: ${trip.code}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: trip.name, text, url });
        return;
      } catch {}
    }
    await navigator.clipboard?.writeText(url).catch(() => {});
    toast("Invite link copied");
  };
  return (
    <header className="no-print">
      <div className="mx-auto max-w-5xl px-3 pt-3 sm:px-6 sm:pt-5">
        <div className="ticket ticket-print flex [--tear:calc(100%-96px)] sm:[--tear:calc(100%-176px)]">
          <div className="flex min-w-0 flex-1 items-start gap-2 py-4 pr-3 pl-2 sm:gap-3 sm:py-6 sm:pr-6 sm:pl-4">
            <Link href="/" className="btn -mt-0.5 h-9 w-9 shrink-0 !p-0 text-white/80 hover:bg-white/10 hover:text-white" aria-label="All trips">
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <h1 className="display line-clamp-2 text-[22px] leading-tight font-bold text-white sm:display-wide sm:text-3xl">{trip.name}</h1>
                {closed && (
                  <span className="badge bg-white/15 text-white">
                    <Lock className="h-3 w-3" /> Closed
                  </span>
                )}
                {trip.isDemo && <span className="badge bg-accent-500 text-ink">Demo</span>}
                {offline && (
                  <span className="badge bg-white text-neg" title="Can't reach the server. Retrying...">
                    <WifiOff className="h-3 w-3" /> Offline
                  </span>
                )}
              </div>
              <RouteLine
                names={stops.map((s) => s.name)}
                className="mt-2 text-sm font-medium text-white/90 [mask-image:linear-gradient(to_right,#000_85%,transparent)] sm:text-base"
              />
              <p className="mt-1 text-xs text-white/70 sm:text-sm">
                {formatDay(trip.startDate)} to {formatDay(trip.endDate, true)}, {people} {people === 1 ? "person" : "people"}
              </p>
            </div>
          </div>
          <div aria-hidden className="ticket-perf my-3" />
          <div className="flex w-[96px] shrink-0 flex-col items-center justify-center gap-2 px-2 py-4 sm:w-[176px] sm:gap-3 sm:px-4">
            <div className="text-center">
              <p className="text-[11px] text-white/70 sm:text-xs">Join code</p>
              <p className="display-narrow text-base font-bold tracking-[0.12em] text-white sm:text-2xl">{trip.code}</p>
            </div>
            <button className="btn h-8 bg-white px-2.5 text-xs text-brand-700 hover:bg-brand-50 sm:h-9 sm:px-3 sm:text-sm" onClick={share} title="Invite people">
              <Share2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" /> Invite
            </button>
          </div>
        </div>
        <nav className="mt-4 hidden items-center gap-1 border-b border-ink/10 sm:flex">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              aria-current={tab === t.id ? "page" : undefined}
              className={cx(
                "-mb-px flex items-center gap-2 border-b-[3px] px-3 pt-1 pb-2.5 text-sm font-semibold transition",
                tab === t.id ? "border-ink text-ink" : "border-transparent text-slate-500 hover:text-ink",
              )}
            >
              <t.icon className="h-4 w-4" /> {t.label === "Settle" ? "Analysis & settle" : t.label}
            </button>
          ))}
          <button onClick={() => setTab("people")} className="ml-auto flex items-center gap-2 pb-2 text-sm text-slate-600 hover:text-ink" title="Your profile on this trip">
            <Avatar name={me.name} color={me.color} size={26} /> {me.name}
          </button>
        </nav>
      </div>
    </header>
  );
}

function JoinScreen({ state, onJoined }: { state: TripState; onJoined: () => Promise<void> }) {
  const { trip, members, stops } = state;
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const join = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ token: string }>(`/api/trips/${trip.code}/join`, { method: "POST", body: { name } });
      setToken(trip.code, res.token);
      await onJoined();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };
  const viewAs = async (memberId: string) => {
    const tok = state.demoTokens?.[memberId];
    if (!tok) return;
    setToken(trip.code, tok);
    await onJoined();
  };
  const hadToken = typeof window !== "undefined" && !!getToken(trip.code);
  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="ticket ticket-print ticket-plain px-6 pt-6 pb-6">
          <p className="text-sm font-medium text-white/75">You&apos;re invited to</p>
          <h1 className="display-wide mt-1 text-3xl font-bold text-white">{trip.name}</h1>
          <RouteLine names={stops.map((s) => s.name)} className="mt-3 text-sm font-medium text-white/90" />
          <p className="mt-1 text-sm text-white/70">
            {formatDay(trip.startDate)} to {formatDay(trip.endDate, true)}
          </p>
        </div>
        <div className="card mt-3 p-6">
        <div className="mt-4 flex -space-x-2">
          {members.map((m) => (
            <Avatar key={m.id} name={m.name} color={m.color} size={34} />
          ))}
        </div>
        <p className="mt-2 text-sm text-slate-600">{members.map((m) => m.name).join(", ")} are on this trip.</p>
        {hadToken && <p className="mt-3 text-sm text-amber-700">Your previous session for this trip is no longer valid. Join again below.</p>}
        {trip.status === "closed" ? (
          <p className="mt-6 rounded-xl bg-slate-100 p-3 text-sm text-slate-600">This trip has been closed, so new people can&apos;t join.</p>
        ) : (
          <form onSubmit={join} className="mt-6 grid gap-3">
            <Field label="Your name" hint="You'll only be included in expenses from today onwards, unless the admin adds you to earlier ones.">
              <input className="input" required maxLength={40} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Neha" autoFocus />
            </Field>
            <ErrorBox message={error} />
            <button className="btn-primary py-3" disabled={busy || !name.trim()}>
              {busy ? <Spinner /> : <UserRound className="h-4 w-4" />} Join trip
            </button>
          </form>
        )}
        {state.demoTokens && (
          <div className="mt-6 border-t border-slate-100 pt-4">
            <p className="text-sm font-semibold text-slate-700">Demo: continue as an existing member</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {members.map((m) => (
                <button key={m.id} className="chip chip-off" onClick={() => viewAs(m.id)}>
                  <Avatar name={m.name} color={m.color} size={20} /> {m.name}
                  {m.role === "admin" && <span className="text-xs text-slate-400">admin</span>}
                </button>
              ))}
            </div>
          </div>
        )}
        </div>
      </div>
    </main>
  );
}

function LoadingSkeleton() {
  return (
    <div className="min-h-dvh">
      <div className="mx-auto max-w-5xl px-3 pt-3 sm:px-6 sm:pt-5">
        <div className="skeleton h-28 !rounded-[18px] sm:h-36" />
      </div>
      <div className="mx-auto grid max-w-5xl gap-4 px-6 pt-6 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="skeleton h-24" />
        ))}
        <div className="skeleton h-64 sm:col-span-2" />
        <div className="skeleton h-64" />
      </div>
    </div>
  );
}
