import { addDays, intlLocale, mondayOf } from "./dates";
import type { Locale } from "./i18n";

// Personal habits: types and the small rules the screens need. What counts as done, streaks and
// pauses are decided in the database (supabase/migrations/20261217_habits.sql), not here.

/** count: reach a target; check: yes/no, once or per dose; avoid: fine unless a slip is logged. */
export type HabitKind = "count" | "check" | "avoid";
export const HABIT_KINDS: readonly HabitKind[] = ["count", "check", "avoid"];

/** done · missed · open (today, undecided) · off (paused or not scheduled). */
export type HabitState = "done" | "missed" | "open" | "off";

/** One of several times a day. Label and time ("08:00") may be empty. */
export type Dose = { id: string; label: string; time: string };

type HabitBase = {
  id: string;
  name: string;
  /** An emoji, or "pic:water" for a drawing in public/pics. */
  icon: string;
  kind: HabitKind;
  unit: string;
  /** What one tap adds. */
  step: number;
  target: number;
  doses: Dose[];
  position: number;
};

export type Habit = HabitBase & {
  /** ISO weekdays, 1 = Monday. */
  days: number[];
  paused_at: string | null;
  archived_at: string | null;
  template: string | null;
};

/** A row of habits_today(): a habit with its progress on one day. */
export type HabitDay = HabitBase & {
  day: string;
  state: HabitState;
  amount: number;
  doses_done: string[];
  note: string | null;
  streak: number;
  best_streak: number;
};

/** A row of habit_day_states(). */
export type DayState = { habit_id: string; day: string; state: HabitState; amount: number; target: number; note: string | null };

export type HabitAction =
  | { type: "add"; amount?: number }
  | { type: "check" | "uncheck"; dose: string }
  | { type: "slip" }
  | { type: "clear" }
  | { type: "note"; note: string };

/** The row as it will look once the action is saved, so a tap shows at once. The database's answer replaces it. */
export function applyAction(row: HabitDay, a: HabitAction): HabitDay {
  const next = { ...row };
  if (a.type === "add") next.amount = Math.max(0, row.amount + (a.amount ?? row.step));
  if (a.type === "check" || a.type === "uncheck") {
    next.doses_done = row.doses_done.filter((d) => d !== a.dose);
    if (a.type === "check") next.doses_done.push(a.dose);
    next.amount = next.doses_done.length;
  }
  if (a.type === "slip") next.amount = 1;
  if (a.type === "clear") Object.assign(next, { amount: 0, doses_done: [], note: null });
  if (a.type === "note") next.note = a.note.trim() || null;
  if (row.kind === "avoid") next.state = next.amount > 0 ? "missed" : row.state === "missed" ? "open" : row.state;
  else if (next.amount >= row.target) next.state = "done";
  else if (row.state === "done") next.state = "open";
  if (row.state !== "done" && next.state === "done") next.streak = row.streak + 1;
  if (row.state === "done" && next.state !== "done") next.streak = Math.max(0, row.streak - 1);
  return next;
}

/** Ids in check-in order: still to do, then "avoid" habits that are fine so far, then settled ones. */
export function checkInOrder(rows: HabitDay[]): string[] {
  const rank = (r: HabitDay) => (r.state !== "open" ? (r.state === "missed" && r.kind !== "avoid" ? 0 : 2) : r.kind === "avoid" ? 1 : 0);
  return [...rows].sort((a, b) => rank(a) - rank(b) || a.position - b.position).map((r) => r.id);
}

/** For the card's ring. An "avoid" habit counts as fine until there is a slip. */
export function dayProgress(rows: HabitDay[]) {
  return { done: rows.filter((r) => r.state === "done" || (r.kind === "avoid" && r.state === "open")).length, total: rows.length };
}

/** How full a habit's ring is, 0 to 1. */
export function share(r: Pick<HabitDay, "kind" | "state" | "amount" | "target">) {
  if (r.kind === "avoid") return r.state === "missed" ? 0 : 1;
  return Math.min(1, r.amount / r.target);
}

export type WeekDay = { day: string; done: number; total: number };

/** The week of `today` across all habits. Days off don't count, and neither does anything today that is still open. */
export function weekCompletion(states: Pick<DayState, "day" | "state">[], today: string): { pct: number | null; done: number; total: number; days: WeekDay[] } {
  const monday = mondayOf(today);
  const days = Array.from({ length: 7 }, (_, i) => {
    const day = addDays(monday, i);
    const list = states.filter((s) => s.day === day);
    const done = list.filter((s) => s.state === "done").length;
    return { day, done, total: done + list.filter((s) => s.state === "missed").length };
  });
  const done = days.reduce((n, d) => n + d.done, 0);
  const total = days.reduce((n, d) => n + d.total, 0);
  return { pct: total ? Math.round((done / total) * 100) : null, done, total, days };
}

/** First day to draw: 30 days back, or the Monday eleven weeks before this one. */
export function historyStart(range: "30d" | "12w", today: string) {
  return range === "30d" ? addDays(today, -29) : addDays(mondayOf(today), -77);
}

export type Cell = { day: string; state: HabitState | "none"; share: number; amount: number; target: number; note: string | null };

/** Every day from `from` to `today`; "none" is before the habit began. */
export function historyCells(states: DayState[], kind: HabitKind, from: string, today: string): Cell[] {
  const by = new Map(states.map((s) => [s.day, s]));
  const out: Cell[] = [];
  for (let day = from; day <= today; day = addDays(day, 1)) {
    const s = by.get(day);
    out.push(s ? { day, state: s.state, share: share({ ...s, kind }), amount: s.amount, target: s.target, note: s.note } : { day, state: "none", share: 0, amount: 0, target: 0, note: null });
  }
  return out;
}

const WEEK = [1, 2, 3, 4, 5, 6, 7];

/** "Mon" for ISO weekday 1, in the app's language. */
export function weekdayName(iso: number, locale: Locale, width: "short" | "narrow" | "long" = "short") {
  return new Intl.DateTimeFormat(intlLocale(locale), { weekday: width, timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, iso)));
}

/** Null for every day; otherwise "weekdays", "weekends" or the list of ISO days. */
export function scheduleOf(days: number[]): null | "weekdays" | "weekends" | number[] {
  const key = WEEK.filter((d) => days.includes(d));
  if (key.length === 7) return null;
  if (key.join() === "1,2,3,4,5") return "weekdays";
  if (key.join() === "6,7") return "weekends";
  return key;
}

/** A dose whose time has passed without being taken. */
export function isDue(dose: Dose, row: Pick<HabitDay, "doses_done">, now: Date) {
  if (!dose.time || row.doses_done.includes(dose.id)) return false;
  return dose.time <= `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
}

/** Keeps one emoji of whatever was typed or pasted; "" if there is none. */
export function oneEmoji(text: string) {
  const parts = [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text.trim())].map((s) => s.segment);
  return parts.filter((p) => /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(p)).at(-1) ?? "";
}

/** Drawings that suit habits, for the icon picker. */
export const HABIT_PICS = ["water", "medicine", "burger", "gym", "shoe", "bed", "book", "tooth", "salad", "apple", "coffee", "wine", "cookie", "mobile", "bike", "swim", "tree", "star"] as const;

export type HabitDraft = Pick<Habit, "name" | "icon" | "kind" | "unit" | "step" | "target" | "doses" | "days" | "template">;

const draft = (d: Partial<HabitDraft> & Pick<HabitDraft, "name" | "icon" | "kind">): HabitDraft => ({ unit: "", step: 1, target: 1, doses: [], days: WEEK, template: null, ...d });

export const BLANK: HabitDraft = draft({ name: "", icon: "pic:star", kind: "count", target: 8 });

/** Suggestions to accept or skip. The template key remembers which were. */
export const TEMPLATES: HabitDraft[] = [
  draft({ template: "water", name: "Water", icon: "pic:water", kind: "count", target: 8, unit: "glasses" }),
  draft({ template: "medicine", name: "Medicine", icon: "pic:medicine", kind: "check", doses: [{ id: "a", label: "", time: "" }] }),
  draft({ template: "no_fast_food", name: "No fast food", icon: "pic:burger", kind: "avoid" }),
];
