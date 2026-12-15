import { addDays } from "./dates";
import { parseRepeat } from "./tasks";
import { addMonthsISO } from "./things";
import type { CleaningRoutine } from "./types";

type Schedule = Pick<CleaningRoutine, "every" | "last_done_on">;

/** When a routine is due: counted from the last time it was done, so a late clean moves the next one. */
export function nextDue({ every, last_done_on }: Schedule): string {
  const { n, unit } = parseRepeat(every) ?? { n: 1, unit: "w" as const };
  if (unit === "d") return addDays(last_done_on, n);
  if (unit === "w") return addDays(last_done_on, n * 7);
  return addMonthsISO(last_done_on, unit === "m" ? n : n * 12);
}

/** Whole days from one YYYY-MM-DD to another (negative = past). */
function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}

/** `days` until it is due (negative = late); `left` is how much of the interval remains, 1 to 0. */
export type CleaningItem<T> = { routine: T; days: number; left: number };

/** What Home shows: everything due by tomorrow, most overdue first, then the rest in the order they come up. */
export function planCleaning<T extends Schedule>(routines: T[], today: string): { due: CleaningItem<T>[]; later: CleaningItem<T>[] } {
  const all = routines
    .map((routine) => {
      const due = nextDue(routine);
      const days = daysBetween(today, due);
      return { routine, days, left: Math.min(1, Math.max(0, days / daysBetween(routine.last_done_on, due))) };
    })
    .sort((a, b) => a.days - b.days);
  return { due: all.filter((x) => x.days <= 1), later: all.filter((x) => x.days > 1) };
}
