// Business operations on trips. Every mutation:
//  1. runs in a transaction that locks the trip row (`for update`), so concurrent writes to the
//     same trip are serialised and never interleave (no lost updates, consistent stop ordering);
//  2. uses optimistic versioning for edits of existing rows (stale edits get a 409, not a silent overwrite);
//  3. bumps trips.version so other clients' polling picks the change up.

import { customAlphabet } from "nanoid";
import { formatMoney } from "@/lib/format";
import { convertMinor, convertShares, isCurrencyCode, normalizeRate } from "@/lib/fx";
import { validateExpense } from "@/lib/money";
import { parseUpiId } from "@/lib/upi";
import {
  CATEGORIES,
  TRAVEL_MODES,
  type Activity,
  type Expense,
  type ExpenseFx,
  type Member,
  type Participant,
  type Stop,
  type Trip,
  type TripState,
} from "@/lib/types";
import { getDb, type Queryable } from "./db";
import { geocode } from "./geo";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

const makeCode = customAlphabet("ABCDEFGHJKLMNPQRSTUVWXYZ23456789", 6);
const makeToken = customAlphabet("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789", 32);

export const MEMBER_COLORS = ["#6366f1", "#f97316", "#10b981", "#ec4899", "#0ea5e9", "#eab308", "#8b5cf6", "#14b8a6", "#ef4444", "#84cc16"];

// ---------- row mappers ----------

type Row = Record<string, unknown>;
const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : v == null ? null : new Date(String(v)).toISOString());

function mapTrip(r: Row): Trip {
  return {
    id: r.id as string,
    code: r.code as string,
    name: r.name as string,
    origin: r.origin as string,
    destination: r.destination as string,
    startDate: r.start_date as string,
    endDate: r.end_date as string,
    currency: r.currency as string,
    timezone: r.timezone as string,
    status: r.status as Trip["status"],
    isDemo: Boolean(r.is_demo),
    closedAt: iso(r.closed_at),
    version: Number(r.version),
    createdAt: iso(r.created_at)!,
    budget: r.budget == null ? null : Number(r.budget),
  };
}
function mapMember(r: Row): Member {
  return {
    id: r.id as string,
    name: r.name as string,
    role: r.role as Member["role"],
    color: r.color as string,
    joinedAt: iso(r.joined_at)!,
    leftAt: iso(r.left_at),
    upiId: (r.upi_id as string | null) ?? null,
    createdAt: iso(r.created_at)!,
  };
}
function mapStop(r: Row): Stop {
  return {
    id: r.id as string,
    name: r.name as string,
    position: Number(r.position),
    arriveAt: (r.arrive_at as string) ?? null,
    departAt: (r.depart_at as string) ?? null,
    notes: (r.notes as string) ?? "",
    modeToNext: (r.mode_to_next as Stop["modeToNext"]) ?? null,
    lat: r.lat == null ? null : Number(r.lat),
    lng: r.lng == null ? null : Number(r.lng),
    version: Number(r.version),
    updatedAt: iso(r.updated_at)!,
  };
}
function mapExpense(r: Row): Expense {
  const parts = typeof r.participants === "string" ? JSON.parse(r.participants) : r.participants;
  return {
    id: r.id as string,
    title: r.title as string,
    amount: Number(r.amount),
    category: r.category as Expense["category"],
    spentOn: r.spent_on as string,
    paidBy: r.paid_by as string,
    splitType: r.split_type as Expense["splitType"],
    participants: (parts as Participant[]).map((p) => ({ memberId: p.memberId, amount: p.amount ?? null })),
    fx: r.fx ? ((typeof r.fx === "string" ? JSON.parse(r.fx) : r.fx) as ExpenseFx) : null,
    kind: r.kind as Expense["kind"],
    isPlanned: Boolean(r.is_planned),
    notes: (r.notes as string) ?? "",
    createdBy: (r.created_by as string) ?? null,
    createdAt: iso(r.created_at)!,
    version: Number(r.version),
  };
}

// ---------- input helpers ----------

const str = (v: unknown, field: string, max = 120, required = true): string => {
  const s = typeof v === "string" ? v.trim() : "";
  if (required && !s) throw new ApiError(400, `${field} is required.`);
  if (s.length > max) throw new ApiError(400, `${field} is too long (max ${max} characters).`);
  return s;
};
const dateStr = (v: unknown, field: string): string => {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) {
    throw new ApiError(400, `${field} must be a valid date.`);
  }
  return v;
};
const localDateTime = (v: unknown, field: string): string | null => {
  if (v == null || v === "") return null;
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) throw new ApiError(400, `${field} must be a date and time.`);
  return v;
};
const timestamp = (v: unknown, field: string): string => {
  if (typeof v !== "string" || Number.isNaN(Date.parse(v))) throw new ApiError(400, `${field} must be a valid date/time.`);
  return new Date(v).toISOString();
};
const mode = (v: unknown) => {
  if (v == null || v === "") return null;
  if (!TRAVEL_MODES.includes(v as never)) throw new ApiError(400, "Unknown travel mode.");
  return v as string;
};
function validTimezone(tz: unknown): string {
  if (typeof tz === "string") {
    try {
      new Intl.DateTimeFormat("en", { timeZone: tz });
      return tz;
    } catch {}
  }
  return "Asia/Kolkata";
}

// ---------- context ----------

interface Ctx {
  q: Queryable;
  trip: Trip;
  members: Member[];
  me: Member | null;
}

async function loadCtx(q: Queryable, code: string, token: string | null, lock: boolean): Promise<Ctx> {
  const rows = await q.query(`select * from trips where code = $1 ${lock ? "for update" : ""}`, [code.toUpperCase()]);
  if (!rows.length) throw new ApiError(404, "Trip not found. Check the link or join code.");
  const trip = mapTrip(rows[0]);
  const mrows = await q.query("select * from members where trip_id = $1 order by joined_at, id", [trip.id]);
  const members = mrows.map(mapMember);
  let me: Member | null = null;
  if (token) {
    const mine = mrows.find((r) => r.token === token);
    if (mine) me = mapMember(mine);
  }
  return { q, trip, members, me };
}

function requireMember(ctx: Ctx): Member {
  if (!ctx.me) throw new ApiError(401, "Join this trip first.");
  return ctx.me;
}
function requireAdmin(ctx: Ctx): Member {
  const me = requireMember(ctx);
  if (me.role !== "admin") throw new ApiError(403, "Only the trip admin can do that.");
  return me;
}
function requireOpen(ctx: Ctx) {
  if (ctx.trip.status === "closed") throw new ApiError(409, "This trip is closed. The admin can reopen it to make changes.");
}

async function bump(ctx: Ctx, message: string | null) {
  await ctx.q.query("update trips set version = version + 1, updated_at = now() where id = $1", [ctx.trip.id]);
  if (message) {
    await ctx.q.query("insert into activity (trip_id, member_id, message) values ($1, $2, $3)", [ctx.trip.id, ctx.me?.id ?? null, message]);
  }
}

async function mutate<T>(code: string, token: string | null, fn: (ctx: Ctx) => Promise<T>): Promise<T> {
  const db = await getDb();
  return db.tx(async (q) => fn(await loadCtx(q, code, token, true)));
}

// ---------- reads ----------

export async function getTripState(code: string, token: string | null): Promise<TripState> {
  const db = await getDb();
  // Every query looks the trip up by code itself, so they can all run at once: one database
  // round trip instead of four. This is the request every page load and sync makes.
  const c = code.toUpperCase();
  const byCode = "(select id from trips where code = $1)";
  const [trips, mrows, stops, expenses, activity] = await Promise.all([
    db.query("select * from trips where code = $1", [c]),
    db.query(`select * from members where trip_id = ${byCode} order by joined_at, id`, [c]),
    db.query(`select * from stops where trip_id = ${byCode} order by position, id`, [c]),
    db.query(`select * from expenses where trip_id = ${byCode} order by spent_on desc, created_at desc`, [c]),
    db.query(
      `select id, member_id, message, created_at from activity where trip_id = ${byCode} order by created_at desc, id desc limit 60`,
      [c],
    ),
  ]);
  if (!trips.length) throw new ApiError(404, "Trip not found. Check the link or join code.");
  const trip = mapTrip(trips[0]);
  const mine = token ? mrows.find((r) => r.token === token) : undefined;
  const state: TripState = {
    trip,
    members: mrows.map(mapMember),
    stops: stops.map(mapStop),
    expenses: expenses.map(mapExpense),
    activity: activity.map(
      (r): Activity => ({ id: Number(r.id), memberId: (r.member_id as string) ?? null, message: r.message as string, createdAt: iso(r.created_at)! }),
    ),
    me: (mine?.id as string) ?? null,
  };
  if (trip.isDemo) {
    state.demoTokens = Object.fromEntries(mrows.map((r) => [r.id as string, r.token as string]));
  }
  return state;
}

export async function getTripVersion(code: string): Promise<number> {
  const db = await getDb();
  const rows = await db.query<{ version: number }>("select version from trips where code = $1", [code.toUpperCase()]);
  if (!rows.length) throw new ApiError(404, "Trip not found.");
  return Number(rows[0].version);
}

// ---------- trips ----------

export interface CreateTripInput {
  name: string;
  origin: string;
  destination: string;
  startDate: string;
  endDate: string;
  currency: string;
  timezone?: string;
  adminName: string;
  budget?: number | null;
}

export async function createTrip(input: CreateTripInput, opts: { isDemo?: boolean; q?: Queryable } = {}) {
  const name = str(input.name, "Trip name");
  const origin = str(input.origin, "Origin");
  const destination = str(input.destination, "Destination");
  const adminName = str(input.adminName, "Your name", 40);
  const startDate = dateStr(input.startDate, "Start date");
  const endDate = dateStr(input.endDate, "End date");
  if (endDate < startDate) throw new ApiError(400, "End date can't be before the start date.");
  const currency = typeof input.currency === "string" && /^[A-Z]{3}$/.test(input.currency) ? input.currency : "INR";
  const timezone = validTimezone(input.timezone);
  const budget = input.budget && Number.isSafeInteger(input.budget) && input.budget > 0 ? input.budget : null;
  const [oPt, dPt] = opts.isDemo ? [null, null] : await Promise.all([geocode(origin), geocode(destination)]);

  const run = async (q: Queryable) => {
    let code = makeCode();
    for (let i = 0; i < 5; i++) {
      const clash = await q.query("select 1 from trips where code = $1", [code]);
      if (!clash.length) break;
      code = makeCode();
    }
    const [t] = await q.query(
      `insert into trips (code, name, origin, destination, start_date, end_date, currency, timezone, is_demo, budget)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning *`,
      [code, name, origin, destination, startDate, endDate, currency, timezone, Boolean(opts.isDemo), budget],
    );
    const token = makeToken();
    const [m] = await q.query(
      `insert into members (trip_id, name, role, token, color, joined_at) values ($1,$2,'admin',$3,$4, $5) returning id`,
      [t.id, adminName, token, MEMBER_COLORS[0], opts.isDemo ? `${startDate}T08:00:00+05:30` : new Date().toISOString()],
    );
    await q.query(
      `insert into stops (trip_id, name, position, arrive_at, depart_at, mode_to_next, lat, lng) values
       ($1, $2, 0, null, $3, 'car', $4, $5), ($1, $6, 1, $7, null, null, $8, $9)`,
      [t.id, origin, `${startDate}T09:00`, oPt?.lat ?? null, oPt?.lng ?? null, destination, `${endDate}T18:00`, dPt?.lat ?? null, dPt?.lng ?? null],
    );
    await q.query("insert into activity (trip_id, member_id, message) values ($1,$2,$3)", [t.id, m.id, `${adminName} created the trip`]);
    return { code: t.code as string, token, memberId: m.id as string, tripId: t.id as string };
  };
  if (opts.q) return run(opts.q);
  const db = await getDb();
  return db.tx(run);
}

export async function updateTrip(code: string, token: string | null, body: Record<string, unknown>) {
  return mutate(code, token, async (ctx) => {
    const me = requireAdmin(ctx);
    const action = body.action as string | undefined;
    if (action === "close") {
      requireOpen(ctx);
      await ctx.q.query("update trips set status = 'closed', closed_at = now() where id = $1", [ctx.trip.id]);
      await bump(ctx, `${me.name} closed the trip`);
      return;
    }
    if (action === "reopen") {
      await ctx.q.query("update trips set status = 'active', closed_at = null where id = $1", [ctx.trip.id]);
      await bump(ctx, `${me.name} reopened the trip`);
      return;
    }
    requireOpen(ctx);
    const name = body.name !== undefined ? str(body.name, "Trip name") : ctx.trip.name;
    const startDate = body.startDate !== undefined ? dateStr(body.startDate, "Start date") : ctx.trip.startDate;
    const endDate = body.endDate !== undefined ? dateStr(body.endDate, "End date") : ctx.trip.endDate;
    if (endDate < startDate) throw new ApiError(400, "End date can't be before the start date.");
    const currency = typeof body.currency === "string" && /^[A-Z]{3}$/.test(body.currency) ? body.currency : ctx.trip.currency;
    let budget = ctx.trip.budget;
    if (body.budget !== undefined) {
      budget = body.budget === null ? null : Number(body.budget);
      if (budget !== null && (!Number.isSafeInteger(budget) || budget <= 0)) throw new ApiError(400, "Budget must be a positive amount.");
    }
    await ctx.q.query("update trips set name=$2, start_date=$3, end_date=$4, currency=$5, budget=$6 where id=$1", [
      ctx.trip.id, name, startDate, endDate, currency, budget,
    ]);
    await bump(ctx, `${me.name} updated trip settings`);
  });
}

// ---------- members ----------

function nextColor(members: Member[]) {
  const used = new Set(members.map((m) => m.color));
  return MEMBER_COLORS.find((c) => !used.has(c)) ?? MEMBER_COLORS[members.length % MEMBER_COLORS.length];
}

export async function joinTrip(code: string, body: Record<string, unknown>) {
  const name = str(body.name, "Your name", 40);
  return mutate(code, null, async (ctx) => {
    if (ctx.trip.status === "closed") throw new ApiError(409, "This trip is closed and can't be joined.");
    if (ctx.members.some((m) => m.name.toLowerCase() === name.toLowerCase())) {
      throw new ApiError(409, `Someone called "${name}" is already on this trip. Please use a different name (e.g. add an initial).`);
    }
    const token = makeToken();
    const [m] = await ctx.q.query(
      "insert into members (trip_id, name, role, token, color) values ($1,$2,'member',$3,$4) returning id",
      [ctx.trip.id, name, token, nextColor(ctx.members)],
    );
    ctx.me = { id: m.id as string } as Member;
    await bump(ctx, `${name} joined the trip`);
    return { token, memberId: m.id as string };
  });
}

/** Admin adds someone who doesn't have the app (e.g. a friend without a phone). */
export async function addMember(code: string, token: string | null, body: Record<string, unknown>) {
  const name = str(body.name, "Name", 40);
  return mutate(code, token, async (ctx) => {
    const me = requireAdmin(ctx);
    requireOpen(ctx);
    if (ctx.members.some((m) => m.name.toLowerCase() === name.toLowerCase())) throw new ApiError(409, `"${name}" is already on this trip.`);
    const joinedAt = body.joinedAt ? timestamp(body.joinedAt, "Join date") : new Date().toISOString();
    const [m] = await ctx.q.query(
      "insert into members (trip_id, name, role, token, color, joined_at) values ($1,$2,'member',$3,$4,$5) returning id",
      [ctx.trip.id, name, makeToken(), nextColor(ctx.members), joinedAt],
    );
    await bump(ctx, `${me.name} added ${name} to the trip`);
    return { memberId: m.id as string };
  });
}

export async function updateMember(code: string, token: string | null, memberId: string, body: Record<string, unknown>) {
  return mutate(code, token, async (ctx) => {
    const me = requireMember(ctx);
    // A UPI ID can still be added after the trip is closed: that's when people settle up.
    if (Object.keys(body).some((k) => k !== "upiId")) requireOpen(ctx);
    const target = ctx.members.find((m) => m.id === memberId);
    if (!target) throw new ApiError(404, "Member not found.");
    const isAdmin = me.role === "admin";
    const isSelf = me.id === target.id;
    if (!isAdmin && !isSelf) throw new ApiError(403, "Only the trip admin can change other people.");

    const changes: string[] = [];
    let { name, role, joinedAt, leftAt, upiId } = target;
    if (body.name !== undefined) {
      name = str(body.name, "Name", 40);
      if (ctx.members.some((m) => m.id !== target.id && m.name.toLowerCase() === name.toLowerCase())) {
        throw new ApiError(409, `"${name}" is already on this trip.`);
      }
      if (name !== target.name) changes.push(`renamed ${target.name} to ${name}`);
    }
    if (body.role !== undefined) {
      if (!isAdmin) throw new ApiError(403, "Only the trip admin can change roles.");
      if (body.role !== "admin" && body.role !== "member") throw new ApiError(400, "Unknown role.");
      role = body.role;
      if (role !== target.role) {
        if (role === "member" && ctx.members.filter((m) => m.role === "admin").length <= 1) {
          throw new ApiError(400, "A trip needs at least one admin. Make someone else admin first.");
        }
        changes.push(role === "admin" ? `made ${name} an admin` : `made ${name} a member`);
      }
    }
    if (body.joinedAt !== undefined) {
      if (!isAdmin) throw new ApiError(403, "Only the trip admin can change join dates.");
      joinedAt = timestamp(body.joinedAt, "Join date");
      if (joinedAt !== target.joinedAt) changes.push(`changed ${name}'s join date`);
    }
    if (body.leftAt !== undefined) {
      if (!isAdmin && !isSelf) throw new ApiError(403, "Only the trip admin can mark others as left.");
      leftAt = body.leftAt === null ? null : timestamp(body.leftAt, "Leave date");
      if (leftAt && leftAt < joinedAt) throw new ApiError(400, "Leave date can't be before the join date.");
      if (leftAt !== target.leftAt) changes.push(leftAt ? `marked ${name} as left` : `marked ${name} as back on the trip`);
      if (leftAt && target.role === "admin" && ctx.members.filter((m) => m.role === "admin" && !m.leftAt).length <= 1) {
        throw new ApiError(400, "Hand over the admin role before the last active admin leaves.");
      }
    }
    if (body.upiId !== undefined) {
      try {
        upiId = parseUpiId(body.upiId);
      } catch (e) {
        throw new ApiError(400, (e as Error).message);
      }
      // The ID itself is shown on the People tab; the activity feed only says that it changed.
      if (upiId !== target.upiId) changes.push(upiId ? `updated ${isSelf ? "their" : `${name}'s`} UPI ID` : `removed ${isSelf ? "their" : `${name}'s`} UPI ID`);
    }
    await ctx.q.query("update members set name=$2, role=$3, joined_at=$4, left_at=$5, upi_id=$6 where id=$1", [target.id, name, role, joinedAt, leftAt, upiId]);
    if (changes.length) await bump(ctx, `${me.name} ${changes.join(", ")}`);
  });
}

export async function removeMember(code: string, token: string | null, memberId: string) {
  return mutate(code, token, async (ctx) => {
    const me = requireAdmin(ctx);
    requireOpen(ctx);
    const target = ctx.members.find((m) => m.id === memberId);
    if (!target) throw new ApiError(404, "Member not found.");
    if (target.id === me.id) throw new ApiError(400, "You can't remove yourself. Mark yourself as left instead.");
    const used = await ctx.q.query(
      `select 1 from expenses where trip_id = $1 and (paid_by = $2 or participants @> $3::jsonb) limit 1`,
      [ctx.trip.id, memberId, JSON.stringify([{ memberId }])],
    );
    if (used.length) throw new ApiError(409, `${target.name} is part of some expenses. Mark them as left instead of removing them.`);
    await ctx.q.query("delete from members where id = $1", [memberId]);
    await bump(ctx, `${me.name} removed ${target.name}`);
  });
}

// ---------- stops ----------

async function loadStops(ctx: Ctx) {
  return (await ctx.q.query("select * from stops where trip_id = $1 order by position, id", [ctx.trip.id])).map(mapStop);
}
async function renumber(ctx: Ctx, ids: string[]) {
  for (let i = 0; i < ids.length; i++) await ctx.q.query("update stops set position = $2 where id = $1", [ids[i], i]);
}

export async function addStop(code: string, token: string | null, body: Record<string, unknown>) {
  const name = str(body.name, "Stop name", 80);
  const arriveAt = localDateTime(body.arriveAt, "Arrival");
  const departAt = localDateTime(body.departAt, "Departure");
  if (arriveAt && departAt && departAt < arriveAt) throw new ApiError(400, "Departure can't be before arrival.");
  const pt = await geocode(name);
  return mutate(code, token, async (ctx) => {
    const me = requireMember(ctx);
    requireOpen(ctx);
    const stops = await loadStops(ctx);
    const afterId = (body.afterId as string | null | undefined) ?? null;
    let index: number; // insertion index in the ordered list
    if (afterId === null) index = 0;
    else {
      const i = stops.findIndex((s) => s.id === afterId);
      if (i === -1) throw new ApiError(409, "The stop you were adding after was removed by someone else. Your route has been refreshed.");
      index = i + 1;
    }
    const [row] = await ctx.q.query(
      `insert into stops (trip_id, name, position, arrive_at, depart_at, notes, mode_to_next, lat, lng)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id`,
      [ctx.trip.id, name, index, arriveAt, departAt, str(body.notes, "Notes", 1000, false), mode(body.modeToNext) ?? (index < stops.length ? "car" : null), pt?.lat ?? null, pt?.lng ?? null],
    );
    const ids = stops.map((s) => s.id);
    ids.splice(index, 0, row.id as string);
    await renumber(ctx, ids);
    // When a stop becomes the new last stop, the previous last stop now needs a mode to reach it.
    if (index === stops.length && stops.length) {
      await ctx.q.query("update stops set mode_to_next = coalesce(mode_to_next, 'car') where id = $1", [stops[stops.length - 1].id]);
    }
    const before = index > 0 ? stops[index - 1]?.name : null;
    const after = stops[index]?.name;
    await bump(ctx, `${me.name} added stop ${name}${before && after ? ` between ${before} and ${after}` : ""}`);
    return { id: row.id as string };
  });
}

export async function updateStop(code: string, token: string | null, stopId: string, body: Record<string, unknown>) {
  const nameChanged = typeof body.name === "string";
  const pt = nameChanged ? await geocode(String(body.name)) : undefined;
  return mutate(code, token, async (ctx) => {
    const me = requireMember(ctx);
    requireOpen(ctx);
    const rows = await ctx.q.query("select * from stops where id = $1 and trip_id = $2", [stopId, ctx.trip.id]);
    if (!rows.length) throw new ApiError(404, "This stop was removed by someone else.");
    const cur = mapStop(rows[0]);
    if (body.version !== undefined && Number(body.version) !== cur.version) {
      throw new ApiError(409, "Someone else just edited this stop. We've loaded their changes - please re-apply yours.");
    }
    const name = nameChanged ? str(body.name, "Stop name", 80) : cur.name;
    const arriveAt = body.arriveAt !== undefined ? localDateTime(body.arriveAt, "Arrival") : cur.arriveAt;
    const departAt = body.departAt !== undefined ? localDateTime(body.departAt, "Departure") : cur.departAt;
    if (arriveAt && departAt && departAt < arriveAt) throw new ApiError(400, "Departure can't be before arrival.");
    const notes = body.notes !== undefined ? str(body.notes, "Notes", 1000, false) : cur.notes;
    const modeToNext = body.modeToNext !== undefined ? mode(body.modeToNext) : cur.modeToNext;
    const lat = nameChanged ? (pt?.lat ?? null) : cur.lat;
    const lng = nameChanged ? (pt?.lng ?? null) : cur.lng;
    await ctx.q.query(
      `update stops set name=$2, arrive_at=$3, depart_at=$4, notes=$5, mode_to_next=$6, lat=$7, lng=$8,
       version = version + 1, updated_at = now() where id = $1`,
      [stopId, name, arriveAt, departAt, notes, modeToNext, lat, lng],
    );
    let msg = `${me.name} updated stop ${name}`;
    if (body.modeToNext !== undefined && modeToNext !== cur.modeToNext && Object.keys(body).filter((k) => k !== "version").length === 1) {
      const stops = await loadStops(ctx);
      const next = stops[stops.findIndex((s) => s.id === stopId) + 1];
      msg = `${me.name} set travel ${name} → ${next?.name ?? "next stop"} to ${modeToNext}`;
    }
    await bump(ctx, msg);
  });
}

export async function deleteStop(code: string, token: string | null, stopId: string) {
  return mutate(code, token, async (ctx) => {
    const me = requireMember(ctx);
    requireOpen(ctx);
    const stops = await loadStops(ctx);
    const idx = stops.findIndex((s) => s.id === stopId);
    if (idx === -1) return; // already gone - deleting twice is harmless
    if (stops.length <= 2) throw new ApiError(400, "A route needs at least an origin and a destination.");
    await ctx.q.query("delete from stops where id = $1", [stopId]);
    const rest = stops.filter((s) => s.id !== stopId);
    await renumber(ctx, rest.map((s) => s.id));
    if (idx === stops.length - 1) await ctx.q.query("update stops set mode_to_next = null where id = $1", [rest[rest.length - 1].id]);
    await bump(ctx, `${me.name} removed stop ${stops[idx].name}`);
  });
}

export async function reorderStops(code: string, token: string | null, body: Record<string, unknown>) {
  const order = body.order;
  if (!Array.isArray(order) || order.some((x) => typeof x !== "string")) throw new ApiError(400, "Invalid order.");
  return mutate(code, token, async (ctx) => {
    const me = requireMember(ctx);
    requireOpen(ctx);
    const stops = await loadStops(ctx);
    const current = new Set(stops.map((s) => s.id));
    if (order.length !== current.size || !order.every((id: string) => current.has(id))) {
      throw new ApiError(409, "The route was changed by someone else while you were reordering. It has been refreshed - please try again.");
    }
    await renumber(ctx, order as string[]);
    // The last stop never has an outgoing mode; a stop that is no longer last gets a default one.
    const last = order[order.length - 1] as string;
    await ctx.q.query("update stops set mode_to_next = null where id = $1", [last]);
    await ctx.q.query("update stops set mode_to_next = 'car' where trip_id = $1 and id <> $2 and mode_to_next is null", [ctx.trip.id, last]);
    await bump(ctx, `${me.name} reordered the route`);
  });
}

// ---------- expenses ----------

function parseExpenseBody(body: Record<string, unknown>) {
  const participants: Participant[] = Array.isArray(body.participants)
    ? (body.participants as Record<string, unknown>[]).map((p) => ({
        memberId: String(p?.memberId ?? ""),
        amount: p?.amount == null || p?.amount === "" ? null : Number(p.amount),
      }))
    : [];
  const kind = body.kind === "settlement" ? "settlement" : "expense";
  const category = kind === "settlement" ? "other" : CATEGORIES.includes(body.category as never) ? (body.category as string) : "other";
  return {
    title: typeof body.title === "string" ? body.title.trim().slice(0, 100) : "",
    amount: Number(body.amount),
    category,
    spentOn: String(body.spentOn ?? ""),
    paidBy: String(body.paidBy ?? ""),
    splitType: kind === "settlement" ? "exact" : String(body.splitType ?? "equal"),
    participants: kind === "settlement" ? participants.slice(0, 1).map((p) => ({ ...p, amount: Number(body.amount) })) : participants,
    kind,
    isPlanned: kind === "expense" && Boolean(body.isPlanned),
    notes: typeof body.notes === "string" ? body.notes.trim().slice(0, 500) : "",
    fx: null as ExpenseFx | null,
  };
}

/**
 * Foreign-currency expense: `body.fx = { currency, rate, source?, rateDate? }`, and then
 * `amount` and any exact per-person amounts are in THAT currency. They are converted here,
 * once, into the trip currency; the original values and the rate are stored alongside.
 */
function applyFx(ctx: Ctx, input: ReturnType<typeof parseExpenseBody>, raw: unknown) {
  input.fx = null;
  if (!raw || typeof raw !== "object" || input.kind === "settlement") return;
  const fx = raw as Record<string, unknown>;
  const currency = typeof fx.currency === "string" ? fx.currency.trim().toUpperCase() : "";
  if (!currency || currency === ctx.trip.currency) return;
  if (!isCurrencyCode(currency)) throw new ApiError(400, "Unknown currency.");
  const rate = normalizeRate(fx.rate);
  if (!rate) throw new ApiError(400, `Enter a valid exchange rate for ${currency}.`);
  const original = input.amount;
  if (!Number.isSafeInteger(original) || original <= 0) throw new ApiError(400, "Amount must be greater than zero.");
  let shares: Record<string, number> | null = null;
  if (input.splitType === "exact") {
    const parts = input.participants.filter((p) => (p.amount ?? 0) > 0);
    if (parts.some((p) => !Number.isSafeInteger(p.amount))) throw new ApiError(400, "Each exact amount must be zero or more.");
    const sum = parts.reduce((s, p) => s + (p.amount ?? 0), 0);
    if (sum !== original) {
      throw new ApiError(400, `Exact amounts add up to ${formatMoney(sum, currency)}, but the total is ${formatMoney(original, currency)}.`);
    }
    shares = Object.fromEntries(parts.map((p) => [p.memberId, p.amount as number]));
    input.participants = convertShares(parts as { memberId: string; amount: number }[], rate);
  }
  input.amount = convertMinor(original, rate);
  if (input.amount <= 0) throw new ApiError(400, `That is less than ${formatMoney(1, ctx.trip.currency)} after conversion.`);
  const source = typeof fx.source === "string" && fx.source.trim() ? fx.source.trim().slice(0, 60) : "manual";
  const rateDate = typeof fx.rateDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(fx.rateDate) ? fx.rateDate : null;
  input.fx = { currency, amount: original, rate, source, rateDate: source === "manual" ? null : rateDate, shares };
}

function checkExpense(ctx: Ctx, me: Member, input: ReturnType<typeof parseExpenseBody>) {
  if (input.splitType === "equal") input.participants = input.participants.map((p) => ({ memberId: p.memberId, amount: null }));
  else input.participants = input.participants.filter((p) => (p.amount ?? 0) > 0 || input.kind === "settlement");
  const errors = validateExpense(input, ctx.members, ctx.trip.timezone, me.role === "admin");
  if (errors.length) throw new ApiError(400, errors[0], { errors });
}

const money = (ctx: Ctx, minor: number) => formatMoney(minor, ctx.trip.currency);
const moneyFx = (ctx: Ctx, input: { amount: number; fx: ExpenseFx | null }) =>
  input.fx ? `${formatMoney(input.fx.amount, input.fx.currency)} = ${money(ctx, input.amount)}` : money(ctx, input.amount);

export async function addExpense(code: string, token: string | null, body: Record<string, unknown>) {
  return mutate(code, token, async (ctx) => {
    const me = requireMember(ctx);
    const input = parseExpenseBody(body);
    if (input.kind !== "settlement") requireOpen(ctx);
    if (input.kind === "settlement") input.title = input.title || "Repayment";
    applyFx(ctx, input, body.fx);
    checkExpense(ctx, me, input);
    const [row] = await ctx.q.query(
      `insert into expenses (trip_id, title, amount, category, spent_on, paid_by, split_type, participants, kind, is_planned, notes, created_by, fx)
       values ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11,$12,$13::jsonb) returning id`,
      [ctx.trip.id, input.title, input.amount, input.category, input.spentOn, input.paidBy, input.splitType,
        JSON.stringify(input.participants), input.kind, input.isPlanned, input.notes, me.id, input.fx ? JSON.stringify(input.fx) : null],
    );
    const payer = ctx.members.find((m) => m.id === input.paidBy)!;
    if (input.kind === "settlement") {
      const to = ctx.members.find((m) => m.id === input.participants[0].memberId)!;
      await bump(ctx, `${me.name} recorded ${payer.name} paid ${to.name} ${money(ctx, input.amount)}`);
    } else {
      await bump(ctx, `${me.name} added "${input.title}" (${moneyFx(ctx, input)}, paid by ${payer.name})`);
    }
    return { id: row.id as string };
  });
}

async function loadExpense(ctx: Ctx, id: string) {
  const rows = await ctx.q.query("select * from expenses where id = $1 and trip_id = $2", [id, ctx.trip.id]);
  return rows.length ? mapExpense(rows[0]) : null;
}
function canEditExpense(me: Member, e: Expense) {
  return me.role === "admin" || e.createdBy === me.id || e.paidBy === me.id;
}

export async function updateExpense(code: string, token: string | null, id: string, body: Record<string, unknown>) {
  return mutate(code, token, async (ctx) => {
    const me = requireMember(ctx);
    requireOpen(ctx);
    const cur = await loadExpense(ctx, id);
    if (!cur) throw new ApiError(404, "This expense was deleted by someone else.");
    if (!canEditExpense(me, cur)) throw new ApiError(403, "Only the person who added or paid for this expense (or the admin) can edit it.");
    if (body.version !== undefined && Number(body.version) !== cur.version) {
      throw new ApiError(409, "Someone else just edited this expense. We've loaded their version - please re-apply your change.");
    }
    // Amounts in the stored row are in the trip currency. If the edit keeps the expense in a
    // foreign currency (body.fx), the edit's amounts are in that currency; fields the edit
    // leaves out fall back to the stored ORIGINAL values. If it sends no fx and changes no
    // amounts, the stored conversion is kept as is.
    const merged: Record<string, unknown> = { ...cur, ...body, kind: cur.kind };
    if (body.fx && cur.fx && (body.fx as Record<string, unknown>).currency === cur.fx.currency) {
      if (body.amount === undefined) merged.amount = cur.fx.amount;
      if (body.participants === undefined && cur.fx.shares) {
        merged.participants = cur.participants.map((p) => ({ memberId: p.memberId, amount: cur.fx!.shares![p.memberId] ?? 0 }));
      }
    }
    const input = parseExpenseBody(merged);
    const touchesMoney = ["amount", "participants", "splitType"].some((k) => body[k] !== undefined);
    if (body.fx !== undefined) applyFx(ctx, input, body.fx);
    else if (!touchesMoney) input.fx = cur.fx;
    checkExpense(ctx, me, input);
    await ctx.q.query(
      `update expenses set title=$2, amount=$3, category=$4, spent_on=$5, paid_by=$6, split_type=$7, participants=$8::jsonb,
       is_planned=$9, notes=$10, fx=$11::jsonb, version = version + 1, updated_at = now() where id = $1`,
      [id, input.title, input.amount, input.category, input.spentOn, input.paidBy, input.splitType, JSON.stringify(input.participants), input.isPlanned, input.notes,
        input.fx ? JSON.stringify(input.fx) : null],
    );
    await bump(ctx, `${me.name} edited "${input.title}"`);
  });
}

export async function deleteExpense(code: string, token: string | null, id: string) {
  return mutate(code, token, async (ctx) => {
    const me = requireMember(ctx);
    const cur = await loadExpense(ctx, id);
    if (!cur) return;
    if (cur.kind !== "settlement") requireOpen(ctx);
    if (!canEditExpense(me, cur)) throw new ApiError(403, "Only the person who added or paid for this expense (or the admin) can delete it.");
    await ctx.q.query("delete from expenses where id = $1", [id]);
    await bump(ctx, `${me.name} deleted "${cur.title}" (${money(ctx, cur.amount)})`);
  });
}
