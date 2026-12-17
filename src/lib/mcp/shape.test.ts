import { describe, expect, it } from "vitest";
import { addDays, compactEvent, dayBounds, findHabit, habitOut, localDate, mondayOf, resolvePerson, summarizeDay, type BabyEvent } from "./shape";
import type { HabitDay } from "@/lib/habits";

const TZ = "Europe/Copenhagen";
const members = [
  { id: "u-kirill", name: "Kirill" },
  { id: "u-tanya", name: "Tanya Petrova" },
];

describe("dates in the household timezone", () => {
  it("finds local midnight in winter (+01:00) and summer (+02:00)", () => {
    expect(dayBounds("2026-12-01", TZ)).toEqual({ start: "2026-11-30T23:00:00.000Z", end: "2026-12-01T23:00:00.000Z" });
    expect(dayBounds("2026-07-01", TZ).start).toBe("2026-06-30T22:00:00.000Z");
  });

  it("handles the DST switch day (23 hours long)", () => {
    const { start, end } = dayBounds("2026-03-29", TZ);
    expect((new Date(end).getTime() - new Date(start).getTime()) / 3_600_000).toBe(23);
  });

  it("reads today's date as the household sees it, not UTC", () => {
    // 23:30 UTC on Nov 30 is already Dec 1 in Copenhagen.
    expect(localDate(TZ, new Date("2026-11-30T23:30:00Z"))).toBe("2026-12-01");
  });

  it("weeks start on Monday", () => {
    expect(mondayOf("2026-12-01")).toBe("2026-11-30"); // Tuesday
    expect(mondayOf("2026-12-06")).toBe("2026-11-30"); // Sunday
    expect(mondayOf("2026-11-30")).toBe("2026-11-30");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
});

describe("resolvePerson", () => {
  it("maps me / household / names", () => {
    expect(resolvePerson("me", "u-kirill", members)).toEqual({ id: "u-kirill" });
    expect(resolvePerson("household", "u-kirill", members)).toEqual({ id: null });
    expect(resolvePerson(undefined, "u-kirill", members)).toEqual({ id: null });
    expect(resolvePerson("tanya", "u-kirill", members)).toEqual({ id: "u-tanya" }); // first name, any case
    expect(resolvePerson("Tanya Petrova", "u-kirill", members)).toEqual({ id: "u-tanya" });
  });

  it("accepts a one-letter spelling variant when it is unambiguous", () => {
    const real = [
      { id: "u-kirill", name: "Kirill" },
      { id: "u-tania", name: "Tania" },
      { id: "u-tablet", name: "Tablet" },
    ];
    expect(resolvePerson("Tanya", "u-kirill", real)).toEqual({ id: "u-tania" });
    expect("error" in resolvePerson("Tom", "u-kirill", real)).toBe(true); // too short to guess
  });

  it("refuses people outside the household instead of guessing", () => {
    const r = resolvePerson("Bob", "u-kirill", members);
    expect("error" in r && r.error).toContain("Kirill, Tanya Petrova");
  });
});

describe("baby day summary", () => {
  const ev = (e: Partial<BabyEvent>): BabyEvent => ({
    kind: "note",
    subtype: null,
    started_at: "",
    ended_at: null,
    amount: null,
    unit: null,
    foods: [],
    note: null,
    detail: {},
    ...e,
  });
  const events = [
    // Night sleep from 20:00 the evening before to 05:58: only 00:00–05:58 counts for Dec 1.
    ev({ kind: "sleep", subtype: "night", started_at: "2026-11-30T19:00:00Z", ended_at: "2026-12-01T04:58:00Z" }),
    ev({ kind: "bottle", subtype: "formula", started_at: "2026-12-01T06:00:00Z", amount: "210", unit: "ml" }),
    ev({ kind: "solids", started_at: "2026-12-01T07:00:00Z", foods: ["Porridge"], detail: { meal: "breakfast", reaction: "none" } }),
    ev({ kind: "sleep", subtype: "nap", started_at: "2026-12-01T09:00:00Z", ended_at: "2026-12-01T10:00:00Z" }),
    ev({ kind: "bottle", subtype: "formula", started_at: "2026-11-30T18:30:00Z", amount: "120", unit: "ml" }), // previous day
  ];

  it("totals feeds, sleep clipped to the local day, and foods", () => {
    expect(summarizeDay(events, "2026-12-01", TZ, new Date("2026-12-01T20:00:00Z"))).toEqual({
      date: "2026-12-01",
      bottles: 1,
      bottle_ml: 210,
      solids_meals: 1,
      foods: ["Porridge"],
      sleep_min: 358 + 60,
      nap_min: 60,
      naps: 1,
    });
  });

  it("lists per-food amounts in grams or pieces", () => {
    const meal = ev({
      kind: "solids",
      started_at: "2026-12-01T11:00:00Z",
      foods: ["Chicken", "Vegetables", "Banana"],
      detail: { meal: "lunch", reaction: "none", amounts: { Chicken: { qty: 200, unit: "g" }, Banana: { qty: 1, unit: "pc" }, Vegetables: { qty: 0, unit: "g" } } },
    });
    expect(compactEvent(meal, TZ)).toEqual({
      at: "12:00",
      kind: "solids",
      foods: ["Chicken", "Vegetables", "Banana"],
      meal: "lunch",
      amounts: { Chicken: "200 g", Banana: "1 pc" },
    });
  });

  it("shows events compactly in local time", () => {
    expect(compactEvent(events[2], TZ)).toEqual({ at: "08:00", kind: "solids", foods: ["Porridge"], meal: "breakfast" });
    expect(compactEvent(ev({ kind: "sleep", subtype: "nap", started_at: "2026-12-01T09:40:00Z" }), TZ)).toEqual({
      at: "10:40",
      kind: "sleep:nap",
      ongoing: true,
    });
  });
});

describe("habits", () => {
  const h = (x: Partial<HabitDay>): HabitDay => ({
    id: "1", name: "Water", icon: "pic:water", kind: "count", unit: "glasses", step: 1, target: 8, doses: [], position: 0,
    day: "2026-12-17", state: "open", amount: 3, doses_done: [], note: null, streak: 2, best_streak: 5, ...x,
  });
  const list = [h({}), h({ id: "2", name: "Morning pills", kind: "check" }), h({ id: "3", name: "Evening pills", kind: "check" })];

  it("finds one by part of its name, and asks when it is unclear", () => {
    expect(findHabit("water", list)).toMatchObject({ habit: { id: "1" } });
    expect(findHabit("glasses of water", list)).toMatchObject({ habit: { id: "1" } });
    expect(findHabit("evening", list)).toMatchObject({ habit: { id: "3" } });
    expect(findHabit("pills", list)).toMatchObject({ error: expect.stringContaining("more than one") });
    expect(findHabit("run", list)).toMatchObject({ error: expect.stringContaining('"Water"') });
    expect(findHabit("run", [])).toMatchObject({ error: expect.stringContaining("no habits yet") });
  });

  it("says where a habit stands", () => {
    expect(habitOut(h({}))).toMatchObject({ status: "not done", progress: "3 of 8 glasses" });
    expect(habitOut(h({ kind: "avoid", amount: 0 })).status).toBe("clean");
    expect(habitOut(h({ kind: "avoid", amount: 1, state: "missed" })).status).toBe("slipped");
    const two = h({ kind: "check", amount: 1, target: 2, doses: [{ id: "a", label: "Morning", time: "08:00" }, { id: "b", label: "", time: "" }], doses_done: ["a"] });
    expect(habitOut(two).doses).toEqual([{ dose: "Morning", time: "08:00", done: true }, { dose: "Dose 2", time: undefined, done: false }]);
  });
});
