"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { useApp } from "./AppProvider";
import { HabitDaySheet } from "./HabitDaySheet";
import { HabitHistory } from "./HabitHistory";
import { HabitIcon, HabitName, HabitRows } from "./HabitRows";
import { HabitSheet } from "./HabitSheet";
import { Icon } from "./Icon";
import { ReminderRow } from "./ReminderRow";
import { EmptyState, LoadError, ProgressRing, SkeletonRows } from "./ui";
import { addDays, formatWeekday, localISODate, mondayOf } from "@/lib/dates";
import { TEMPLATES, scheduleOf, weekCompletion, weekdayName, type DayState, type Habit, type HabitDay, type HabitDraft } from "@/lib/habits";
import { useCheckIn } from "@/lib/useHabits";
import { useLiveSync } from "@/lib/useLiveSync";
import { useLoadState } from "@/lib/useLoadState";

type StreakRow = { habit_id: string; current: number; best: number };

/** My habits: check in for today or yesterday, the week, setup and history. Only ever your own. */
export function HabitsView() {
  const { t, locale, userId, fail } = useApp();
  const [now, setNow] = useState(() => new Date());
  const today = localISODate(now);
  const [late, setLate] = useState(false);
  const day = late ? addDays(today, -1) : today;

  const { failed, settle } = useLoadState();
  const { failed: statsFailed, settle: settleStats } = useLoadState();
  const [habits, setHabits] = useState<Habit[] | null>(null);
  const [streaks, setStreaks] = useState<Map<string, StreakRow>>(new Map());
  const [week, setWeek] = useState<DayState[]>([]);
  const [tick, setTick] = useState(0);
  const [editing, setEditing] = useState<Habit | "new" | null>(null);
  const [start, setStart] = useState<HabitDraft | undefined>();
  const [opened, setOpened] = useState<string | null>(null);
  const [noting, setNoting] = useState<HabitDay | null>(null);
  const [sorting, setSorting] = useState(false);
  const [showArchived, setShowArchived] = useState(false);

  // The clock moves the day over at midnight and turns doses gold when due.
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 20_000);
    return () => clearInterval(id);
  }, []);

  const loadStats = useCallback(async () => {
    const sb = supabase();
    const [s, w] = await Promise.all([
      sb.rpc("habit_streaks", { p_user: userId }),
      sb.rpc("habit_day_states", { p_user: userId, p_from: mondayOf(today), p_to: today }),
    ]);
    if (!settleStats(s.error ?? w.error)) return;
    setStreaks(new Map(((s.data ?? []) as StreakRow[]).map((x) => [x.habit_id, x])));
    setWeek((w.data ?? []) as DayState[]);
    setTick((n) => n + 1);
  }, [userId, today, settleStats]);
  const loadHabits = useCallback(async () => {
    const { data, error } = await supabase().from("habits").select("*").order("position").order("created_at");
    if (settle(error)) setHabits((data ?? []) as Habit[]);
  }, [settle]);

  const checkIn = useCheckIn(day, { onLogged: loadStats });
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load on mount, and again after midnight
    loadHabits();
    loadStats();
  }, [loadHabits, loadStats]);

  function refresh() {
    loadHabits();
    loadStats();
    checkIn.reload();
  }
  useLiveSync(userId, "my-habits", { habits: refresh, habit_logs: loadStats }, { column: "user_id" });

  if (failed || statsFailed) return <LoadError onRetry={async () => { await Promise.all([loadHabits(), loadStats(), checkIn.reload()]); }} />;
  if (!habits) return <SkeletonRows n={4} h={64} />;

  const active = habits.filter((h) => !h.archived_at);
  const archived = habits.filter((h) => h.archived_at);
  const nextPosition = Math.max(0, ...habits.map((h) => h.position)) + 1000;
  const skipped = checkIn.settings?.skipped_templates ?? [];
  const suggestions = checkIn.settings ? TEMPLATES.filter((x) => !skipped.includes(x.template!) && !habits.some((h) => h.template === x.template)) : [];
  const w = weekCompletion(week.filter((s) => active.some((h) => h.id === s.habit_id)), today);

  async function skip(key: string) {
    const next = [...skipped, key];
    checkIn.setSettings((s) => s && { ...s, skipped_templates: next });
    const { error } = await supabase().from("habit_settings").upsert({ user_id: userId, skipped_templates: next });
    if (error) fail(error.message);
  }
  async function restore(h: Habit) {
    const { error } = await supabase().from("habits").update({ archived_at: null }).eq("id", h.id);
    if (error) fail(error.message);
    refresh();
  }
  /** Swaps a habit with its neighbour and renumbers, so the order also holds on Home and other devices. */
  async function move(i: number, by: -1 | 1) {
    const list = [...active];
    [list[i], list[i + by]] = [list[i + by], list[i]];
    const placed = list.map((h, n) => ({ ...h, position: (n + 1) * 1000 }));
    const changed = placed.filter((h, n) => h.position !== list[n].position);
    setHabits([...placed, ...archived]);
    const results = await Promise.all(changed.map((h) => supabase().from("habits").update({ position: h.position }).eq("id", h.id)));
    const failed = results.find((r) => r.error);
    if (failed?.error) fail(failed.error.message);
    checkIn.reload();
  }
  function add(from?: HabitDraft) {
    setStart(from);
    setEditing("new");
  }

  function about(h: Habit) {
    const s = scheduleOf(h.days);
    const when = !s ? t("everyDay") : typeof s === "string" ? t(s) : s.map((d) => weekdayName(d, locale)).join(", ");
    const times = h.doses.map((d) => [d.label, d.time].filter(Boolean).join(" ")).filter(Boolean).join(", ");
    const what =
      h.kind === "count" ? `${h.target} ${h.unit}`.trim()
      : h.kind === "avoid" ? t("kind_avoid")
      : times || (h.doses.length > 1 ? `${h.doses.length}×` : t("kind_check"));
    return [h.paused_at && t("habitPaused"), what, when].filter(Boolean).join(" · ");
  }

  return (
    <div className="habits">
      <p className="small muted habits-private">
        <Icon name="lock" size={14} stroke={2.2} />
        {t("onlyYou")}
      </p>

      {suggestions.length > 0 && (
        <section className="card home-card" aria-labelledby="h-suggest">
          <div className="card-head">
            <h2 id="h-suggest">{t("habitsSuggested")}</h2>
          </div>
          <ul className="home-list">
            {suggestions.map((x) => (
              <li key={x.template} className="home-task">
                <span className="pic-tile habit-tile"><HabitIcon icon={x.icon} size={34} /></span>
                <span className="habit-main">
                  <span className="task-title">{x.name}</span>
                  <span className="small muted">{t(`tpl_${x.template}` as "tpl_water")}</span>
                </span>
                <button type="button" className="btn small ghost habit-skip" aria-label={t("habitSkipNamed", { name: x.name })} onClick={() => skip(x.template!)}>
                  {t("habitSkip")}
                </button>
                <button type="button" className="btn small soft" aria-label={t("habitUseNamed", { name: x.name })} onClick={() => add(x)}>
                  {t("habitUse")}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {active.length === 0 && suggestions.length === 0 && <EmptyState pics={["water", "medicine", "gym"]} title={t("habitsNone")} hint={t("habitsNoneHint")} />}

      {active.length > 0 && (
        <div className="habits-top">
          <section className="card home-card" aria-labelledby="h-checkin">
            <div className="card-head">
              <h2 id="h-checkin">{t("checkIn")}</h2>
              <div className="segmented habit-when" role="group" aria-label={t("checkIn")}>
                <button type="button" aria-pressed={late} onClick={() => setLate(true)}>{t("yesterday")}</button>
                <button type="button" aria-pressed={!late} onClick={() => setLate(false)}>{t("today")}</button>
              </div>
            </div>
            {checkIn.failed ? (
              <LoadError compact onRetry={checkIn.reload} />
            ) : checkIn.rows?.length === 0 ? (
              <p className="small muted habit-hint">{t("habitsNothingOn")}</p>
            ) : (
              <HabitRows rows={checkIn.rows} act={checkIn.act} now={late ? null : now} onNote={setNoting} />
            )}
          </section>

          <section className="card home-card" aria-labelledby="h-week">
            <div className="card-head">
              <span className="dial">
                <ProgressRing value={(w.pct ?? 0) / 100} size={62} stroke={6}>
                  <span className="habit-pct">{w.pct === null ? "–" : `${w.pct}%`}</span>
                </ProgressRing>
              </span>
              <span className="grow">
                <h2 id="h-week">{t("habitsThisWeek")}</h2>
                <span className="small muted">{w.pct === null ? t("habitsWeekEmpty") : t("doneOf", { done: w.done, total: w.total })}</span>
              </span>
            </div>
            <ul className="habit-week">
              {w.days.map((d, i) => (
                <li key={d.day} aria-current={d.day === today ? "date" : undefined}>
                  <span className="sr-only">{t("habitsWeekDay", { day: formatWeekday(d.day, locale), done: d.done, total: d.total })}</span>
                  <span className="habit-bar" aria-hidden="true"><i style={{ height: `${d.total ? (d.done / d.total) * 100 : 0}%` }} /></span>
                  <span aria-hidden="true">{weekdayName(i + 1, locale)}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}

      {active.some((h) => h.doses.some((d) => d.time)) && (
        <section className="card habit-reminders">
          <ReminderRow />
        </section>
      )}

      {active.length > 0 && (
        <div className="row habits-bar">
          <h2 className="section-label">{t("myHabits")}</h2>
          <span className="grow" />
          {active.length > 1 && (
            <button type="button" className="btn small ghost" onClick={() => setSorting((v) => !v)}>
              {t(sorting ? "done" : "reorder")}
            </button>
          )}
        </div>
      )}

      <ul className="habit-cards">
        {active.map((h, i) => {
          const s = streaks.get(h.id);
          const isOpen = opened === h.id && !sorting;
          return (
            <li key={h.id} className={`card habit-card${h.paused_at ? " is-paused" : ""}`}>
              <div className="row">
                <button type="button" className="habit-open" aria-expanded={isOpen} disabled={sorting} onClick={() => setOpened(isOpen ? null : h.id)}>
                  <span className="pic-tile habit-tile"><HabitIcon icon={h.icon} size={34} /></span>
                  <span className="habit-main">
                    <HabitName name={h.name} streak={s?.current ?? 0} />
                    <span className="small muted">{about(h)}</span>
                  </span>
                  {!sorting && <Icon name={isOpen ? "chevronUp" : "chevronDown"} size={18} />}
                </button>
                {sorting ? (
                  <>
                    <button type="button" className="icon-btn" aria-label={t("moveUp", { name: h.name })} disabled={i === 0} onClick={() => move(i, -1)}>
                      <Icon name="chevronUp" size={20} />
                    </button>
                    <button type="button" className="icon-btn" aria-label={t("moveDown", { name: h.name })} disabled={i === active.length - 1} onClick={() => move(i, 1)}>
                      <Icon name="chevronDown" size={20} />
                    </button>
                  </>
                ) : (
                  <button type="button" className="icon-btn" aria-label={`${t("habitEdit")}: ${h.name}`} onClick={() => setEditing(h)}>
                    <Icon name="edit" size={19} />
                  </button>
                )}
              </div>
              {isOpen && (
                <>
                  <dl className="habit-stats">
                    {([["streakNow", s?.current ?? 0], ["streakBest", s?.best ?? 0]] as const).map(([k, n]) => (
                      <div key={k}>
                        <dt>{t(k)}</dt>
                        <dd><b>{n}</b> {t(n === 1 ? "days1" : "daysN")}</dd>
                      </div>
                    ))}
                  </dl>
                  <HabitHistory habit={h} today={today} tick={tick} onChanged={refresh} />
                </>
              )}
            </li>
          );
        })}
      </ul>

      {archived.length > 0 && (
        <section>
          <button type="button" className="show-more" aria-expanded={showArchived} onClick={() => setShowArchived((v) => !v)}>
            {t("habitArchived")} ({archived.length})
          </button>
          {showArchived && (
            <ul className="habit-cards">
              {archived.map((h) => (
                <li key={h.id} className="card habit-card is-paused row">
                  <span className="pic-tile habit-tile"><HabitIcon icon={h.icon} size={34} /></span>
                  <span className="task-title grow">{h.name}</span>
                  <button type="button" className="btn small soft" onClick={() => restore(h)}>{t("habitRestore")}</button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <button type="button" className="fab" onClick={() => add()}>
        <Icon name="plus" size={20} stroke={2.2} />
        {t("habitNew")}
      </button>

      {editing && (
        <HabitSheet
          habit={editing === "new" ? null : editing}
          start={start}
          nextPosition={nextPosition}
          onClose={() => {
            setEditing(null);
            setStart(undefined);
            refresh();
          }}
        />
      )}
      {noting && (
        <HabitDaySheet
          habitId={noting.id}
          day={noting.day}
          onClose={() => {
            setNoting(null);
            refresh();
          }}
        />
      )}
    </div>
  );
}
