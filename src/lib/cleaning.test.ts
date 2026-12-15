import { describe, expect, it } from "vitest";
import { nextDue, planCleaning } from "./cleaning";

const r = (id: string, every: string, last_done_on: string) => ({ id, every, last_done_on });

describe("nextDue", () => {
  it("counts from the last clean, for every unit", () => {
    expect(nextDue({ every: "3d", last_done_on: "2026-12-30" })).toBe("2027-01-02");
    expect(nextDue({ every: "weekly", last_done_on: "2026-12-15" })).toBe("2026-12-22");
    expect(nextDue({ every: "2w", last_done_on: "2026-12-15" })).toBe("2026-12-29");
    expect(nextDue({ every: "3m", last_done_on: "2026-12-15" })).toBe("2027-03-15");
    expect(nextDue({ every: "1y", last_done_on: "2026-12-15" })).toBe("2027-12-15");
  });

  it("stays inside a shorter month", () => {
    expect(nextDue({ every: "monthly", last_done_on: "2027-01-31" })).toBe("2027-02-28");
    expect(nextDue({ every: "1y", last_done_on: "2028-02-29" })).toBe("2029-02-28");
  });

  it("is not thrown off by the clocks changing", () => {
    expect(nextDue({ every: "weekly", last_done_on: "2027-03-25" })).toBe("2027-04-01");
    expect(nextDue({ every: "weekly", last_done_on: "2026-10-22" })).toBe("2026-10-29");
  });
});

describe("planCleaning", () => {
  it("lists late, today and tomorrow (most overdue first), and the rest by what comes next", () => {
    const plan = planCleaning(
      [
        r("in2", "weekly", "2026-12-10"),
        r("tomorrow", "weekly", "2026-12-09"),
        r("late", "weekly", "2026-12-06"),
        r("today", "weekly", "2026-12-08"),
        r("later", "monthly", "2026-12-14"),
      ],
      "2026-12-15",
    );
    expect(plan.due.map((x) => [x.routine.id, x.days])).toEqual([
      ["late", -2],
      ["today", 0],
      ["tomorrow", 1],
    ]);
    expect(plan.later.map((x) => [x.routine.id, x.days])).toEqual([
      ["in2", 2],
      ["later", 30],
    ]);
  });

  it("handles nothing tracked, and nothing further ahead", () => {
    expect(planCleaning([], "2026-12-15")).toEqual({ due: [], later: [] });
    expect(planCleaning([r("a", "weekly", "2026-12-08")], "2026-12-15").later).toEqual([]);
  });

  it("knows how much of the interval is left, never below empty or above full", () => {
    const left = (last: string) => {
      const p = planCleaning([r("a", "weekly", last)], "2026-12-15");
      return [...p.due, ...p.later][0].left;
    };
    expect(left("2026-12-15")).toBe(1);
    expect(left("2026-12-12")).toBeCloseTo(4 / 7);
    expect(left("2026-12-08")).toBe(0);
    expect(left("2026-11-01")).toBe(0);
    expect(left("2026-12-20")).toBe(1);
  });
});
