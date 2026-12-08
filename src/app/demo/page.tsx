"use client";

import { Check, Footprints, MapPinned, Scale, Users, Wallet } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useDemoLauncher } from "@/components/Home";
import { ErrorBox, Spinner, cx } from "@/components/ui";

const ROUTE = ["Delhi", "Jaipur", "Ajmer", "Pushkar", "Udaipur"];
const INSIDE = [
  { icon: Users, text: "4 friends, Neha joins on Day 4" },
  { icon: MapPinned, text: "5 stops, with Ajmer added mid-trip" },
  { icon: Wallet, text: "12 expenses, including fixed hotel costs" },
];

// Direct link for evaluators: /demo creates a fresh pre-filled trip and opens it as the admin.
export default function DemoPage() {
  const { launch, busy, error } = useDemoLauncher();
  const started = useRef(false);
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    launch();
  }, [launch]);

  // Light the route up stop by stop while we wait, and reassure on a slow cold start.
  useEffect(() => {
    if (error) return;
    const id = setInterval(() => setElapsed((e) => e + 1), 400);
    return () => clearInterval(id);
  }, [error]);
  const lit = error ? 0 : Math.min(ROUTE.length, 1 + elapsed);
  const created = busy === "opening";

  return (
    <main id="main" className="flex min-h-dvh flex-col items-center justify-center p-5">
      <Link href="/" className="mb-6 flex items-center gap-2 text-lg font-bold text-brand-900">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-white">
          <Scale className="h-5 w-5" />
        </span>
        TripSplit
      </Link>

      <div className="card w-full max-w-md p-6 animate-fade" aria-live="polite" aria-busy={!error}>
        {error ? (
          <div className="space-y-4 text-center">
            <h1 className="text-lg font-bold text-brand-900">We couldn&apos;t set up the demo</h1>
            <ErrorBox message={error} />
            <a className="btn-primary w-full" href="/demo">
              Try again
            </a>
          </div>
        ) : (
          <>
            <p className="label">Demo trip</p>
            <h1 className="text-xl font-bold text-brand-900">Setting up your Rajasthan trip</h1>
            <p className="mt-1 text-sm text-slate-600">You get your own copy, so feel free to add, edit and close it.</p>

            <ol className="mt-6 flex items-start justify-between" aria-label="Route">
              {ROUTE.map((stop, i) => (
                <li key={stop} className="relative flex flex-1 flex-col items-center">
                  {i > 0 && (
                    <span
                      aria-hidden
                      className={cx(
                        "absolute top-2 right-1/2 h-0.5 w-full -translate-y-1/2 transition-colors duration-500",
                        i < lit ? "bg-brand-500" : "bg-slate-200",
                      )}
                    />
                  )}
                  <span
                    className={cx(
                      "relative z-10 h-4 w-4 rounded-full border-2 transition-colors duration-500",
                      i < lit ? "border-brand-600 bg-brand-600" : "border-slate-300 bg-white",
                    )}
                  />
                  <span className={cx("mt-2 text-xs font-medium transition-colors", i < lit ? "text-slate-800" : "text-slate-500")}>{stop}</span>
                </li>
              ))}
            </ol>

            <ul className="mt-6 space-y-2.5">
              {INSIDE.map(({ icon: Icon, text }) => (
                <li key={text} className="flex items-center gap-3 text-sm text-slate-700">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                    <Icon className="h-4 w-4" />
                  </span>
                  {text}
                </li>
              ))}
            </ul>

            <div className="mt-6 space-y-2 border-t border-slate-100 pt-4 text-sm">
              <Step done={created} label="Creating your copy of the trip" />
              <Step done={false} active={created} label="Opening the trip" />
            </div>

            {elapsed >= 12 && !created && (
              <p className="mt-4 flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-500">
                <Footprints className="h-3.5 w-3.5 shrink-0" />
                The server is waking up after a quiet spell. This only takes a few seconds.
              </p>
            )}
          </>
        )}
      </div>
    </main>
  );
}

function Step({ done, active = !done, label }: { done: boolean; active?: boolean; label: string }) {
  return (
    <div className={cx("flex items-center gap-2.5", done ? "text-slate-700" : active ? "text-slate-900" : "text-slate-500")}>
      {done ? (
        <span className="flex h-4 w-4 items-center justify-center rounded-full bg-pos text-white">
          <Check className="h-3 w-3" strokeWidth={3} />
        </span>
      ) : active ? (
        <Spinner className="h-4 w-4 text-brand-600" />
      ) : (
        <span className="h-4 w-4 rounded-full border-2 border-slate-200" />
      )}
      {label}
    </div>
  );
}
