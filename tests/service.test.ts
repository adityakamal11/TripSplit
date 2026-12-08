// Integration tests for the server operations against a real SQL engine.
// Uses DATABASE_URL if set (e.g. a local Postgres), otherwise an in-memory PGlite database.

import { beforeAll, describe, expect, it } from "vitest";

process.env.GEOCODING = "off";
if (!process.env.DATABASE_URL) process.env.PGLITE_DIR = "memory://";

import { analyzeTrip } from "@/lib/analytics";
import { createDemoTrip } from "@/server/demo";
import * as svc from "@/server/service";

const IST = (day: string, t = "10:00") => `${day}T${t}:00+05:30`;

async function newTrip() {
  const t = await svc.createTrip({
    name: "Test",
    origin: "Delhi",
    destination: "Udaipur",
    startDate: "2026-12-01",
    endDate: "2026-12-06",
    currency: "INR",
    timezone: "Asia/Kolkata",
    adminName: "Aman",
  });
  return t;
}

describe("service (database)", () => {
  beforeAll(async () => {
    await (await import("@/server/db")).getDb();
  });

  it("creates a trip with origin and destination stops", async () => {
    const { code, token } = await newTrip();
    const s = await svc.getTripState(code, token);
    expect(s.stops.map((x) => x.name)).toEqual(["Delhi", "Udaipur"]);
    expect(s.members[0].role).toBe("admin");
    expect(s.me).toBe(s.members[0].id);
  });

  it("inserts a stop between two existing stops and keeps order for everyone", async () => {
    const { code, token } = await newTrip();
    let s = await svc.getTripState(code, token);
    await svc.addStop(code, token, { name: "Jaipur", afterId: s.stops[0].id });
    s = await svc.getTripState(code, null);
    await svc.addStop(code, token, { name: "Pushkar", afterId: s.stops[1].id });
    s = await svc.getTripState(code, null);
    await svc.addStop(code, token, { name: "Ajmer", afterId: s.stops[1].id }); // between Jaipur and Pushkar
    s = await svc.getTripState(code, null);
    expect(s.stops.map((x) => x.name)).toEqual(["Delhi", "Jaipur", "Ajmer", "Pushkar", "Udaipur"]);
    expect(s.stops.map((x) => x.position)).toEqual([0, 1, 2, 3, 4]);
    // every stop except the last has a travel mode
    expect(s.stops.slice(0, -1).every((x) => x.modeToNext)).toBe(true);
    expect(s.stops[s.stops.length - 1].modeToNext).toBeNull();
  });

  it("concurrent stop inserts never lose data", async () => {
    const { code, token } = await newTrip();
    const s = await svc.getTripState(code, token);
    await Promise.all(["A", "B", "C", "D", "E"].map((name) => svc.addStop(code, token, { name, afterId: s.stops[0].id })));
    const after = await svc.getTripState(code, null);
    expect(after.stops.length).toBe(7);
    expect(new Set(after.stops.map((x) => x.position)).size).toBe(7);
    expect(after.stops[0].name).toBe("Delhi");
    expect(after.stops[6].name).toBe("Udaipur");
  });

  it("saves travel mode changes and rejects stale edits", async () => {
    const { code, token } = await newTrip();
    const s = await svc.getTripState(code, token);
    const delhi = s.stops[0];
    await svc.updateStop(code, token, delhi.id, { modeToNext: "train", version: delhi.version });
    await expect(svc.updateStop(code, token, delhi.id, { modeToNext: "bus", version: delhi.version })).rejects.toMatchObject({ status: 409 });
    const after = await svc.getTripState(code, null);
    expect(after.stops[0].modeToNext).toBe("train");
  });

  it("rejects reorder when the route changed concurrently", async () => {
    const { code, token } = await newTrip();
    const s = await svc.getTripState(code, token);
    const staleOrder = s.stops.map((x) => x.id).reverse();
    await svc.addStop(code, token, { name: "Jaipur", afterId: s.stops[0].id });
    await expect(svc.reorderStops(code, token, { order: staleOrder })).rejects.toMatchObject({ status: 409 });
  });

  it("enforces the late-joiner rule on the server", async () => {
    const { code, token: adminTok } = await newTrip();
    const joined = await svc.joinTrip(code, { name: "Neha" });
    const s = await svc.getTripState(code, adminTok);
    const aman = s.members.find((m) => m.name === "Aman")!;
    const neha = s.members.find((m) => m.name === "Neha")!;
    // Pretend Neha joined on Day 4 (admin edits her join date)
    await svc.updateMember(code, adminTok, neha.id, { joinedAt: IST("2026-12-04", "11:00") });
    const day2 = {
      title: "Dinner",
      amount: 2400_00,
      category: "food",
      spentOn: "2026-12-02",
      paidBy: aman.id,
      splitType: "equal",
      participants: [{ memberId: aman.id }, { memberId: neha.id }],
    };
    // Neha (member) can't include herself in a Day 2 expense...
    await expect(svc.addExpense(code, joined.token, { ...day2, paidBy: neha.id })).rejects.toMatchObject({ status: 400 });
    // ...but the admin can explicitly include her.
    await expect(svc.addExpense(code, adminTok, day2)).resolves.toBeTruthy();
  });

  it("marks members as left and stops charging them afterwards by default", async () => {
    const { code, token } = await newTrip();
    const { token: riyaTok } = await svc.joinTrip(code, { name: "Riya" });
    const s = await svc.getTripState(code, token);
    const riya = s.members.find((m) => m.name === "Riya")!;
    await svc.updateMember(code, token, riya.id, { joinedAt: IST("2026-12-01"), leftAt: IST("2026-12-03", "18:00") });
    await expect(
      svc.addExpense(code, riyaTok, {
        title: "x",
        amount: 100,
        category: "food",
        spentOn: "2026-12-05",
        paidBy: riya.id,
        splitType: "equal",
        participants: [{ memberId: riya.id }],
      }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("detects concurrent expense edits (optimistic locking)", async () => {
    const { code, token } = await newTrip();
    const s = await svc.getTripState(code, token);
    const me = s.me!;
    const { id } = await svc.addExpense(code, token, {
      title: "Cab",
      amount: 1000,
      category: "transport",
      spentOn: "2026-12-02",
      paidBy: me,
      splitType: "equal",
      participants: [{ memberId: me }],
    });
    const e = (await svc.getTripState(code, token)).expenses.find((x) => x.id === id)!;
    await svc.updateExpense(code, token, id, { amount: 2000, version: e.version });
    await expect(svc.updateExpense(code, token, id, { amount: 3000, version: e.version })).rejects.toMatchObject({ status: 409 });
    expect((await svc.getTripState(code, token)).expenses.find((x) => x.id === id)!.amount).toBe(2000);
  });

  it("only lets members edit their own expenses, and locks the trip when closed", async () => {
    const { code, token } = await newTrip();
    const { token: riyaTok } = await svc.joinTrip(code, { name: "Riya" });
    const s = await svc.getTripState(code, token);
    const { id } = await svc.addExpense(code, token, {
      title: "Hotel",
      amount: 5000,
      category: "stay",
      spentOn: "2026-12-07",
      paidBy: s.me!,
      splitType: "equal",
      participants: s.members.map((m) => ({ memberId: m.id })),
    });
    await expect(svc.deleteExpense(code, riyaTok, id)).rejects.toMatchObject({ status: 403 });
    await expect(svc.updateTrip(code, riyaTok, { action: "close" })).rejects.toMatchObject({ status: 403 });
    await svc.updateTrip(code, token, { action: "close" });
    await expect(svc.addStop(code, token, { name: "X", afterId: null })).rejects.toMatchObject({ status: 409 });
    await svc.updateTrip(code, token, { action: "reopen" });
    await svc.addStop(code, token, { name: "X", afterId: null });
  });

  it("builds the demo trip with a correct, minimal settlement", async () => {
    const { code, token } = await createDemoTrip();
    const s = await svc.getTripState(code, token);
    expect(s.members.map((m) => m.name)).toEqual(["Aman", "Riya", "Karan", "Neha"]);
    expect(s.stops.map((x) => x.name)).toEqual(["Delhi", "Jaipur", "Ajmer", "Pushkar", "Udaipur"]);
    const a = analyzeTrip(s.members, s.expenses, s.trip);
    const neha = s.members.find((m) => m.name === "Neha")!;
    // Neha: scooter 300 + lunch 400 + bus 500 + Udaipur hotel 1800 + shopping 1250 + boat 350
    expect(a.perPerson.find((p) => p.memberId === neha.id)!.consumed).toBe(4600_00);
    expect(a.balances.reduce((x, b) => x + b.net, 0)).toBe(0);
    expect(a.settlement.length).toBeLessThanOrEqual(3);
    expect(s.demoTokens && Object.keys(s.demoTokens).length).toBe(4);
    expect(s.me).toBe(s.members.find((m) => m.name === "Aman")!.id);
    expect(s.members.find((m) => m.id === s.me)!.role).toBe("admin");
    expect(s.expenses).toHaveLength(12);
    expect(s.activity).toHaveLength(8);
    expect(s.activity.at(-1)!.message).toBe("Aman created the trip");
    expect(s.stops.find((x) => x.name === "Delhi")!.modeToNext).toBe("train");
  });

  it("gives every demo visitor their own copy, and unknown codes a 404", async () => {
    const [a, b] = await Promise.all([createDemoTrip(), createDemoTrip()]);
    expect(a.code).not.toBe(b.code);
    const other = await svc.getTripState(a.code, b.token);
    expect(other.me).toBeNull();
    await expect(svc.getTripState("ZZZZZZ", null)).rejects.toMatchObject({ status: 404 });
  });

  it("stores a UPI ID per member, validates it, and allows it after the trip is closed", async () => {
    const { code, token } = await newTrip();
    const riya = await svc.joinTrip(code, { name: "Riya" });
    let s = await svc.getTripState(code, token);
    const aman = s.members[0];
    expect(aman.upiId).toBeNull();
    await svc.updateMember(code, token, aman.id, { upiId: "  Aman.K@OKAXIS " });
    s = await svc.getTripState(code, token);
    expect(s.members[0].upiId).toBe("aman.k@okaxis");
    await expect(svc.updateMember(code, token, aman.id, { upiId: "not a upi id" })).rejects.toMatchObject({ status: 400 });
    // a member can't set someone else's UPI ID
    await expect(svc.updateMember(code, riya.token, aman.id, { upiId: "evil@ybl" })).rejects.toMatchObject({ status: 403 });
    // closed trip: UPI ID still editable, other fields are not
    await svc.updateTrip(code, token, { action: "close" });
    await svc.updateMember(code, riya.token, riya.memberId, { upiId: "riya@ybl" });
    await expect(svc.updateMember(code, riya.token, riya.memberId, { name: "R" })).rejects.toMatchObject({ status: 409 });
    s = await svc.getTripState(code, token);
    expect(s.members.find((m) => m.id === riya.memberId)?.upiId).toBe("riya@ybl");
    await svc.updateMember(code, riya.token, riya.memberId, { upiId: "" });
    s = await svc.getTripState(code, token);
    expect(s.members.find((m) => m.id === riya.memberId)?.upiId).toBeNull();
  });
  it("stores foreign-currency expenses converted at the saved rate, with exact shares adding up", async () => {
    const { code, token } = await newTrip();
    const { memberId: riya } = await svc.joinTrip(code, { name: "Riya" });
    let s = await svc.getTripState(code, token);
    const me = s.me!;
    // USD 100.00 split exactly 33.33 / 66.67 at 83.4567 INR per USD
    const { id } = await svc.addExpense(code, token, {
      title: "Museum",
      amount: 100_00,
      category: "activities",
      spentOn: "2026-12-02",
      paidBy: me,
      splitType: "exact",
      participants: [
        { memberId: me, amount: 33_33 },
        { memberId: riya, amount: 66_67 },
      ],
      fx: { currency: "USD", rate: "83.4567", source: "ECB via Frankfurter", rateDate: "2026-12-01" },
    });
    s = await svc.getTripState(code, token);
    const e = s.expenses.find((x) => x.id === id)!;
    expect(e.amount).toBe(8345_67);
    expect(e.participants.reduce((t, p) => t + (p.amount ?? 0), 0)).toBe(8345_67);
    expect(e.fx).toMatchObject({ currency: "USD", amount: 100_00, rate: "83.4567", shares: { [me]: 33_33, [riya]: 66_67 } });
    expect(s.activity[0].message).toContain("$100");

    // Editing only the title keeps the stored conversion
    await svc.updateExpense(code, token, id, { title: "Museum tickets", version: e.version });
    s = await svc.getTripState(code, token);
    const e2 = s.expenses.find((x) => x.id === id)!;
    expect(e2.amount).toBe(8345_67);
    expect(e2.fx?.rate).toBe("83.4567");

    // Switching back to the trip currency clears fx
    await svc.updateExpense(code, token, id, {
      amount: 500_00,
      splitType: "equal",
      participants: [{ memberId: me }, { memberId: riya }],
      fx: null,
      version: e2.version,
    });
    s = await svc.getTripState(code, token);
    expect(s.expenses.find((x) => x.id === id)).toMatchObject({ amount: 500_00, fx: null });

    // Bad rates and mismatched exact amounts are rejected
    const bad = { title: "X", amount: 10_00, category: "food", spentOn: "2026-12-02", paidBy: me, splitType: "equal", participants: [{ memberId: me }] };
    await expect(svc.addExpense(code, token, { ...bad, fx: { currency: "USD", rate: "0" } })).rejects.toMatchObject({ status: 400 });
    await expect(svc.addExpense(code, token, { ...bad, fx: { currency: "US", rate: "80" } })).rejects.toMatchObject({ status: 400 });
    await expect(
      svc.addExpense(code, token, {
        ...bad,
        splitType: "exact",
        participants: [{ memberId: me, amount: 9_00 }],
        fx: { currency: "USD", rate: "80" },
      }),
    ).rejects.toMatchObject({ status: 400 });
    // fx in the trip's own currency is ignored
    const { id: id2 } = await svc.addExpense(code, token, { ...bad, fx: { currency: "INR", rate: "5" } });
    expect((await svc.getTripState(code, token)).expenses.find((x) => x.id === id2)).toMatchObject({ amount: 10_00, fx: null });
  });
});
