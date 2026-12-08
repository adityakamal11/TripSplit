"use client";

import { Copy, Crown, DoorOpen, IndianRupee, Link2, LogIn, MessageCircle, Settings, Share2, Trash2, UserPlus, UserRound } from "lucide-react";
import { useState } from "react";
import { setToken } from "@/lib/client";
import { CURRENCIES, formatDay, minorToInput, parseAmount } from "@/lib/format";
import { dayOf, sortMembers } from "@/lib/money";
import type { Member } from "@/lib/types";
import { isValidUpiId, upiSupported } from "@/lib/upi";
import { useTrip } from "./TripApp";
import { Avatar, cx, ErrorBox, Field, Sheet, Spinner, useToast } from "./ui";

function localNow() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
/** ISO timestamp -> value for <input type="datetime-local"> in the browser's zone. */
function toLocalInput(iso: string) {
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export function PeopleTab() {
  const { state, me, isAdmin, closed, refresh } = useTrip();
  const { trip } = state;
  const toast = useToast();
  const [editing, setEditing] = useState<Member | null>(null);
  const [adding, setAdding] = useState(false);
  const [settings, setSettings] = useState(false);
  const url = typeof window !== "undefined" ? `${window.location.origin}/t/${trip.code}` : "";
  const invite = `Join our trip "${trip.name}" on TripSplit: ${url} (code ${trip.code})`;
  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast(`${what} copied`);
    } catch {
      toast("Couldn't copy - select and copy it manually.", "error");
    }
  };
  const members = sortMembers(state.members);

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_1.2fr] lg:items-start">
      <section className="card p-5">
        <h2 className="flex items-center gap-2 font-semibold">
          <Link2 className="h-4 w-4 text-brand-600" /> Invite people
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          Anyone with the link or code can join, even mid-trip. Their join time is recorded so they aren&apos;t charged for earlier expenses.
        </p>
        <div className="mt-4 flex items-center justify-between rounded-2xl bg-brand-50 px-4 py-3">
          <span className="text-xs font-semibold text-brand-700 uppercase">Join code</span>
          <span className="font-mono text-2xl font-bold tracking-[0.25em] text-brand-900">{trip.code}</span>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2">
          <button className="btn-outline px-2" onClick={() => copy(url, "Link")}>
            <Copy className="h-4 w-4" /> Link
          </button>
          <a className="btn-outline px-2" href={`https://wa.me/?text=${encodeURIComponent(invite)}`} target="_blank" rel="noreferrer">
            <MessageCircle className="h-4 w-4" /> WhatsApp
          </a>
          <button
            className="btn-outline px-2"
            onClick={() => (navigator.share ? navigator.share({ title: trip.name, text: invite, url }).catch(() => {}) : copy(invite, "Invite"))}
          >
            <Share2 className="h-4 w-4" /> Share
          </button>
        </div>
        {isAdmin && !closed && (
          <button className="btn-ghost mt-3 w-full text-brand-700" onClick={() => setAdding(true)}>
            <UserPlus className="h-4 w-4" /> Add someone without the app
          </button>
        )}
        {isAdmin && (
          <button className="btn-ghost mt-1 w-full" onClick={() => setSettings(true)}>
            <Settings className="h-4 w-4" /> Trip settings
          </button>
        )}
      </section>

      <section className="card overflow-hidden">
        <h2 className="border-b border-slate-100 px-5 py-4 font-semibold">
          {members.length} {members.length === 1 ? "person" : "people"} on this trip
        </h2>
        <ul className="divide-y divide-slate-100">
          {members.map((m) => {
            // After the trip is closed people can still add a UPI ID, so the sheet stays available.
            const canManage = isAdmin || m.id === me.id;
            return (
              <li key={m.id} className="flex items-center gap-3 px-5 py-3">
                <Avatar name={m.name} color={m.color} size={38} dim={!!m.leftAt} />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 font-medium">
                    <span className="truncate">{m.name}</span>
                    {m.id === me.id && <span className="text-sm text-slate-400">(you)</span>}
                    {m.role === "admin" && (
                      <span className="badge bg-amber-50 text-amber-700">
                        <Crown className="h-3 w-3" /> Admin
                      </span>
                    )}
                    {m.leftAt && <span className="badge bg-slate-100 text-slate-500">Left</span>}
                  </p>
                  <p className="text-xs text-slate-500">
                    Joined {formatDay(dayOf(m.joinedAt, trip.timezone), true)}
                    {m.leftAt && ` · left ${formatDay(dayOf(m.leftAt, trip.timezone), true)}`}
                  </p>
                  {upiSupported(trip.currency) && m.upiId && (
                    <button
                      className="mt-0.5 flex max-w-full items-center gap-1 text-xs text-slate-500 hover:text-brand-700"
                      title="Copy UPI ID"
                      onClick={() => copy(m.upiId!, "UPI ID")}
                    >
                      <IndianRupee className="h-3 w-3 shrink-0" /> <span className="truncate font-mono">{m.upiId}</span>
                    </button>
                  )}
                </div>
                {canManage && (!closed || upiSupported(trip.currency)) && (
                  <button className="btn-ghost h-9 px-3 text-sm" onClick={() => setEditing(m)}>
                    {closed ? "UPI ID" : "Manage"}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
        {trip.isDemo && state.demoTokens && (
          <div className="border-t border-slate-100 bg-accent-50/50 px-5 py-4">
            <p className="text-sm font-semibold text-slate-700">Demo: view the trip as someone else</p>
            <p className="text-xs text-slate-500">Try it as Neha (late joiner) or as a non-admin member.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {members
                .filter((m) => m.id !== me.id)
                .map((m) => (
                  <button
                    key={m.id}
                    className="chip chip-off"
                    onClick={async () => {
                      setToken(trip.code, state.demoTokens![m.id]);
                      await refresh();
                      toast(`You are now viewing as ${m.name}`, "info");
                    }}
                  >
                    <LogIn className="h-3.5 w-3.5" /> {m.name}
                  </button>
                ))}
            </div>
          </div>
        )}
      </section>

      {editing && <MemberSheet member={editing} onClose={() => setEditing(null)} />}
      {adding && <AddMemberSheet onClose={() => setAdding(false)} />}
      {settings && <SettingsSheet onClose={() => setSettings(false)} />}
    </div>
  );
}

function MemberSheet({ member, onClose }: { member: Member; onClose: () => void }) {
  const { state, me, isAdmin, act, closed } = useTrip();
  const isSelf = member.id === me.id;
  const showUpi = upiSupported(state.trip.currency);
  const [upiId, setUpiId] = useState(member.upiId ?? "");
  const upiChanged = upiId.trim().toLowerCase() !== (member.upiId ?? "");
  const upiOk = !upiId.trim() || isValidUpiId(upiId);
  const [name, setName] = useState(member.name);
  const [joinedAt, setJoinedAt] = useState(toLocalInput(member.joinedAt));
  const [leftAt, setLeftAt] = useState(member.leftAt ? toLocalInput(member.leftAt) : localNow());
  const [busy, setBusy] = useState(false);

  const run = async (body: Record<string, unknown>, msg: string, close = true) => {
    setBusy(true);
    const res = await act(`/members/${member.id}`, "PATCH", body, msg);
    setBusy(false);
    if (res && close) onClose();
  };

  return (
    <Sheet open onClose={onClose} title={isSelf ? "You" : member.name}>
      <div className="grid gap-5">
        {showUpi && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              run({ upiId: upiId.trim() || null }, upiId.trim() ? "UPI ID saved" : "UPI ID removed");
            }}
          >
            <Field
              label="UPI ID"
              hint={upiOk ? "Optional. Lets others pay with one tap from the Settle tab." : undefined}
            >
              <div className="flex gap-2">
                <input
                  className={cx("input font-mono", !upiOk && "border-rose-400")}
                  placeholder="name@bank"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  maxLength={100}
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                />
                <button className="btn-outline shrink-0" disabled={busy || !upiChanged || !upiOk}>
                  Save
                </button>
              </div>
              {!upiOk && <span className="mt-1 block text-xs text-rose-600">That doesn&apos;t look right. A UPI ID looks like name@bank, e.g. riya@okaxis.</span>}
            </Field>
          </form>
        )}
        {closed ? (
          <p className="text-sm text-slate-500">The trip is closed, so only the UPI ID can be changed. The admin can reopen it from the Settle tab.</p>
        ) : (
          <>
            <form
              className="flex items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                run({ name }, "Name updated");
              }}
            >
              <Field label="Name">
                <input className="input" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
              </Field>
              <button className="btn-outline shrink-0" disabled={busy || !name.trim() || name === member.name}>
                Save
              </button>
            </form>

            {isAdmin && (
              <div className="grid gap-2">
                <Field label="Joined the trip at" hint="Expenses before this day don't include them by default.">
                  <div className="flex gap-2">
                    <input className="input" type="datetime-local" value={joinedAt} onChange={(e) => setJoinedAt(e.target.value)} />
                    <button
                      className="btn-outline shrink-0"
                      disabled={busy || !joinedAt}
                      onClick={() => run({ joinedAt: new Date(joinedAt).toISOString() }, "Join date updated")}
                    >
                      Save
                    </button>
                  </div>
                </Field>
              </div>
            )}

            <div className="rounded-2xl border border-slate-200 p-4">
              <h3 className="flex items-center gap-2 font-semibold">
                <DoorOpen className="h-4 w-4 text-slate-500" /> {member.leftAt ? "Left the trip" : "Leaving early?"}
              </h3>
              {member.leftAt ? (
                <>
                  <p className="mt-1 text-sm text-slate-500">
                    {isSelf ? "You are" : `${member.name} is`} not charged for expenses dated after the day they left.
                  </p>
                  <button className="btn-outline mt-3" disabled={busy} onClick={() => run({ leftAt: null }, `${member.name} is back on the trip`)}>
                    Mark as back on the trip
                  </button>
                </>
              ) : (
                <>
                  <p className="mt-1 text-sm text-slate-500">They won&apos;t be charged for expenses dated after this day. Earlier expenses still count.</p>
                  <div className="mt-3 flex gap-2">
                    <input className="input" type="datetime-local" value={leftAt} onChange={(e) => setLeftAt(e.target.value)} aria-label="Left at" />
                    <button
                      className="btn-primary shrink-0"
                      disabled={busy || !leftAt}
                      onClick={() => run({ leftAt: new Date(leftAt).toISOString() }, `${member.name} marked as left`)}
                    >
                      Mark as left
                    </button>
                  </div>
                </>
              )}
            </div>

            {isAdmin && !isSelf && (
              <div className="flex flex-wrap gap-2">
                <button
                  className="btn-outline"
                  disabled={busy}
                  onClick={() =>
                    run(
                      { role: member.role === "admin" ? "member" : "admin" },
                      member.role === "admin" ? "Admin role removed" : `${member.name} is now an admin`,
                    )
                  }
                >
                  <Crown className="h-4 w-4" /> {member.role === "admin" ? "Remove admin role" : "Make admin"}
                </button>
                <button
                  className="btn-ghost text-rose-600"
                  disabled={busy}
                  onClick={async () => {
                    if (!confirm(`Remove ${member.name} from the trip? This only works if they're not part of any expense.`)) return;
                    setBusy(true);
                    const res = await act(`/members/${member.id}`, "DELETE", undefined, `${member.name} removed`);
                    setBusy(false);
                    if (res) onClose();
                  }}
                >
                  <Trash2 className="h-4 w-4" /> Remove
                </button>
              </div>
            )}
          </>
        )}
        {busy && <Spinner className="mx-auto h-5 w-5 text-brand-600" />}
      </div>
    </Sheet>
  );
}

function AddMemberSheet({ onClose }: { onClose: () => void }) {
  const { act } = useTrip();
  const [name, setName] = useState("");
  const [joinedAt, setJoinedAt] = useState(localNow());
  const [busy, setBusy] = useState(false);
  return (
    <Sheet open onClose={onClose} title="Add a person">
      <form
        className="grid gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          const res = await act("/members", "POST", { name, joinedAt: new Date(joinedAt).toISOString() }, `${name} added`);
          setBusy(false);
          if (res) onClose();
        }}
      >
        <p className="text-sm text-slate-500">For friends who don&apos;t use the app. You can record expenses on their behalf.</p>
        <Field label="Name">
          <input className="input" required maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Joined the trip at">
          <input className="input" type="datetime-local" required value={joinedAt} onChange={(e) => setJoinedAt(e.target.value)} />
        </Field>
        <button className="btn-primary py-3" disabled={busy || !name.trim()}>
          {busy ? <Spinner /> : <UserRound className="h-4 w-4" />} Add person
        </button>
      </form>
    </Sheet>
  );
}

function SettingsSheet({ onClose }: { onClose: () => void }) {
  const { state, act, closed } = useTrip();
  const { trip } = state;
  const [form, setForm] = useState({
    name: trip.name,
    startDate: trip.startDate,
    endDate: trip.endDate,
    currency: trip.currency,
    budget: trip.budget ? minorToInput(trip.budget) : "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));
  return (
    <Sheet open onClose={onClose} title="Trip settings">
      <form
        className="grid gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          const budget = form.budget ? parseAmount(form.budget) : null;
          if (form.budget && !budget) return setError("Budget must be a number.");
          setBusy(true);
          const res = await act("", "PATCH", { ...form, budget }, "Settings saved");
          setBusy(false);
          if (res) onClose();
        }}
      >
        <fieldset disabled={closed} className="grid gap-4">
          <Field label="Trip name">
            <input className="input" required value={form.name} onChange={set("name")} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Start date">
              <input className="input" type="date" value={form.startDate} onChange={set("startDate")} />
            </Field>
            <Field label="End date">
              <input className="input" type="date" value={form.endDate} min={form.startDate} onChange={set("endDate")} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Base currency" hint="Changing it doesn't convert existing amounts.">
              <select className="input" value={form.currency} onChange={set("currency")}>
                {CURRENCIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </Field>
            <Field label="Budget">
              <input className="input" inputMode="decimal" placeholder="none" value={form.budget} onChange={set("budget")} />
            </Field>
          </div>
        </fieldset>
        <ErrorBox message={error} />
        <button className={cx("btn-primary py-3", closed && "hidden")} disabled={busy}>
          {busy && <Spinner />} Save settings
        </button>
        {closed && <p className="text-sm text-slate-500">Reopen the trip from the Settle tab to change settings.</p>}
      </form>
    </Sheet>
  );
}
