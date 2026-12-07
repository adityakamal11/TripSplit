"use client";

import { Clock3, Code2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const launch = async () => {
    setBusy(true);
    setError(null);
    try {
      const { code, token } = await api<{ code: string; token: string }>("/api/demo", { method: "POST" });
      setToken(code, token);
      rememberTrip(code, "Rajasthan Trip (demo)");
      router.push(`/t/${code}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  return { launch, busy, error };
}

export default function Home() {
  const router = useRouter();
  const [recent, setRecent] = useState<RecentTrip[]>([]);
  const [joinCode, setJoinCode] = useState("");
  const demo = useDemoLauncher();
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

  const fairness = [
    { title: "Join any time", text: "Share a link or code. People who join late aren't charged for days they missed." },
    { title: "Leave early", text: "Mark someone as gone and later costs skip them automatically." },
    { title: "Fixed costs first", text: "Hotels and tickets booked ahead are charged to exactly who they were for." },
    { title: "Fewest payments", text: "Debts are simplified, so four friends settle in three transfers or fewer." },
  ];

  return (
    <main className="min-h-dvh">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
        <Link href="/" className="display-wide flex items-center gap-2.5 text-xl font-bold text-ink">
          <Logo /> TripSplit
        </Link>
        <a href="https://github.com/adityakamal11/TripSplit" className="btn-ghost text-slate-600" target="_blank" rel="noreferrer">
          <Code2 className="h-4 w-4" /> <span className="hidden sm:inline">Source code</span>
        </a>
      </header>

      <section className="mx-auto grid max-w-6xl items-center gap-10 px-5 pt-6 pb-14 lg:grid-cols-[1fr_1.05fr] lg:gap-14 lg:pt-14 lg:pb-20">
        <div>
          <h1 className="display text-[2.5rem] leading-[1.04] font-bold text-ink sm:text-[3.5rem]">Split a group trip fairly, even when people join late.</h1>
          <p className="mt-5 max-w-[34rem] text-lg leading-relaxed text-slate-600">
            Plan the route together, log costs as you go, and finish with the fewest payments needed to settle up.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <button className="btn-accent px-5 py-3 text-base" onClick={demo.launch} disabled={demo.busy}>
              {demo.busy && <Spinner />} Open the demo trip
            </button>
            <a href="#create" className="btn-outline px-5 py-3 text-base">
              Plan a new trip
            </a>
          </div>
          <div className="mt-3 max-w-md">
            <ErrorBox message={demo.error} />
          </div>
          <p className="mt-2 text-sm text-slate-500">The demo is a six-day Rajasthan trip with a friend who joins late. You get your own copy to edit.</p>
        </div>
        <SampleTicket />
      </section>

      <section className="border-t border-ink/10 bg-white">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-14 lg:grid-cols-[1.1fr_1fr] lg:gap-14">
        <form id="create" onSubmit={create} className="h-fit scroll-mt-6 rounded-[18px] bg-paper p-6 sm:p-7">
          <h2 className="display text-2xl font-bold">Plan a new trip</h2>
          <p className="mt-1 text-sm text-slate-500">You&apos;ll be the trip admin. You can invite people with a link once it&apos;s created.</p>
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
              {busy && <Spinner />} Create trip
            </button>
          </div>
        </form>

        <div className="lg:pt-2">
          <h2 className="display text-2xl font-bold">Already have a code?</h2>
          <form
            className="mt-3 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const c = joinCode.trim().toUpperCase().replace(/.*\/T\//i, "");
              if (c) router.push(`/t/${c}`);
            }}
          >
            <input
              className="input font-semibold tracking-[0.14em] uppercase placeholder:font-normal placeholder:tracking-normal placeholder:normal-case"
              placeholder="Code or invite link"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value)}
              aria-label="Join code"
            />
            <button className="btn-primary shrink-0" disabled={!joinCode.trim()}>
              Join trip
            </button>
          </form>

          {recent.length > 0 && (
            <div className="mt-6">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-600">
                <Clock3 className="h-4 w-4" /> Your trips on this device
              </h3>
              <div className="mt-2 flex flex-wrap gap-2">
                {recent.map((t) => (
                  <Link key={t.code} href={`/t/${t.code}`} className="chip chip-off">
                    {t.name} <span className="display-narrow text-xs tracking-wider text-slate-400">{t.code}</span>
                  </Link>
                ))}
              </div>
            </div>
          )}

          <h2 className="display mt-12 text-2xl font-bold">How the split stays fair</h2>
          <dl className="mt-5 grid gap-x-8 gap-y-5 sm:grid-cols-2">
            {fairness.map((f) => (
              <div key={f.title} className="border-l-2 border-accent-500 pl-4">
                <dt className="font-semibold">{f.title}</dt>
                <dd className="mt-1 text-sm leading-relaxed text-slate-600">{f.text}</dd>
              </div>
            ))}
          </dl>
        </div>
        </div>
      </section>
      <footer className="border-t border-ink/10 bg-white py-6 text-center text-sm text-slate-500">
        TripSplit, built for GDG IIT Patna and Hack2Skill PromptWars
      </footer>
    </main>
  );
}

function Logo() {
  return (
    <svg viewBox="0 0 36 36" className="h-9 w-9" aria-hidden>
      <rect width="36" height="36" rx="10" fill="#2d55b4" />
      <path d="M8 24 C14 24 13 12 19 12 S24 20 28 12" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="8" cy="24" r="3" fill="#f4a51c" />
      <circle cx="28" cy="12" r="3" fill="#fff" />
    </svg>
  );
}

const SAMPLE_STOPS = [
  { name: "Delhi", x: 30, y: 92 },
  { name: "Jaipur", x: 140, y: 52 },
  { name: "Ajmer", x: 236, y: 98 },
  { name: "Pushkar", x: 322, y: 60 },
  { name: "Udaipur", x: 440, y: 86 },
];

/** A sample trip drawn as a rail ticket: the route on the left, the settle-up on the tear-off stub. */
function SampleTicket() {
  const d = SAMPLE_STOPS.map((p, i) => {
    if (i === 0) return `M${p.x} ${p.y}`;
    const q = SAMPLE_STOPS[i - 1];
    const mx = (q.x + p.x) / 2;
    return `C${mx} ${q.y} ${mx} ${p.y} ${p.x} ${p.y}`;
  }).join(" ");
  const pays = [
    { from: "Karan", amount: "₹7,067" },
    { from: "Riya", amount: "₹4,317" },
    { from: "Neha", amount: "₹1,000" },
  ];
  return (
    <figure className="relative" aria-label="Example: a Rajasthan trip for four, settled in three payments">
      <div className="ticket ticket-print ticket-plain-mobile flex flex-col sm:flex-row sm:[--tear:calc(100%-150px)]">
        <div className="min-w-0 flex-1 p-5 sm:p-6">
          <p className="text-sm text-white/70">Rajasthan Trip, 2 to 7 Dec</p>
          <p className="display-wide mt-1 text-2xl font-bold text-white sm:text-3xl">Delhi to Udaipur</p>
          <svg viewBox="0 0 470 140" className="mt-3 w-full overflow-visible" aria-hidden>
            <path d={d} fill="none" stroke="rgb(255 255 255 / 0.18)" strokeWidth="3" strokeDasharray="2 7" strokeLinecap="round" />
            <path d={d} fill="none" stroke="#f4a51c" strokeWidth="3" strokeLinecap="round" className="route-draw" style={{ ["--len" as string]: 620 }} />
            {SAMPLE_STOPS.map((p, i) => (
              <g key={p.name}>
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={i === 0 || i === SAMPLE_STOPS.length - 1 ? 7 : 5}
                  fill={i === SAMPLE_STOPS.length - 1 ? "#f4a51c" : "#fff"}
                  stroke="#2d55b4"
                  strokeWidth="3"
                  className="stop-pop"
                  style={{ animationDelay: `${0.3 + i * 0.32}s` }}
                />
                <text x={p.x} y={p.y + (p.y < 75 ? -16 : 26)} textAnchor="middle" fill="white" fontSize="15" fontWeight="600">
                  {p.name}
                </text>
              </g>
            ))}
          </svg>
          <p className="mt-2 text-sm text-white/80">4 friends, 6 days, ₹40,200 spent. Neha joined on day 3.</p>
        </div>
        <div aria-hidden className="hidden sm:block ticket-perf my-4" />
        <div aria-hidden className="mx-4 border-t-[1.5px] border-dashed border-white/40 sm:hidden" />
        <div className="shrink-0 p-5 sm:w-[150px] sm:p-5">
          <p className="text-sm text-white/70">To settle</p>
          <ul className="mt-2 grid grid-cols-3 gap-3 sm:grid-cols-1">
            {pays.map((p) => (
              <li key={p.from}>
                <p className="text-sm text-white/85">{p.from} pays Aman</p>
                <p className="display text-lg font-bold text-white">{p.amount}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </figure>
  );
}
