"use client";

import { Clock, Lightbulb, Landmark, Sparkles, UtensilsCrossed } from "lucide-react";
import { useEffect, useState } from "react";
import { formatLocalDateTime } from "@/lib/format";
import type { Stop } from "@/lib/types";
import { useTrip } from "./TripApp";
import { MODE_META, Sheet, Spinner } from "./ui";

interface Suggestion {
  summary: string;
  places: string[];
  food: string[];
  tips: string[];
  travelToNext: string | null;
}

/** AI ideas for a stop (Gemini). Purely informational - never used for any money logic. */
export function SuggestionsSheet({ stop, onClose }: { stop: Stop; onClose: () => void }) {
  const { state } = useTrip();
  const idx = state.stops.findIndex((s) => s.id === stop.id);
  const next = state.stops[idx + 1];
  const [data, setData] = useState<Suggestion | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/suggest", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        place: stop.name,
        next: next?.name,
        mode: stop.modeToNext ? MODE_META[stop.modeToNext].label : undefined,
        when: formatLocalDateTime(stop.arriveAt),
      }),
    })
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (cancelled) return;
        if (!r.ok) setError(j.error ?? "Suggestions are unavailable right now.");
        else setData(j);
      })
      .catch(() => !cancelled && setError("You seem to be offline."));
    return () => {
      cancelled = true;
    };
  }, [stop.name, stop.modeToNext, stop.arriveAt, next?.name]);

  return (
    <Sheet open onClose={onClose} title={`Ideas for ${stop.name}`}>
      {!data && !error && (
        <div className="flex flex-col items-center gap-3 py-10 text-slate-500">
          <Spinner className="h-6 w-6 text-accent-500" />
          <p className="text-sm">Asking the AI travel guide...</p>
        </div>
      )}
      {error && (
        <div className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
          <p className="font-medium text-slate-800">No AI suggestions</p>
          <p className="mt-1">{error}</p>
        </div>
      )}
      {data && (
        <div className="grid gap-5">
          <p className="flex gap-2 text-slate-700">
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-accent-500" /> {data.summary}
          </p>
          <Section icon={Landmark} title="Places to visit" items={data.places} />
          <Section icon={UtensilsCrossed} title="Local food" items={data.food} />
          <Section icon={Lightbulb} title="Tips" items={data.tips} />
          {data.travelToNext && next && (
            <div className="rounded-xl bg-brand-50 p-3 text-sm text-brand-900">
              <p className="flex items-center gap-2 font-semibold">
                <Clock className="h-4 w-4" /> Getting to {next.name}
              </p>
              <p className="mt-1">{data.travelToNext}</p>
            </div>
          )}
          <p className="text-xs text-slate-500">AI-generated suggestions - double-check timings and opening hours.</p>
        </div>
      )}
    </Sheet>
  );
}

function Section({ icon: Icon, title, items }: { icon: typeof Clock; title: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div>
      <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-800">
        <Icon className="h-4 w-4 text-brand-600" /> {title}
      </h3>
      <ul className="space-y-1.5 text-sm text-slate-600">
        {items.map((x, i) => (
          <li key={i} className="flex gap-2">
            <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-300" /> {x}
          </li>
        ))}
      </ul>
    </div>
  );
}
