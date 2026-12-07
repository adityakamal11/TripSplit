// Creates a fresh, pre-filled demo trip (the "Rajasthan Trip" sample scenario from the brief).
// Each visitor gets their own copy, so evaluators can't clobber each other's data.

import { getDb } from "./db";
import { MEMBER_COLORS, createTrip } from "./service";

function addDays(day: string, n: number) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function todayIST() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
}

export async function createDemoTrip() {
  const db = await getDb();
  // Housekeeping: old demo copies are removed after 3 days.
  await db.query("delete from trips where is_demo and created_at < now() - interval '3 days'").catch(() => {});

  // Day 6 of the trip is today, so the trip is "in progress" and ready to be closed.
  const d1 = addDays(todayIST(), -5);
  const day = (n: number) => addDays(d1, n - 1);
  const at = (n: number, hhmm: string) => `${day(n)}T${hhmm}:00+05:30`;

  return db.tx(async (q) => {
    const { code, token, tripId, memberId: aman } = await createTrip(
      {
        name: "Rajasthan Trip",
        origin: "Delhi",
        destination: "Udaipur",
        startDate: day(1),
        endDate: day(6),
        currency: "INR",
        timezone: "Asia/Kolkata",
        adminName: "Aman",
        budget: 45000_00,
      },
      { isDemo: true, q },
    );

    const addMember = async (name: string, color: string, joinedAt: string) => {
      const [m] = await q.query(
        "insert into members (trip_id, name, role, token, color, joined_at) values ($1,$2,'member',$3,$4,$5) returning id",
        [tripId, name, `demo-${code}-${name.toLowerCase()}-${Math.random().toString(36).slice(2, 12)}`, color, joinedAt],
      );
      return m.id as string;
    };
    const riya = await addMember("Riya", MEMBER_COLORS[1], at(1, "08:10"));
    const karan = await addMember("Karan", MEMBER_COLORS[2], at(1, "08:20"));
    const neha = await addMember("Neha", MEMBER_COLORS[3], at(4, "11:00")); // late joiner, Day 4

    // Route: Delhi -> Jaipur -> Ajmer (added on Day 3) -> Pushkar -> Udaipur
    await q.query("delete from stops where trip_id = $1", [tripId]);
    const stops: [string, string | null, string | null, string | null, string, number, number][] = [
      ["Delhi", null, `${day(1)}T06:05`, "train", "Shatabdi from New Delhi station, coach C3.", 28.6139, 77.209],
      ["Jaipur", `${day(1)}T10:40`, `${day(3)}T09:00`, "car", "Hotel near MI Road. Amber Fort on Day 2 morning.", 26.9124, 75.7873],
      ["Ajmer", `${day(3)}T11:30`, `${day(3)}T16:00`, "car", "Added on Day 3 - quick stop at Ajmer Sharif Dargah.", 26.4499, 74.6399],
      ["Pushkar", `${day(3)}T17:00`, `${day(5)}T07:30`, "bus", "Sunset at Savitri Mata temple. Neha joins here.", 26.4897, 74.5511],
      ["Udaipur", `${day(5)}T14:00`, `${day(6)}T18:00`, null, "Lake Pichola boat ride, City Palace.", 24.5854, 73.7125],
    ];
    for (let i = 0; i < stops.length; i++) {
      const [name, arr, dep, mode, notes, lat, lng] = stops[i];
      await q.query(
        "insert into stops (trip_id, name, position, arrive_at, depart_at, mode_to_next, notes, lat, lng) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
        [tripId, name, i, arr, dep, mode, notes, lat, lng],
      );
    }

    const all3 = [aman, riya, karan];
    const all4 = [aman, riya, karan, neha];
    const eq = (ids: string[]) => JSON.stringify(ids.map((memberId) => ({ memberId, amount: null })));
    const ex = (parts: [string, number][]) => JSON.stringify(parts.map(([memberId, amount]) => ({ memberId, amount })));
    const expenses: [string, number, string, string, string, "equal" | "exact", string, boolean, string][] = [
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
      ["Bandhani shopping", 3350_00, "shopping", day(6), riya, "exact", ex([[riya, 2100_00], [neha, 1250_00]]), false, "Only Riya and Neha shopped."],
      ["Lake Pichola boat ride", 1400_00, "activities", day(6), karan, "equal", eq(all4), false, ""],
    ];
    for (const [title, amount, category, spentOn, paidBy, splitType, parts, planned, notes] of expenses) {
      await q.query(
        `insert into expenses (trip_id, title, amount, category, spent_on, paid_by, split_type, participants, is_planned, notes, created_by, created_at)
         values ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$6,$11)`,
        [tripId, title, amount, category, spentOn, paidBy, splitType, parts, planned, notes, `${spentOn}T20:00:00+05:30`],
      );
    }

    await q.query("update activity set created_at = $2 where trip_id = $1", [tripId, at(1, "08:00")]);
    const log: [string, string, string][] = [
      [aman, at(1, "08:30"), "Aman invited Riya and Karan via the trip link"],
      [aman, at(1, "08:40"), "Aman set travel Delhi → Jaipur to train"],
      [aman, at(1, "08:45"), 'Aman added "Jaipur hotel (2 nights)" (₹9,000, paid by Aman)'],
      [riya, at(2, "22:00"), 'Riya added "Dinner at Chokhi Dhani" (₹2,400, paid by Riya)'],
      [karan, at(3, "08:30"), "Karan added stop Ajmer between Jaipur and Pushkar"],
      [neha, at(4, "11:00"), "Neha joined the trip"],
      [karan, at(4, "13:00"), 'Karan added "Scooter rental" (₹1,200, paid by Karan)'],
    ];
    for (const [m, when, msg] of log) {
      await q.query("insert into activity (trip_id, member_id, message, created_at) values ($1,$2,$3,$4)", [tripId, m, msg, when]);
    }
    return { code, token };
  });
}
