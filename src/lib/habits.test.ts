import { describe, expect, it } from "vitest";
import { applyAction, checkInOrder, dayProgress, historyCells, historyStart, isDue, oneEmoji, scheduleOf, share, weekCompletion, weekdayName, TEMPLATES, HABIT_PICS, type HabitDay } from "./habits";
import { existsSync } from "node:fs";

const row = (x: Partial<HabitDay>): HabitDay => ({
  id: "x", name: "Water", icon: "pic:water", kind: "count", unit: "glasses", step: 1, target: 8, doses: [], position: 0,
  day: "2026-12-17", state: "open", amount: 0, doses_done: [], note: null, streak: 4, best_streak: 9, ...x,
});

describe("a tap shows at once", () => {
  it("counts up to done and back", () => {
    const seven = row({ amount: 7 });
    const done = applyAction(seven, { type: "add" });
    expect(done).toMatchObject({ amount: 8, state: "done", streak: 5 });
    expect(applyAction(done, { type: "add", amount: -1 })).toMatchObject({ amount: 7, state: "open", streak: 4 });
  });
  it("adds a step at a time and never goes below zero", () => {
    expect(applyAction(row({ step: 250, target: 2000 }), { type: "add" }).amount).toBe(250);
    expect(applyAction(row({}), { type: "add", amount: -1 }).amount).toBe(0);
  });
  it("needs every dose", () => {
    const two = row({ kind: "check", target: 2, doses: [{ id: "a", label: "", time: "" }, { id: "b", label: "", time: "" }] });
    const one = applyAction(two, { type: "check", dose: "a" });
    expect(one).toMatchObject({ state: "open", doses_done: ["a"] });
    expect(applyAction(one, { type: "check", dose: "a" }).amount).toBe(1);
    expect(applyAction(one, { type: "check", dose: "b" }).state).toBe("done");
  });
  it("logs a slip and takes it back", () => {
    const slipped = applyAction(row({ kind: "avoid", target: 1 }), { type: "slip" });
    expect(slipped.state).toBe("missed");
    expect(applyAction(slipped, { type: "clear" })).toMatchObject({ state: "open", amount: 0 });
  });
});

it("orders the check-in: to do, fine so far, settled", () => {
  const rows = [
    row({ id: "done", state: "done", position: 1 }),
    row({ id: "avoid", kind: "avoid", position: 2 }),
    row({ id: "slipped", kind: "avoid", state: "missed", position: 3 }),
    row({ id: "todo", position: 4 }),
    row({ id: "missedYesterday", state: "missed", position: 5 }),
  ];
  expect(checkInOrder(rows)).toEqual(["todo", "missedYesterday", "avoid", "done", "slipped"]);
  expect(dayProgress(rows)).toEqual({ done: 2, total: 5 });
});

it("fills the ring by kind", () => {
  expect(share(row({ amount: 4 }))).toBe(0.5);
  expect(share(row({ amount: 12 }))).toBe(1);
  expect(share(row({ kind: "avoid" }))).toBe(1);
  expect(share(row({ kind: "avoid", state: "missed", amount: 1 }))).toBe(0);
});

it("weekly completion leaves out days off and what is still open today", () => {
  const states = [
    { day: "2026-12-13", state: "missed" as const }, // last week
    { day: "2026-12-14", state: "done" as const },
    { day: "2026-12-14", state: "missed" as const },
    { day: "2026-12-15", state: "off" as const },
    { day: "2026-12-16", state: "done" as const },
    { day: "2026-12-17", state: "open" as const },
  ];
  const w = weekCompletion(states, "2026-12-17");
  expect(w.pct).toBe(67);
  expect(w.days.map((d) => `${d.done}/${d.total}`)).toEqual(["1/2", "0/0", "1/1", "0/0", "0/0", "0/0", "0/0"]);
  expect(weekCompletion([], "2026-12-17").pct).toBeNull();
});

it("draws 30 days, or 12 whole weeks up to today", () => {
  expect(historyStart("30d", "2026-12-17")).toBe("2026-11-18");
  expect(historyStart("12w", "2026-12-17")).toBe("2026-09-28");
  const cells = historyCells([{ habit_id: "x", day: "2026-12-16", state: "missed", amount: 4, target: 8, note: null }], "count", "2026-12-15", "2026-12-17");
  expect(cells.map((c) => [c.state, c.share])).toEqual([["none", 0], ["missed", 0.5], ["none", 0]]);
});

it("names schedules and weekdays", () => {
  expect(scheduleOf([7, 6, 5, 4, 3, 2, 1])).toBeNull();
  expect(scheduleOf([1, 2, 3, 4, 5])).toBe("weekdays");
  expect(scheduleOf([7, 6])).toBe("weekends");
  expect(scheduleOf([5, 1])).toEqual([1, 5]);
  expect([1, 7].map((d) => weekdayName(d, "en"))).toEqual(["Mon", "Sun"]);
});

it("marks a dose as due once its time has passed", () => {
  const at = (h: number, m: number) => new Date(2026, 11, 17, h, m);
  const dose = { id: "a", label: "Morning", time: "08:00" };
  expect(isDue(dose, { doses_done: [] }, at(7, 59))).toBe(false);
  expect(isDue(dose, { doses_done: [] }, at(8, 0))).toBe(true);
  expect(isDue(dose, { doses_done: ["a"] }, at(9, 0))).toBe(false);
  expect(isDue({ ...dose, time: "" }, { doses_done: [] }, at(9, 0))).toBe(false);
});

it("keeps one emoji", () => {
  expect(oneEmoji("💧")).toBe("💧");
  expect(oneEmoji("ab 🏃‍♀️🇩🇰")).toBe("🇩🇰");
  expect(oneEmoji("water")).toBe("");
});

it("every drawing offered exists", () => {
  for (const p of [...HABIT_PICS, ...TEMPLATES.map((x) => x.icon.slice(4))]) expect(existsSync(`public/pics/${p}.svg`), p).toBe(true);
});
