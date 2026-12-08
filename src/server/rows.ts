// Row mappers: turn snake_case database rows into the camelCase domain types in `@/lib/types`.

import type { Expense, ExpenseFx, Member, Participant, Stop, Trip } from "@/lib/types";

/** A raw row as returned by `pg` or PGlite. */
export type Row = Record<string, unknown>;

/** Normalises a timestamp column (Date or string) to an ISO string, keeping null as null. */
export const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : v == null ? null : new Date(String(v)).toISOString());

export function mapTrip(r: Row): Trip {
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

export function mapMember(r: Row): Member {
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

export function mapStop(r: Row): Stop {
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

export function mapExpense(r: Row): Expense {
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
