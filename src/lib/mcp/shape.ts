// Pure helpers for the connector: dates in the household's timezone, resolving
// "me" / "Tanya" / "household" to ids, and compact baby-day summaries. No I/O here.

import type { HabitDay } from "@/lib/habits";

export type Member = { id: string; name: string };

/** YYYY-MM-DD for an instant, as the wall calendar in `tz` shows it. */
export function localDate(tz: string, at: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
}

/** Minutes `tz` is ahead of UTC at the given instant (Copenhagen: 60 in winter, 120 in summer). */
function offsetMinutes(tz: string, at: Date): number {
  const name = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "longOffset" })
    .formatToParts(at)
    .find((p) => p.type === "timeZoneName")?.value;
  const m = name?.match(/GMT([+-])(\d{2}):?(\d{2})?/);
  if (!m) return 0;
  return (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] ?? 0));
}

/** UTC instant of local midnight at the start of `date` in `tz`. */
export function localMidnight(date: string, tz: string): Date {
  const [y, mo, d] = date.split("-").map(Number);
  const guess = Date.UTC(y, mo - 1, d);
  // Two passes so a DST change on that day still lands on the right instant.
  let t = guess - offsetMinutes(tz, new Date(guess)) * 60_000;
  t = guess - offsetMinutes(tz, new Date(t)) * 60_000;
  return new Date(t);
}

export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** [start, end) of a local day as ISO timestamps, for querying timestamptz columns. */
export function dayBounds(date: string, tz: string): { start: string; end: string } {
  return { start: localMidnight(date, tz).toISOString(), end: localMidnight(addDays(date, 1), tz).toISOString() };
}

/** Monday of the week containing `date` (weeks run Mon–Sun, as in the app). */
export function mondayOf(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const dow = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
  return addDays(date, -dow);
}

/** HH:MM local time of an instant. */
export function localTime(iso: string, tz: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));
}

/**
 * Resolves who something is for. "me" → the caller, "household"/"home"/"" → null (shared),
 * otherwise a member's display name (case-insensitive, first name is enough) or their id.
 */
export function resolvePerson(input: string | undefined, me: string, members: Member[]): { id: string | null } | { error: string } {
  const v = (input ?? "").trim().toLowerCase();
  if (!v || v === "household" || v === "home" || v === "everyone" || v === "shared") return { id: null };
  if (v === "me" || v === "myself" || v === "i") return { id: me };
  const first = (m: Member) => m.name.toLowerCase().split(/\s+/)[0];
  const hit =
    members.find((m) => m.id.toLowerCase() === v) ??
    members.find((m) => m.name.toLowerCase() === v) ??
    members.find((m) => first(m) === v);
  if (hit) return { id: hit.id };
  // Spelling variants ("Tanya" for "Tania"): one letter off, and only if it points at exactly one person.
  const near = members.filter((m) => v.length >= 4 && editDistance(first(m), v) <= 1);
  if (near.length === 1) return { id: near[0].id };
  return { error: `no household member called "${input}". Members: ${members.map((m) => m.name).join(", ")}, or "household".` };
}

function editDistance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]++;
    for (let j = 1; j <= b.length; j++) {
      const cur = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
  }
  return row[b.length];
}

export const nameOf =(id: string | null | undefined, members: Member[], none = "household") =>
  id ? (members.find((m) => m.id === id)?.name ?? "someone") : none;

export type BabyEvent = {
  kind: string;
  subtype: string | null;
  started_at: string;
  ended_at: string | null;
  amount: number | string | null;
  unit: string | null;
  foods: string[] | null;
  note: string | null;
  detail: Record<string, unknown> | null;
};

/** One event as a short line-like object, times local to the household. */
export function compactEvent(e: BabyEvent, tz: string) {
  const out: Record<string, unknown> = { at: localTime(e.started_at, tz), kind: e.subtype ? `${e.kind}:${e.subtype}` : e.kind };
  if (e.ended_at) out.until = localTime(e.ended_at, tz);
  else if (e.kind === "sleep") out.ongoing = true;
  if (e.amount != null) out.amount = `${Number(e.amount)}${e.unit ?? ""}`;
  if (e.foods?.length) out.foods = e.foods;
  const d = e.detail ?? {};
  for (const k of ["meal", "portion", "reaction"] as const) if (d[k] && d[k] !== "none") out[k] = d[k];
  // Per-food amounts, e.g. { Chicken: "200 g", Banana: "1 pc" }.
  const amounts = d.amounts as Record<string, { qty?: number; unit?: string }> | undefined;
  if (amounts && typeof amounts === "object") {
    const shown = Object.entries(amounts)
      .filter(([, a]) => a && Number(a.qty) > 0)
      .map(([food, a]) => [food, `${Number(a.qty)} ${a.unit === "pc" ? "pc" : "g"}`]);
    if (shown.length) out.amounts = Object.fromEntries(shown);
  }
  if (e.note) out.note = e.note;
  return out;
}

/** Totals for one local day: feeds, sleep (clipped to the day), solids, nappies. */
export function summarizeDay(events: BabyEvent[], date: string, tz: string, now: Date = new Date()) {
  const { start, end } = dayBounds(date, tz);
  const s = new Date(start).getTime();
  const e = Math.min(new Date(end).getTime(), now.getTime());
  const sum = {
    date,
    bottles: 0,
    bottle_ml: 0,
    nursing: 0,
    solids_meals: 0,
    foods: [] as string[],
    sleep_min: 0,
    nap_min: 0,
    naps: 0,
    nappies: 0,
    meds: [] as string[],
  };
  const foods = new Set<string>();
  for (const ev of events) {
    const t0 = new Date(ev.started_at).getTime();
    const inDay = t0 >= s && t0 < new Date(end).getTime();
    if (ev.kind === "sleep") {
      const t1 = ev.ended_at ? new Date(ev.ended_at).getTime() : now.getTime();
      const mins = Math.max(0, Math.round((Math.min(t1, e) - Math.max(t0, s)) / 60_000));
      sum.sleep_min += mins;
      if (ev.subtype === "nap") {
        sum.nap_min += mins;
        if (inDay) sum.naps++;
      }
      continue;
    }
    if (!inDay) continue;
    if (ev.kind === "bottle") {
      sum.bottles++;
      if (ev.unit === "ml" && ev.amount != null) sum.bottle_ml += Number(ev.amount);
    } else if (ev.kind === "nursing") sum.nursing++;
    else if (ev.kind === "solids") {
      sum.solids_meals++;
      (ev.foods ?? []).forEach((f) => foods.add(f));
    } else if (ev.kind === "nappy") sum.nappies++;
    else if (ev.kind === "med") sum.meds.push(ev.subtype ?? "med");
  }
  sum.foods = [...foods];
  // Drop zero/empty fields so the JSON stays short.
  return Object.fromEntries(Object.entries(sum).filter(([, v]) => (Array.isArray(v) ? v.length : v !== 0)));
}

/** A habit by id or name; part of the name will do if it fits only one. */
export function findHabit(input: string, habits: HabitDay[]): { habit: HabitDay } | { error: string } {
  const v = input.trim().toLowerCase();
  const exact = habits.filter((h) => h.id === v || h.name.toLowerCase() === v);
  const hits = exact.length ? exact : habits.filter((h) => v && (h.name.toLowerCase().includes(v) || v.includes(h.name.toLowerCase())));
  if (hits.length === 1) return { habit: hits[0] };
  const names = (hits.length ? hits : habits).map((h) => (hits.length ? `"${h.name}" (${h.id})` : `"${h.name}"`)).join(", ");
  if (hits.length) return { error: `"${input}" fits more than one habit: ${names}.` };
  return { error: habits.length ? `No habit called "${input}". Yours: ${names}.` : "You have no habits yet. Add them in the app, under Tasks → My habits." };
}

/** One habit's day, for Claude. "clean" is an avoid habit without a slip. */
export function habitOut(h: HabitDay) {
  const several = h.kind === "check" && h.doses.length > 1;
  const doses = several ? h.doses.map((d, i) => ({ dose: d.label || `Dose ${i + 1}`, time: d.time || undefined, done: h.doses_done.includes(d.id) })) : undefined;
  return {
    id: h.id,
    name: h.name,
    type: h.kind,
    date: h.day,
    status: h.kind === "avoid" ? (h.amount > 0 ? "slipped" : "clean") : h.state === "done" ? "done" : "not done",
    progress: h.kind === "count" ? `${h.amount} of ${h.target} ${h.unit}`.trim() : several ? `${h.amount} of ${h.target}` : undefined,
    doses,
    day_off: h.state === "off",
    note: h.note,
    streak: h.streak,
    best_streak: h.best_streak,
  };
}
