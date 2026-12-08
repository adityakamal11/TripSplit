"use client";

import { ChevronDown, ChevronUp, Clock, Flag, Map as MapIcon, MapPin, Pencil, Plus, Sparkles, StickyNote, Trash2 } from "lucide-react";
import dynamic from "next/dynamic";
import { useState } from "react";
import { formatDuration, formatLocalDateTime } from "@/lib/format";
import { TRAVEL_MODES, type Stop, type TravelMode } from "@/lib/types";
import { SuggestionsSheet } from "./Suggestions";
import { useTrip } from "./TripApp";
import { cx, ErrorBox, Field, MODE_META, Sheet, Spinner } from "./ui";

const RouteMap = dynamic(() => import("./RouteMap"), {
  ssr: false,
  loading: () => <div className="skeleton h-72 w-full" />,
});

export function RouteTab() {
  const { state, act, closed } = useTrip();
  const { stops } = state;
  const [editing, setEditing] = useState<{ stop: Stop | null; afterId: string | null } | null>(null);
  const [ideas, setIdeas] = useState<Stop | null>(null);
  const [showMap, setShowMap] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const hasCoords = stops.filter((s) => s.lat != null).length >= 2;

  const move = async (idx: number, dir: -1 | 1) => {
    const order = stops.map((s) => s.id);
    const j = idx + dir;
    if (j < 0 || j >= order.length) return;
    [order[idx], order[j]] = [order[j], order[idx]];
    setBusyId(stops[idx].id);
    await act("/stops/reorder", "POST", { order }, "Route reordered");
    setBusyId(null);
  };
  const setMode = (s: Stop, mode: TravelMode) => act(`/stops/${s.id}`, "PATCH", { modeToNext: mode, version: s.version }, "Travel mode updated");
  const remove = async (s: Stop) => {
    if (!confirm(`Remove ${s.name} from the route?`)) return;
    setBusyId(s.id);
    await act(`/stops/${s.id}`, "DELETE", undefined, `${s.name} removed`);
    setBusyId(null);
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_1.1fr] lg:items-start">
      <div className="lg:sticky lg:top-4 lg:order-2">
        <div className="card overflow-hidden">
          <button className="flex w-full items-center justify-between px-4 py-3 text-sm font-semibold" onClick={() => setShowMap((v) => !v)}>
            <span className="flex items-center gap-2">
              <MapIcon className="h-4 w-4 text-brand-600" /> Route map
            </span>
            <ChevronDown className={cx("h-4 w-4 transition", showMap && "rotate-180")} />
          </button>
          {showMap &&
            (hasCoords ? (
              <RouteMap stops={stops} />
            ) : (
              <p className="px-4 pb-4 text-sm text-slate-500">
                The map appears once at least two stops are found on the map. Try a well-known place name, e.g. “Jaipur”.
              </p>
            ))}
        </div>
      </div>

      <div className="lg:order-1">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="font-semibold">Itinerary</h2>
            <p className="text-xs text-slate-500">{stops.length} stops · shared with everyone on the trip</p>
          </div>
          {!closed && (
            <button className="btn-outline h-9 px-3" onClick={() => setEditing({ stop: null, afterId: stops[stops.length - 2]?.id ?? null })}>
              <Plus className="h-4 w-4" /> Add stop
            </button>
          )}
        </div>

        <ol>
          {stops.map((s, i) => {
            const isFirst = i === 0;
            const isLast = i === stops.length - 1;
            const dur = formatDuration(s.arriveAt, s.departAt);
            return (
              <li key={s.id}>
                <div className={cx("card relative p-4 transition", busyId === s.id && "opacity-60")}>
                  <div className="flex items-start gap-3">
                    <span
                      className={cx(
                        "flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold",
                        isFirst || isLast ? "bg-brand-600 text-white" : "bg-brand-50 text-brand-700",
                      )}
                    >
                      {isFirst ? <MapPin className="h-4 w-4" /> : isLast ? <Flag className="h-4 w-4" /> : i}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <h3 className="truncate font-semibold">{s.name}</h3>
                        <span className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                          {isFirst ? "Origin" : isLast ? "Destination" : `Stop ${i}`}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                        {s.arriveAt && <span>Arrive {formatLocalDateTime(s.arriveAt)}</span>}
                        {s.departAt && <span>Leave {formatLocalDateTime(s.departAt)}</span>}
                        {dur && (
                          <span className="flex items-center gap-1 font-medium text-slate-600">
                            <Clock className="h-3 w-3" /> {dur} stay
                          </span>
                        )}
                        {!s.arriveAt && !s.departAt && <span>No times set</span>}
                      </div>
                      {s.notes && (
                        <p className="mt-2 flex gap-1.5 text-sm text-slate-600">
                          <StickyNote className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" /> {s.notes}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-1 border-t border-slate-100 pt-2">
                    <button className="btn-ghost h-8 px-2.5 text-xs text-accent-600" onClick={() => setIdeas(s)}>
                      <Sparkles className="h-3.5 w-3.5" /> Ideas
                    </button>
                    {!closed && (
                      <>
                        <button className="btn-ghost h-8 px-2.5 text-xs" onClick={() => setEditing({ stop: s, afterId: null })}>
                          <Pencil className="h-3.5 w-3.5" /> Edit
                        </button>
                        <span className="flex-1" />
                        <button className="btn-ghost h-8 w-8 !p-0" disabled={isFirst || !!busyId} onClick={() => move(i, -1)} aria-label={`Move ${s.name} up`}>
                          <ChevronUp className="h-4 w-4" />
                        </button>
                        <button className="btn-ghost h-8 w-8 !p-0" disabled={isLast || !!busyId} onClick={() => move(i, 1)} aria-label={`Move ${s.name} down`}>
                          <ChevronDown className="h-4 w-4" />
                        </button>
                        <button
                          className="btn-ghost h-8 w-8 !p-0 text-rose-600"
                          disabled={stops.length <= 2 || !!busyId}
                          onClick={() => remove(s)}
                          aria-label={`Remove ${s.name}`}
                          title={stops.length <= 2 ? "A route needs at least an origin and a destination" : "Remove stop"}
                        >
                          {busyId === s.id ? <Spinner /> : <Trash2 className="h-4 w-4" />}
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {!isLast && (
                  <Leg
                    stop={s}
                    next={stops[i + 1]}
                    onMode={(m) => setMode(s, m)}
                    onInsert={() => setEditing({ stop: null, afterId: s.id })}
                    disabled={closed}
                  />
                )}
              </li>
            );
          })}
        </ol>
      </div>

      {editing && <StopSheet stop={editing.stop} afterId={editing.afterId} onClose={() => setEditing(null)} />}
      {ideas && <SuggestionsSheet stop={ideas} onClose={() => setIdeas(null)} />}
    </div>
  );
}

function Leg({ stop, next, onMode, onInsert, disabled }: { stop: Stop; next: Stop; onMode: (m: TravelMode) => void; onInsert: () => void; disabled: boolean }) {
  const mode = stop.modeToNext ?? "car";
  const M = MODE_META[mode];
  const travel = formatDuration(stop.departAt, next.arriveAt);
  return (
    <div className="relative flex items-center gap-3 py-2 pl-7">
      <span className="absolute top-0 bottom-0 left-[31px] w-0.5 border-l-2 border-dashed border-slate-300" />
      <span className="relative z-10 flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-sm">
        <M.icon className="h-4 w-4" />
      </span>
      <label className="sr-only" htmlFor={`mode-${stop.id}`}>
        Travel mode from {stop.name} to {next.name}
      </label>
      <select
        id={`mode-${stop.id}`}
        className="rounded-lg border border-slate-200 bg-white py-1 pr-7 pl-2 text-sm font-medium text-slate-700 disabled:opacity-70"
        value={mode}
        disabled={disabled}
        onChange={(e) => onMode(e.target.value as TravelMode)}
      >
        {TRAVEL_MODES.map((m) => (
          <option key={m} value={m}>
            {MODE_META[m].label}
          </option>
        ))}
      </select>
      {travel && <span className="text-xs text-slate-500">{travel}</span>}
      {!disabled && (
        <button className="ml-auto flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-brand-600 hover:bg-brand-50" onClick={onInsert}>
          <Plus className="h-3.5 w-3.5" /> Stop here
        </button>
      )}
    </div>
  );
}

function StopSheet({ stop, afterId, onClose }: { stop: Stop | null; afterId: string | null; onClose: () => void }) {
  const { state, act } = useTrip();
  const [name, setName] = useState(stop?.name ?? "");
  const [arriveAt, setArriveAt] = useState(stop?.arriveAt ?? "");
  const [departAt, setDepartAt] = useState(stop?.departAt ?? "");
  const [notes, setNotes] = useState(stop?.notes ?? "");
  const [position, setPosition] = useState<string>(afterId ?? "__start");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dur = formatDuration(arriveAt || null, departAt || null);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) return setError("Give the stop a name.");
    if (arriveAt && departAt && departAt < arriveAt) return setError("Departure can't be before arrival.");
    setBusy(true);
    const body = { name, arriveAt: arriveAt || null, departAt: departAt || null, notes };
    const res = stop
      ? await act(`/stops/${stop.id}`, "PATCH", { ...body, version: stop.version }, "Stop updated")
      : await act("/stops", "POST", { ...body, afterId: position === "__start" ? null : position }, `${name} added to the route`);
    setBusy(false);
    if (res) onClose();
  };

  return (
    <Sheet open onClose={onClose} title={stop ? `Edit ${stop.name}` : "Add a stop"}>
      <form onSubmit={save} className="grid gap-4">
        <Field label="Place">
          <input className="input" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Ajmer" required />
        </Field>
        {!stop && (
          <Field label="Position in route">
            <select className="input" value={position} onChange={(e) => setPosition(e.target.value)}>
              <option value="__start">At the start (new origin)</option>
              {state.stops.map((s, i) => (
                <option key={s.id} value={s.id}>
                  {i === state.stops.length - 1 ? `After ${s.name} (new destination)` : `Between ${s.name} and ${state.stops[i + 1].name}`}
                </option>
              ))}
            </select>
          </Field>
        )}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Arrival">
            <input className="input" type="datetime-local" value={arriveAt} onChange={(e) => setArriveAt(e.target.value)} />
          </Field>
          <Field label="Departure">
            <input className="input" type="datetime-local" value={departAt} min={arriveAt || undefined} onChange={(e) => setDepartAt(e.target.value)} />
          </Field>
        </div>
        {dur && <p className="-mt-2 text-xs text-slate-500">Duration of stay: {dur}</p>}
        <Field label="Notes">
          <textarea
            className="input min-h-20"
            maxLength={1000}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Hotel, things to do, meeting point..."
          />
        </Field>
        <ErrorBox message={error} />
        <button className="btn-primary py-3" disabled={busy}>
          {busy && <Spinner />} {stop ? "Save stop" : "Add stop"}
        </button>
      </form>
    </Sheet>
  );
}
