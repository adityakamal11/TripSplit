"use client";

import { ArrowRight, CalendarRange, Clock3, Code2, MapPinned, Scale, Sparkles, Users, Wallet } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { api, getRecentTrips, rememberTrip, setToken, type RecentTrip } from "@/lib/client";
import { CURRENCIES, parseAmount } from "@/lib/format";
import { ErrorBox, Field, Spinner } from "./ui";

function today() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}
function plusDays(day: string, n: number) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function useDemoLauncher() {
  const router = useRouter();
  // false: idle, "creating": waiting for the server, "opening": trip created, navigating to it.
  const [busy, setBusy] = useState<false | "creating" | "opening">(false);
  const [error, setError] = useState<string | null>(null);
  const launch = useCallback(async () => {
    setBusy("creating");
    setError(null);
    try {
      const { code, token } = await api<{ code: string; token: string }>("/api/demo", { method: "POST" });
      setToken(code, token);
      rememberTrip(code, "Rajasthan Trip (demo)");
      setBusy("opening");
      router.push(`/t/${code}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }, [router]);
  return { launch, busy, error };
}

export default function Home() {
  const router = useRouter();
  const [recent, setRecent] = useState<RecentTrip[]>([]);
  const [joinCode, setJoinCode] = useState("");
  useEffect(() => setRecent(getRecentTrips()), []);

  const start = today();
  const [form, setForm] = useState({
    name: "",
    adminName: "",
    origin: "",
    destination: "",
    startDate: start,
    endDate: plusDays(start, 3),
    currency: "INR",
    budget: "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (form.endDate < form.startDate) return setError("End date can't be before the start date.");
    const budget = form.budget ? parseAmount(form.budget) : null;
    if (form.budget && !budget) return setError("Budget must be a number.");
    setBusy(true);
    try {
      const { code, token } = await api<{ code: string; token: string }>("/api/trips", {
        method: "POST",
        body: { ...form, budget, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone },
      });
      setToken(code, token);
      rememberTrip(code, form.name);
      router.push(`/t/${code}?new=1`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  const features = [
    { icon: MapPinned, title: "Multi-stop routes", text: "Any number of stops, a travel mode for every leg, live route map." },
    { icon: Users, title: "Join anytime", text: "Share a link or code. Late joiners are never charged for earlier days." },
    { icon: Wallet, title: "Expenses in seconds", text: "Equal or exact splits, fixed costs up front, rounding that always adds up." },
    { icon: Scale, title: "Fewest payments", text: "Debts are simplified into the minimum number of transfers to settle." },
  ];

  return (
    <main id="main" className="min-h-dvh">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
        <Link href="/" className="flex items-center gap-2 text-lg font-bold text-brand-900">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-white">
            <Scale className="h-5 w-5" />
          </span>
          TripSplit
        </Link>
        <a href="https://github.com/adityakamal11/TripSplit" className="btn-ghost text-slate-600" target="_blank" rel="noreferrer">
          <Code2 className="h-4 w-4" /> <span className="hidden sm:inline">Source</span>
        </a>
      </header>

      <section className="mx-auto grid max-w-6xl gap-10 px-5 pt-4 pb-16 lg:grid-cols-[1.1fr_1fr] lg:pt-10">
        <div>
          <span className="badge bg-accent-50 px-3 py-1 text-xs text-accent-600">
            <Sparkles className="h-3.5 w-3.5" /> Plan together · track as you go · settle fairly
          </span>
          <h1 className="mt-4 text-4xl leading-tight font-extrabold tracking-tight text-brand-900 sm:text-5xl">
            Group trips are fun.
            <br />
            <span className="text-brand-600">Settling up should be too.</span>
          </h1>
          <p className="mt-4 max-w-xl text-lg text-slate-600">
            Plan a route with many stops, add friends who join late or leave early, log costs in a couple of taps, and get a fair end-of-trip report with the
            fewest payments needed.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/demo" className="btn-accent px-5 py-3 text-base">
              <Sparkles className="h-4 w-4" /> Try the demo trip
            </Link>
            <a href="#create" className="btn-outline px-5 py-3 text-base">
              Plan a new trip <ArrowRight className="h-4 w-4" />
            </a>
          </div>
          <p className="mt-3 text-sm text-slate-500">The demo is a pre-filled Rajasthan trip with a late joiner. You get your own copy to play with.</p>

          <div className="mt-10 grid gap-4 sm:grid-cols-2">
            {features.map((f) => (
              <div key={f.title} className="flex gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-brand-600 shadow-card">
                  <f.icon className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-semibold text-slate-900">{f.title}</h2>
                  <p className="text-sm text-slate-500">{f.text}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="card mt-10 p-5">
            <h2 className="font-semibold">Have a join code?</h2>
            <form
              className="mt-3 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const c = joinCode
                  .trim()
                  .toUpperCase()
                  .replace(/.*\/T\//i, "");
                if (c) router.push(`/t/${c}`);
              }}
            >
              <input
                className="input font-mono tracking-widest uppercase"
                placeholder="e.g. K7M2QX or paste link"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value)}
                aria-label="Join code"
              />
              <button className="btn-primary shrink-0" disabled={!joinCode.trim()}>
                Join
              </button>
            </form>
          </div>

          {recent.length > 0 && (
            <div className="mt-6">
              <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-500">
                <Clock3 className="h-4 w-4" /> Your trips on this device
              </h2>
              <div className="flex flex-wrap gap-2">
                {recent.map((t) => (
                  <Link key={t.code} href={`/t/${t.code}`} className="chip chip-off">
                    {t.name} <span className="font-mono text-xs text-slate-500">{t.code}</span>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>

        <form id="create" onSubmit={create} className="card h-fit scroll-mt-6 p-6 sm:p-7">
          <h2 className="text-xl font-bold text-brand-900">Plan a new trip</h2>
          <p className="mt-1 text-sm text-slate-500">You&apos;ll be the trip admin. Invite others with a link afterwards.</p>
          <div className="mt-5 grid gap-4">
            <Field label="Trip name">
              <input className="input" required maxLength={120} placeholder="Rajasthan Trip" value={form.name} onChange={set("name")} />
            </Field>
            <Field label="Your name">
              <input className="input" required maxLength={40} placeholder="Aman" value={form.adminName} onChange={set("adminName")} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="From">
                <input className="input" required maxLength={80} placeholder="Delhi" value={form.origin} onChange={set("origin")} />
              </Field>
              <Field label="To">
                <input className="input" required maxLength={80} placeholder="Udaipur" value={form.destination} onChange={set("destination")} />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Start date">
                <input className="input" type="date" required value={form.startDate} onChange={set("startDate")} />
              </Field>
              <Field label="End date">
                <input className="input" type="date" required min={form.startDate} value={form.endDate} onChange={set("endDate")} />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Currency">
                <select className="input" value={form.currency} onChange={set("currency")}>
                  {CURRENCIES.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </Field>
              <Field label="Budget (optional)">
                <input className="input" inputMode="decimal" placeholder="40000" value={form.budget} onChange={set("budget")} />
              </Field>
            </div>
            <ErrorBox message={error} />
            <button className="btn-primary py-3 text-base" disabled={busy}>
              {busy ? <Spinner /> : <CalendarRange className="h-4 w-4" />} Create trip
            </button>
          </div>
        </form>
      </section>
      <footer className="border-t border-slate-200 py-6 text-center text-sm text-slate-500">TripSplit · built for GDG IIT Patna × Hack2Skill PromptWars</footer>
    </main>
  );
}
