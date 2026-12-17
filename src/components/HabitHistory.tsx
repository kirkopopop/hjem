"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { useApp } from "./AppProvider";
import { HabitDaySheet } from "./HabitDaySheet";
import { LoadError, SkeletonRows } from "./ui";
import { useLoadState } from "@/lib/useLoadState";
import { formatShortDate } from "@/lib/dates";
import { historyCells, historyStart, weekdayName, type Cell, type DayState, type Habit } from "@/lib/habits";

const WEEK = [1, 2, 3, 4, 5, 6, 7];

/** A habit's last 30 days or 12 weeks, one square per day. Tapping a day opens it for changes. */
export function HabitHistory({ habit, today, tick, onChanged }: { habit: Habit; today: string; tick: number; onChanged: () => void }) {
  const { t, locale, userId } = useApp();
  const { failed, settle } = useLoadState();
  const [range, setRange] = useState<"30d" | "12w">("30d");
  const [states, setStates] = useState<DayState[] | null>(null);
  const [editing, setEditing] = useState<string | null>(null);

  // Twelve weeks hold the 30 days too, so switching between them needs no new load.
  const load = useCallback(async () => {
    const { data, error } = await supabase()
      .rpc("habit_day_states", { p_user: userId, p_from: historyStart("12w", today), p_to: today })
      .eq("habit_id", habit.id);
    if (settle(error)) setStates((data ?? []) as DayState[]);
  }, [userId, habit.id, today, settle]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load on opening and when something was logged
    load();
  }, [load, tick]);

  if (failed) return <LoadError compact onRetry={load} />;
  if (!states) return <SkeletonRows n={2} h={60} />;
  const cells = historyCells(states, habit.kind, historyStart(range, today), today);

  function says(c: Cell) {
    const what =
      c.state === "none" ? t("stateNone")
      : c.state === "off" ? t("stateOff")
      : habit.kind === "avoid" ? t(c.state === "missed" ? "slipped" : c.state === "open" ? "cleanSoFar" : "cleanDay")
      : habit.kind === "count" || c.target > 1 ? `${t("habitOf", { n: c.amount, target: c.target })} ${habit.unit}`.trim()
      : t(c.state === "done" ? "done" : "notDone");
    return `${formatShortDate(c.day, locale)}: ${what}${c.note ? `. ${c.note}` : ""}`;
  }

  // 30 days read like a calendar (weeks across), twelve weeks like a heatmap (weeks down), both from Monday.
  const weekday = ((new Date(`${cells[0].day}T00:00:00Z`).getUTCDay() + 6) % 7) + 1;

  return (
    <div className="habit-history">
      <div className="segmented" role="group" aria-label={t("history")}>
        {(["30d", "12w"] as const).map((r) => (
          <button key={r} type="button" aria-pressed={range === r} onClick={() => setRange(r)}>
            {t(r === "30d" ? "range30" : "range12")}
          </button>
        ))}
      </div>
      <div className={range === "30d" ? "heat-month" : "heat-weeks"}>
        {WEEK.map((d) => (
          <span key={d} className="heat-day" aria-hidden="true">{weekdayName(d, locale, range === "30d" ? "short" : "narrow")}</span>
        ))}
        {range === "30d" && weekday > 1 && <span style={{ gridColumn: `span ${weekday - 1}` }} />}
        {cells.map((c) => (
          <button
            key={c.day}
            type="button"
            className={`heat is-${c.state}${habit.kind === "avoid" && c.state === "missed" ? " is-slip" : ""}${c.day === today ? " is-today" : ""}`}
            style={{ ["--share" as string]: `${Math.round(c.share * 45)}%` }}
            disabled={c.state === "none"}
            title={says(c)}
            aria-label={says(c)}
            onClick={() => setEditing(c.day)}
          >
            {range === "30d" && <span aria-hidden="true">{Number(c.day.slice(8))}</span>}
          </button>
        ))}
      </div>
      <p className="small muted habit-hint">{t("historyTapHint")}</p>
      {editing && (
        <HabitDaySheet
          habitId={habit.id}
          day={editing}
          onClose={() => {
            setEditing(null);
            load();
            onChanged();
          }}
        />
      )}
    </div>
  );
}
