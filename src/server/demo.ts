// Creates a fresh, pre-filled demo trip (the "Rajasthan Trip" sample scenario from the brief).
// Each visitor gets their own copy, so evaluators can't clobber each other's data.
//
// Speed matters here: /demo is the first thing evaluators open. The database can be far from the
// serverless function, so every round trip costs a few hundred milliseconds. The whole trip
// (trip, members, route, expenses, activity) is therefore written in ONE SQL statement using
// data-modifying CTEs. A single statement is atomic, so no explicit transaction is needed.

import { randomUUID } from "node:crypto";
import { customAlphabet } from "nanoid";
import { getDb } from "./db";
import { MEMBER_COLORS } from "./service";

const makeCode = customAlphabet("ABCDEFGHJKLMNPQRSTUVWXYZ23456789", 6);
const makeToken = customAlphabet("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789", 32);

function addDays(day: string, n: number) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function todayIST() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
}

const INSERT_DEMO_SQL = `
with t as (
  insert into trips (id, code, name, origin, destination, start_date, end_date, currency, timezone, is_demo, budget)
  values ($1, $2, 'Rajasthan Trip', 'Delhi', 'Udaipur', $3, $4, 'INR', 'Asia/Kolkata', true, 4500000)
  on conflict (code) do nothing
  returning id
),
m as (
  insert into members (id, trip_id, name, role, token, color, joined_at, upi_id)
  select r.id, t.id, r.name, r.role, r.token, r.color, r.joined_at, r.upi_id
  from t, jsonb_to_recordset($5::jsonb) as r(id uuid, name text, role text, token text, color text, joined_at timestamptz, upi_id text)
  returning 1
),
s as (
  insert into stops (trip_id, name, position, arrive_at, depart_at, mode_to_next, notes, lat, lng)
  select t.id, r.name, r.position, r.arrive_at, r.depart_at, r.mode_to_next, r.notes, r.lat, r.lng
  from t, jsonb_to_recordset($6::jsonb) as r(name text, position int, arrive_at text, depart_at text, mode_to_next text, notes text, lat float8, lng float8)
  returning 1
),
e as (
  insert into expenses (trip_id, title, amount, category, spent_on, paid_by, split_type, participants, is_planned, notes, created_by, created_at)
  select t.id, r.title, r.amount, r.category, r.spent_on, r.paid_by, r.split_type, r.participants, r.is_planned, r.notes, r.paid_by, r.created_at
  from t, jsonb_to_recordset($7::jsonb) as r(title text, amount bigint, category text, spent_on date, paid_by uuid, split_type text, participants jsonb, is_planned boolean, notes text, created_at timestamptz)
  returning 1
),
a as (
  insert into activity (trip_id, member_id, message, created_at)
  select t.id, r.member_id, r.message, r.created_at
  from t, jsonb_to_recordset($8::jsonb) as r(member_id uuid, message text, created_at timestamptz, ord int)
  order by r.ord
  returning 1
)
select (select count(*) from t) as trips, (select count(*) from m) as members, (select count(*) from s) as stops,
       (select count(*) from e) as expenses, (select count(*) from a) as activity
`;

/** Removes demo copies older than 3 days. Run it off the request's critical path. */
export async function cleanupOldDemos() {
  const db = await getDb();
  await db.query("delete from trips where is_demo and created_at < now() - interval '3 days'");
}

export async function createDemoTrip() {
  const db = await getDb();

  // Day 6 of the trip is today, so the trip is "in progress" and ready to be closed.
  const d1 = addDays(todayIST(), -5);
  const day = (n: number) => addDays(d1, n - 1);
  const at = (n: number, hhmm: string) => `${day(n)}T${hhmm}:00+05:30`;

  const tripId = randomUUID();
  const [aman, riya, karan, neha] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
  const token = makeToken();
  // Demo UPI IDs use the made-up "@demo" handle, which no bank owns, so a real UPI app rejects
  // them instead of paying a stranger. Karan has none, to show the "no UPI ID yet" state.
  const members = [
    { id: aman, name: "Aman", role: "admin", token, color: MEMBER_COLORS[0], joined_at: at(1, "08:00"), upi_id: "aman@demo" },
    { id: riya, name: "Riya", role: "member", token: makeToken(), color: MEMBER_COLORS[1], joined_at: at(1, "08:10"), upi_id: "riya@demo" },
    { id: karan, name: "Karan", role: "member", token: makeToken(), color: MEMBER_COLORS[2], joined_at: at(1, "08:20") },
    { id: neha, name: "Neha", role: "member", token: makeToken(), color: MEMBER_COLORS[3], joined_at: at(4, "11:00") }, // late joiner, Day 4
  ];

  // Route: Delhi -> Jaipur -> Ajmer (added on Day 3) -> Pushkar -> Udaipur
  const stopRows: [string, string | null, string | null, string | null, string, number, number][] = [
    ["Delhi", null, `${day(1)}T06:05`, "train", "Shatabdi from New Delhi station, coach C3.", 28.6139, 77.209],
    ["Jaipur", `${day(1)}T10:40`, `${day(3)}T09:00`, "car", "Hotel near MI Road. Amber Fort on Day 2 morning.", 26.9124, 75.7873],
    ["Ajmer", `${day(3)}T11:30`, `${day(3)}T16:00`, "car", "Added on Day 3 - quick stop at Ajmer Sharif Dargah.", 26.4499, 74.6399],
    ["Pushkar", `${day(3)}T17:00`, `${day(5)}T07:30`, "bus", "Sunset at Savitri Mata temple. Neha joins here.", 26.4897, 74.5511],
    ["Udaipur", `${day(5)}T14:00`, `${day(6)}T18:00`, null, "Lake Pichola boat ride, City Palace.", 24.5854, 73.7125],
  ];
  const stops = stopRows.map(([name, arrive_at, depart_at, mode_to_next, notes, lat, lng], position) => ({
    name,
    position,
    arrive_at,
    depart_at,
    mode_to_next,
    notes,
    lat,
    lng,
  }));

  const all3 = [aman, riya, karan];
  const all4 = [aman, riya, karan, neha];
  const eq = (ids: string[]) => ids.map((memberId) => ({ memberId, amount: null }));
  const ex = (parts: [string, number][]) => parts.map(([memberId, amount]) => ({ memberId, amount }));
  const expenseRows: [string, number, string, string, string, "equal" | "exact", unknown, boolean, string][] = [
    ["Jaipur hotel (2 nights)", 9000_00, "stay", day(1), aman, "equal", eq(all3), true, "Booked in advance, shared by the three of us."],
    ["Train tickets Delhi → Jaipur", 2550_00, "transport", day(1), aman, "equal", eq(all3), true, ""],
    ["Dinner at Chokhi Dhani", 2400_00, "food", day(2), riya, "equal", eq(all3), false, ""],
    ["Amber Fort tickets", 1500_00, "activities", day(2), karan, "equal", eq(all3), false, ""],
    ["Cab Jaipur → Ajmer → Pushkar", 3200_00, "transport", day(3), riya, "equal", eq(all3), false, ""],
    ["Pushkar guesthouse", 4800_00, "stay", day(3), aman, "equal", eq(all3), false, ""],
    ["Scooter rental", 1200_00, "transport", day(4), karan, "equal", eq(all4), false, "Neha joined today, so she's included."],
    ["Lunch at Sunset Café", 1600_00, "food", day(4), neha, "equal", eq(all4), false, ""],
    ["Bus to Udaipur", 2000_00, "transport", day(5), neha, "equal", eq(all4), false, ""],
    ["Udaipur lake-view hotel", 7200_00, "stay", day(5), aman, "equal", eq(all4), true, ""],
    [
      "Bandhani shopping",
      3350_00,
      "shopping",
      day(6),
      riya,
      "exact",
      ex([
        [riya, 2100_00],
        [neha, 1250_00],
      ]),
      false,
      "Only Riya and Neha shopped.",
    ],
    ["Lake Pichola boat ride", 1400_00, "activities", day(6), karan, "equal", eq(all4), false, ""],
  ];
  const expenses = expenseRows.map(([title, amount, category, spent_on, paid_by, split_type, participants, is_planned, notes]) => ({
    title,
    amount,
    category,
    spent_on,
    paid_by,
    split_type,
    participants,
    is_planned,
    notes,
    created_at: `${spent_on}T20:00:00+05:30`,
  }));

  const log: [string, string, string][] = [
    [aman, at(1, "08:00"), "Aman created the trip"],
    [aman, at(1, "08:30"), "Aman invited Riya and Karan via the trip link"],
    [aman, at(1, "08:40"), "Aman set travel Delhi → Jaipur to train"],
    [aman, at(1, "08:45"), 'Aman added "Jaipur hotel (2 nights)" (₹9,000, paid by Aman)'],
    [riya, at(2, "22:00"), 'Riya added "Dinner at Chokhi Dhani" (₹2,400, paid by Riya)'],
    [karan, at(3, "08:30"), "Karan added stop Ajmer between Jaipur and Pushkar"],
    [neha, at(4, "11:00"), "Neha joined the trip"],
    [karan, at(4, "13:00"), 'Karan added "Scooter rental" (₹1,200, paid by Karan)'],
  ];
  const activity = log.map(([member_id, created_at, message], ord) => ({ member_id, created_at, message, ord }));

  const json = JSON.stringify;
  // A clash on the 6-character code inserts nothing (on conflict do nothing); retry with a new code.
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = makeCode();
    const [r] = await db.query<{ trips: number }>(INSERT_DEMO_SQL, [tripId, code, day(1), day(6), json(members), json(stops), json(expenses), json(activity)]);
    if (Number(r.trips) === 1) return { code, token };
  }
  throw new Error("Could not allocate a trip code for the demo.");
}
