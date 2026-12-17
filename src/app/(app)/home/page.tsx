"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { useApp } from "@/components/AppProvider";
import { Avatar, Icon } from "@/components/Icon";
import { EventRow } from "@/components/EventRow";
import { BabyCard } from "@/components/BabyCard";
import { CleaningCard, useCleaning } from "@/components/CleaningCard";
import { HabitCard } from "@/components/HabitCard";
import { WhoPicker } from "@/components/WhoPicker";
import { EmptyState, LoadError, ProgressRing, SkeletonRows } from "@/components/ui";
import { HomeScene } from "@/components/HomeScene";
import { reload as reloadBaby } from "@/baby/store";
import { useBaby } from "@/baby/useBaby";
import { dur } from "@/baby/util";
import { eventsOnDay, useCalendarData, useHiddenCalendars } from "@/lib/calendar";
import { addDays, daysFromToday, formatDayMonth, intlLocale, localISODate } from "@/lib/dates";
import { compareTasks } from "@/lib/tasks";
import { useCheckIn } from "@/lib/useHabits";
import { useLiveSync } from "@/lib/useLiveSync";
import { useLoadState } from "@/lib/useLoadState";
import type { Task } from "@/lib/types";

function greetingKey(h: number) {
  if (h >= 5 && h < 12) return "greetMorning" as const;
  if (h >= 12 && h < 18) return "greetAfternoon" as const;
  if (h >= 18 && h < 23) return "greetEvening" as const;
  return "greetLate" as const;
}

export default function HomePage() {
  const { t, locale, userId, profile, household, member, notify, fail, celebrate } = useApp();
  const hid = household?.id;
  const [now, setNow] = useState(() => new Date());
  const today = localISODate(now);
  const tomorrow = addDays(today, 1);
  const { calendars, events, loaded: calLoaded, failed: calFailed, reload: reloadCalendar } = useCalendarData(today, tomorrow);
  const { hidden } = useHiddenCalendars();
  const { failed: cleaningFailed, ...cleaning } = useCleaning();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [doneToday, setDoneToday] = useState(0);
  const { loaded, failed, settle } = useLoadState();
  const [leaving, setLeaving] = useState<string[]>([]);
  const [picking, setPicking] = useState<{ task: Task; el: Element | null } | null>(null);
  const isDevice = member(userId)?.role === "device";
  // Paused and unscheduled habits are loaded too, only to tell "nothing today" from "no habits yet".
  const checkIn = useCheckIn(today, { all: true, off: isDevice });
  const baby = useBaby();

  // Clock: refresh every 20 seconds.
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 20_000);
    return () => clearInterval(id);
  }, []);

  const load = useCallback(async () => {
    if (!hid) return;
    const sb = supabase();
    const midnight = new Date();
    midnight.setHours(0, 0, 0, 0);
    const [open, done] = await Promise.all([
      sb.from("tasks").select("*").eq("household_id", hid).neq("status", "done").lte("due_date", today),
      sb
        .from("tasks")
        .select("id", { count: "exact", head: true })
        .eq("household_id", hid)
        .eq("status", "done")
        .gte("completed_at", midnight.toISOString()),
    ]);
    if (!settle(open.error ?? done.error)) return;
    setTasks((open.data ?? []) as Task[]);
    setDoneToday(done.count ?? 0);
  }, [hid, today, settle]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load on mount (and again after midnight)
    load();
  }, [load]);

  useLiveSync(hid, "home", { tasks: load }, { delay: 200 });

  async function complete(task: Task, by: string | null, el: Element | null) {
    celebrate(el);
    setLeaving((l) => [...l, task.id]);
    setDoneToday((n) => n + 1);
    setTimeout(() => {
      setTasks((prev) => prev.filter((x) => x.id !== task.id));
      setLeaving((l) => l.filter((x) => x !== task.id));
    }, 260);
    const { error } = await supabase()
      .from("tasks")
      .update({ status: "done", completed_by: by ?? userId })
      .eq("id", task.id);
    if (error) {
      fail(error.message);
      load();
      return;
    }
    // The row leaves the list, so offer a way back. For a repeating task, reopening it also
    // removes the next copy that finishing created (tasks_after_reopen in the database).
    notify(t("niceDone"), {
      undo: async () => {
        setTasks((prev) => (prev.some((x) => x.id === task.id) ? prev : [...prev, task]));
        setDoneToday((n) => Math.max(0, n - 1));
        const { error: undoError } = await supabase()
          .from("tasks")
          .update({ status: task.status, completed_at: null, completed_by: null })
          .eq("id", task.id);
        if (undoError) fail(undoError.message);
        load();
      },
    });
  }

  // ----- Derived views -----
  const byCal = useMemo(() => new Map(calendars.map((c) => [c.id, c])), [calendars]);
  const shownEvents = events.filter((e) => byCal.get(e.calendar_id)?.visible && !hidden.includes(e.calendar_id));
  // All-day events that run for several days are shown once ("until Friday"), not repeated under every day.
  const multiDay = (e: (typeof events)[number]) => e.all_day && new Date(e.ends_at).getTime() - new Date(e.starts_at).getTime() > 36 * 3_600_000;
  const ongoing = eventsOnDay(shownEvents, today).filter(multiDay);
  const ongoingIds = new Set(ongoing.map((e) => e.id));
  // Each event shows once: what is over is gone, and one running past midnight stays under today.
  const seen = new Set(ongoingIds);
  const agenda = [today, tomorrow]
    .map((d) => {
      const list = eventsOnDay(shownEvents, d).filter((e) => !seen.has(e.id) && (e.all_day || new Date(e.ends_at) > now));
      list.forEach((e) => seen.add(e.id));
      return { d, list };
    })
    .filter((x) => x.list.length);

  // Due today, plus anything overdue.
  const todayTasks = [...tasks].sort(compareTasks);

  function renderTask(task: Task) {
    const who = member(task.assignee_id);
    const overdue = task.due_date && daysFromToday(task.due_date) < 0;
    return (
      <li key={task.id} className={`home-task${leaving.includes(task.id) ? " is-leaving" : ""}`}>
        <button
          type="button"
          className={`check${task.status === "doing" ? " doing" : ""}`}
          aria-label={t("markDone", { title: task.title })}
          onClick={(e) => {
            const el = e.currentTarget;
            if (isDevice) setPicking({ task, el });
            else complete(task, null, el);
          }}
        />
        <span className="grow" style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <span className="task-title" style={{ fontSize: 15 }}>
            {task.priority === "high" && (
              <span className="prio-flag" title={t("highPriority")}>
                <Icon name="flag" size={13} stroke={2.4} />
                <span className="sr-only">{t("highPriority")}: </span>
              </span>
            )}
            {task.is_private && (
              <span className="prio-flag" title={t("privateTask")} style={{ color: "var(--muted)" }}>
                <Icon name="lock" size={13} stroke={2.4} />
                <span className="sr-only">{t("privateTask")}: </span>
              </span>
            )}
            {task.title}
          </span>
          {overdue && <span className="small" style={{ color: "var(--danger-ink)" }}>{t("overdue")}</span>}
        </span>
        {who ? (
          <Avatar name={who.profile.display_name} color={who.profile.color} size={26} />
        ) : (
          <span className="chip unclaimed-chip">{t("unclaimedHint")}</span>
        )}
      </li>
    );
  }

  const clock = new Intl.DateTimeFormat(intlLocale(locale), { hour: "2-digit", minute: "2-digit" }).format(now);
  const dateLong = new Intl.DateTimeFormat(intlLocale(locale), { weekday: "long", day: "numeric", month: "long" }).format(now);
  const greeting = t(greetingKey(now.getHours()));
  const title = !isDevice && profile?.display_name ? t("greetName", { greeting, name: profile.display_name }) : greeting;
  const openToday = todayTasks.filter((x) => !leaving.includes(x.id)).length;
  const totalToday = openToday + doneToday;

  // The event that is on now or next today gets a "Now" or "in 40m" next to it.
  const upNext = agenda.find((x) => x.d === today)?.list.find((e) => !e.all_day);
  const untilNext = upNext ? new Date(upNext.starts_at).getTime() - now.getTime() : 0;
  const soon = untilNext > 0 ? t("inTime", { time: dur(untilNext) }) : t("happeningNow");

  // A card with nothing in it is left out; when both are empty, one line says so.
  const showTasks = !failed && (!loaded || todayTasks.length > 0 || doneToday > 0);
  const showAgenda = !calFailed && (!calLoaded || agenda.length > 0 || ongoing.length > 0);

  // What couldn't be loaded is named in one place, rather than left out as if there were none.
  const missing = [
    failed && { name: t("tasks"), load },
    calFailed && { name: t("navCalendar"), load: reloadCalendar },
    cleaningFailed && { name: t("cleaning"), load: cleaning.load },
    checkIn.failed && { name: t("myHabits"), load: checkIn.reload },
    baby.error === "load" && { name: t("navBaby"), load: reloadBaby },
  ].filter((x) => !!x);

  return (
    <div className="home">
      <section className="hero" aria-labelledby="h-hello">
        <HomeScene now={now} />
        <h1 id="h-hello" className="hero-title">{title}</h1>
        <p className="hero-date">
          <span>{dateLong}</span>
          <span className="hero-clock">{clock}</span>
        </p>
      </section>

      <div className="home-grid">
        <div className="home-col">
          <BabyCard />
          <CleaningCard {...cleaning} today={today} />
        </div>
        <div className="home-col">
          {missing.length > 0 && (
            <section className="card home-card">
              <LoadError
                compact
                hint={t("loadFailedParts", { parts: missing.map((x) => x.name).join(", ") })}
                onRetry={async () => {
                  await Promise.all(missing.map((x) => x.load()));
                }}
              />
            </section>
          )}
          {!isDevice && <HabitCard checkIn={checkIn} now={now} />}
          {showTasks && (
            <section className="card home-card" aria-labelledby="h-tasks">
              <div className="card-head">
                {loaded && totalToday > 0 && (
                  <span className="dial" aria-hidden="true">
                    <ProgressRing value={doneToday / totalToday} size={34} stroke={4.5}>
                      {openToday === 0 && <Icon name="check" size={16} stroke={2.6} />}
                    </ProgressRing>
                  </span>
                )}
                <span className="grow">
                  <h2 id="h-tasks">{t("tasksToday")}</h2>
                  {loaded && <span className="small muted">{t("doneOf", { done: doneToday, total: totalToday })}</span>}
                </span>
                <Link href="/tasks" className="small">{t("seeAll")}</Link>
              </div>
              {!loaded && <SkeletonRows n={2} h={50} />}
              {todayTasks.length > 0 && <ul className="home-list">{todayTasks.map(renderTask)}</ul>}
            </section>
          )}
          {showAgenda && (
            <section className="card home-card" aria-labelledby="h-agenda">
              <div className="card-head">
                <h2 id="h-agenda">{t("navCalendar")}</h2>
                <Link href="/calendar" className="small">{t("seeAll")}</Link>
              </div>
              {!calLoaded && <SkeletonRows n={2} h={44} />}
              {ongoing.length > 0 && (
                <ul className="ongoing" aria-label={t("ongoing")}>
                  {ongoing.map((e) => (
                    <li key={e.id}>
                      <span className="ev-dot" style={{ background: byCal.get(e.calendar_id)?.color ?? "#8a9693" }} aria-hidden="true" />
                      <span className="grow">{e.title || "—"}</span>
                      <span className="ongoing-until">{t("untilDate", { date: formatDayMonth(addDays(e.ends_at.slice(0, 10), -1), locale) })}</span>
                    </li>
                  ))}
                </ul>
              )}
              {agenda.map(({ d, list }) => (
                <div key={d} className="agenda-day">
                  <h3 className="mini-label">{t(d === today ? "today" : "tomorrow")}</h3>
                  {list.map((e) => (
                    <EventRow key={e.id} event={e} calendar={byCal.get(e.calendar_id)} compact soon={e === upNext ? soon : undefined} />
                  ))}
                </div>
              ))}
            </section>
          )}
          {!showTasks && !showAgenda && !missing.length && (
            <section className="card home-card">
              <EmptyState compact pics={["plant"]} title={t("allClearTitle")} hint={t("homeClear")} />
            </section>
          )}
        </div>
      </div>

      {picking && (
        <WhoPicker
          onClose={() => setPicking(null)}
          onPick={(uid) => {
            const { task, el } = picking;
            setPicking(null);
            complete(task, uid, el);
          }}
        />
      )}
    </div>
  );
}
