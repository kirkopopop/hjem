"use client";

import Link from "next/link";
import { useState } from "react";
import { useApp } from "./AppProvider";
import { HabitDaySheet } from "./HabitDaySheet";
import { HabitRows } from "./HabitRows";
import { Icon } from "./Icon";
import { PicTile } from "./Pic";
import { ProgressRing } from "./ui";
import { dayProgress, type HabitDay } from "@/lib/habits";
import { rememberView } from "@/lib/tasksView";
import { useCheckIn } from "@/lib/useHabits";

/** Home card: today's habits with one-tap check-in. Setup and history are behind the header. */
export function HabitCard({ today, now }: { today: string; now: Date }) {
  const { t, userId } = useApp();
  // Paused and unscheduled ones are loaded too, only to tell "nothing today" from "no habits yet".
  const { rows: all, act, settings, reload } = useCheckIn(today, { all: true });
  const [noting, setNoting] = useState<HabitDay | null>(null);
  if (!all || !settings) return null;
  const rows = all.filter((r) => r.state !== "off");
  const open = () => rememberView(userId, "habits");

  if (!all.length) {
    // An invitation, until a suggestion has been skipped.
    if (settings.skipped_templates.length) return null;
    return (
      <Link href="/tasks?view=habits" className="card habit-invite" onClick={open}>
        <PicTile name="water" size={44} />
        <span className="grow">
          <span className="task-title">{t("habitsStart")}</span>
          <span className="small muted">{t("habitsStartHint")}</span>
        </span>
        <Icon name="chevronRight" size={18} />
      </Link>
    );
  }
  if (!rows.length) return null;
  const { done, total } = dayProgress(rows);

  return (
    <section className="card home-card" aria-labelledby="h-habits">
      <Link href="/tasks?view=habits" className="card-head habit-head" onClick={open}>
        <span className="dial" aria-hidden="true">
          <ProgressRing value={done / total} size={34} stroke={4.5}>
            {done === total && <Icon name="check" size={16} stroke={2.6} />}
          </ProgressRing>
        </span>
        <span className="grow">
          <h2 id="h-habits">{t("habitsToday")}</h2>
          <span className="small muted">{done === total ? t("habitsAllDone") : t("doneOf", { done, total })}</span>
        </span>
        <span className="habit-lock" title={t("onlyYou")}>
          <Icon name="lock" size={14} stroke={2.2} />
          <span className="sr-only">{t("onlyYou")}</span>
        </span>
        <span className="small habit-all" aria-hidden="true">{t("seeAll")}</span>
      </Link>
      <HabitRows rows={rows} act={act} now={now} onNote={setNoting} />
      {noting && (
        <HabitDaySheet
          habitId={noting.id}
          day={noting.day}
          onClose={() => {
            setNoting(null);
            reload();
          }}
        />
      )}
    </section>
  );
}
