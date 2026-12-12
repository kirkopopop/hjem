"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { useApp } from "@/components/AppProvider";
import { Avatar, Icon } from "@/components/Icon";
import { EventRow } from "@/components/EventRow";
import { BabyCard } from "@/components/BabyCard";
import { EventSheet } from "@/components/EventSheet";
import { TaskSheet } from "@/components/TaskSheet";
import { WhoPicker } from "@/components/WhoPicker";
import { RecipeArt } from "@/components/RecipeBits";
import { EmptyState, SkeletonRows } from "@/components/ui";
import { eventsOnDay, useCalendarData, useHiddenCalendars } from "@/lib/calendar";
import { addDays, daysFromToday, formatDayMonth, formatWeekday, intlLocale, localISODate } from "@/lib/dates";
import { compareTasks } from "@/lib/tasks";
import { useLiveSync } from "@/lib/useLiveSync";
import { MealSheet } from "@/components/MealSheet";
import type { Meal, MealSlot, Recipe, Task } from "@/lib/types";

const SLOTS: MealSlot[] = ["breakfast", "lunch", "dinner"];

const AGENDA_DAYS = 4;
const MAX_EVENTS = 9;
const UNDATED_SHOWN = 8;

function greetingKey(h: number) {
  if (h >= 5 && h < 12) return "greetMorning" as const;
  if (h >= 12 && h < 18) return "greetAfternoon" as const;
  if (h >= 18 && h < 23) return "greetEvening" as const;
  return "greetLate" as const;
}

export default function HomePage() {
  const { t, locale, userId, profile, household, members, member, notify, fail, celebrate } = useApp();
  const hid = household?.id;
  const [now, setNow] = useState(() => new Date());
  const today = localISODate(now);
  const agendaDays = useMemo(() => Array.from({ length: AGENDA_DAYS }, (_, i) => addDays(today, i)), [today]);
  const { calendars, events, loaded: calLoaded } = useCalendarData(today, agendaDays[AGENDA_DAYS - 1]);
  const { hidden } = useHiddenCalendars();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [doneToday, setDoneToday] = useState(0);
  const [meals, setMeals] = useState<Meal[]>([]);
  const [art, setArt] = useState<Record<string, Pick<Recipe, "image_url" | "title">>>({});
  const [planning, setPlanning] = useState<{ meal: Meal | null; slot: MealSlot } | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [leaving, setLeaving] = useState<string[]>([]);
  const [picking, setPicking] = useState<{ task: Task; el: Element | null } | null>(null);
  const [sheet, setSheet] = useState<"task" | "event" | null>(null);
  const isDevice = member(userId)?.role === "device";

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
    const [tk, dn, ml] = await Promise.all([
      sb.from("tasks").select("*").eq("household_id", hid).neq("status", "done"),
      sb
        .from("tasks")
        .select("id", { count: "exact", head: true })
        .eq("household_id", hid)
        .eq("status", "done")
        .gte("completed_at", midnight.toISOString()),
      sb.from("meals").select("*").eq("household_id", hid).eq("date", today).order("created_at"),
    ]);
    const mealRows = (ml.data ?? []) as Meal[];
    setTasks((tk.data ?? []) as Task[]);
    setDoneToday(dn.count ?? 0);
    setMeals(mealRows);
    setLoaded(true);
    const ids = [...new Set(mealRows.map((m) => m.recipe_id).filter(Boolean))] as string[];
    if (ids.length) {
      const { data } = await sb.from("recipes").select("id, title, image_url").in("id", ids);
      setArt(Object.fromEntries((data ?? []).map((r: Pick<Recipe, "id" | "title" | "image_url">) => [r.id, r])));
    }
  }, [hid, today]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load on mount (and again after midnight)
    load();
  }, [load]);

  useLiveSync(hid, "home", { tasks: load, meals: load }, { delay: 200 });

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
  const todayTimed = eventsOnDay(shownEvents, today).filter((e) => !e.all_day);
  // What is on now or next today, and how Oscar is doing, said in words.
  const hm = (d: Date | string) => new Intl.DateTimeFormat(intlLocale(locale), { hour: "2-digit", minute: "2-digit" }).format(new Date(d));
  const nowEvent = todayTimed.find((e) => new Date(e.starts_at) <= now && new Date(e.ends_at) > now);
  const nextEvent = todayTimed.filter((e) => new Date(e.starts_at) > now).sort((x, y) => +new Date(x.starts_at) - +new Date(y.starts_at))[0];
  const eventLine = nowEvent
    ? t("heroNow", { title: nowEvent.title, time: hm(nowEvent.ends_at) })
    : nextEvent
      ? t("heroNext", { title: nextEvent.title, time: hm(nextEvent.starts_at) })
      : t("heroNoEvents");
  let budget = MAX_EVENTS;
  const agenda = agendaDays
    .map((d) => {
      let list = eventsOnDay(shownEvents, d).filter((e) => !ongoingIds.has(e.id));
      if (d === today) list = list.filter((e) => e.all_day || new Date(e.ends_at) > now);
      list = list.slice(0, Math.max(budget, 0));
      budget -= list.length;
      return { d, list };
    })
    .filter((x) => x.list.length);

  // Due today or overdue; undated tasks get their own list underneath.
  const todayTasks = tasks
    .filter((x) => x.due_date && daysFromToday(x.due_date) <= 0)
    .sort(compareTasks);
  const undatedAll = tasks.filter((x) => !x.due_date).sort(compareTasks);
  const undatedTasks = undatedAll.slice(0, UNDATED_SHOWN);
  const undatedHidden = undatedAll.length - undatedTasks.length;
  const openToday = todayTasks.filter((x) => !leaving.includes(x.id)).length;
  const totalToday = openToday + doneToday;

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

  const mealsIn = (slot: MealSlot) => meals.filter((m) => m.date === today && m.slot === slot);

  const dayLabel = (iso: string) => {
    const n = daysFromToday(iso);
    if (n === 0) return t("today");
    if (n === 1) return t("tomorrow");
    return `${formatWeekday(iso, locale)} · ${formatDayMonth(iso, locale)}`;
  };
  const clock = new Intl.DateTimeFormat(intlLocale(locale), { hour: "2-digit", minute: "2-digit" }).format(now);
  const dateLong = new Intl.DateTimeFormat(intlLocale(locale), { weekday: "long", day: "numeric", month: "long" }).format(now);
  const people = members.filter((m) => m.role !== "device");
  const greeting = t(greetingKey(now.getHours()));
  const title = !isDevice && profile?.display_name ? t("greetName", { greeting, name: profile.display_name }) : greeting;
  const leftLine =
    totalToday === 0 ? t("heroNothing") : openToday === 0 ? t("heroAllDone") : openToday === 1 ? t("heroLeftOne") : t("heroLeft", { n: openToday });

  return (
    <div className="home">
      <section className="hero" aria-labelledby="h-hello">
        <div>
          <span className="hero-eyebrow">
            <span>{dateLong}</span>
            <span aria-hidden="true">·</span>
            <span className="hero-clock">{clock}</span>
          </span>
          <h1 id="h-hello" className="hero-title">{title}</h1>
          <p className="hero-sub">
            <span>
              <Icon name="check" size={15} stroke={2.4} />
              {loaded ? leftLine : t("loading")}
            </span>
          </p>
        </div>
        <div className="hero-people" aria-hidden="true">
          {people.map((m) => (
            <Avatar key={m.user_id} name={m.profile.display_name} color={m.profile.color} size={34} />
          ))}
        </div>
        {/* What's on now or next; the baby's state lives in its own card below, with the button that changes it. */}
        <div className="hero-next">
          <Link href="/calendar">
            <Icon name="calendar" size={16} stroke={2} />
            <span>{calLoaded ? eventLine : t("loading")}</span>
          </Link>
        </div>
        <div className="quick" role="group" aria-label={t("quickActions")}>
          <button type="button" className="quick-btn primary" onClick={() => setSheet("task")}>
            <Icon name="plus" size={18} stroke={2.3} />
            {t("newTask")}
          </button>
          {calendars.some((c) => c.visible && c.can_write) && (
            <button type="button" className="quick-btn" onClick={() => setSheet("event")}>
              <Icon name="calendar" size={18} />
              {t("addEvent")}
            </button>
          )}
          <Link href="/meals" className="quick-btn">
            <Icon name="meals" size={18} />
            {t("quickMeal")}
          </Link>
          <Link href="/meals?view=groceries" className="quick-btn">
            <Icon name="cart" size={18} />
            {t("groceries")}
          </Link>
        </div>
      </section>

      <div className="home-grid stagger">
        <section className="card home-card home-agenda" aria-labelledby="h-agenda">
          <div className="card-head">
            <h2 id="h-agenda">{t("agenda")}</h2>
            <Link href="/calendar" className="small">{t("seeAll")}</Link>
          </div>
          {!calLoaded ? (
            <SkeletonRows n={3} h={44} />
          ) : calendars.length === 0 ? (
            <EmptyState
              compact
              icon="calendar"
              title={t("noCalendarsYet")}
              action={!isDevice ? <Link href="/settings#calendars" className="btn small soft">{t("connectGoogle")}</Link> : undefined}
            />
          ) : agenda.length === 0 && ongoing.length === 0 ? (
            <EmptyState compact icon="sun" title={t("noEvents")} />
          ) : (
            <>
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
              <div key={d} className="stack" style={{ gap: 6 }}>
                <h3 className="mini-label">{dayLabel(d)}</h3>
                {list.map((e) => (
                  <EventRow key={`${e.id}-${d}`} event={e} calendar={byCal.get(e.calendar_id)} compact />
                ))}
              </div>
            ))}
            </>
          )}
        </section>

        <section className="card home-card home-tasks" aria-labelledby="h-tasks">
          <div className="card-head">
            <h2 id="h-tasks">{t("tasksToday")}</h2>
            <Link href="/tasks" className="small">{t("openTasks", { n: tasks.length })}</Link>
          </div>
          {!loaded ? (
            <SkeletonRows n={3} h={50} />
          ) : todayTasks.length === 0 ? (
            <EmptyState compact icon="sparkle" title={t("allClearTitle")} hint={t("allClear")} />
          ) : (
            <ul className="stack" style={{ listStyle: "none", padding: 0, margin: 0, gap: 8 }}>
              {todayTasks.map(renderTask)}
            </ul>
          )}
          {undatedTasks.length > 0 && (
            <>
              <h3 className="mini-label home-subhead">{t("noDateTasks")}</h3>
              <ul className="stack" style={{ listStyle: "none", padding: 0, margin: 0, gap: 8 }}>
                {undatedTasks.map(renderTask)}
              </ul>
              {/* Say what didn't fit, and where it is. */}
              {undatedHidden > 0 && (
                <Link href="/tasks" className="small home-more">
                  {t("moreOnTasks", { n: undatedHidden })}
                </Link>
              )}
            </>
          )}
        </section>

        <div className="home-side">
        <BabyCard />
        <section className="card home-card food-card" aria-labelledby="h-food">
          <div className="card-head">
            <h2 id="h-food">{t("todaysFood")}</h2>
            <Link href="/meals" className="small">{t("seeAll")}</Link>
          </div>
          {!loaded ? (
            <SkeletonRows n={3} h={56} />
          ) : (
            <ul className="food-list">
              {SLOTS.map((slot) => {
                const list = mealsIn(slot);
                return (
                  <li key={slot} className="food-slot">
                    <span className="mini-label" style={{ margin: 0 }}>{t(slot)}</span>
                    {list.map((m) => {
                      const cook = member(m.cook_id);
                      return (
                        <button key={m.id} type="button" className="food-row" onClick={() => setPlanning({ meal: m, slot })}>
                          <span className="food-art">
                            <RecipeArt recipe={m.recipe_id ? art[m.recipe_id] : null} title={m.title} />
                          </span>
                          <span className="grow" style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
                            <span className="food-title">{m.title}</span>
                            <span className="small muted">
                              {t("portionsShort", { n: m.portions })}
                              {cook ? ` · ${t("cooks", { name: cook.profile.display_name })}` : ""}
                            </span>
                          </span>
                          {m.cooked && (
                            <span className="food-done" aria-label={t("cooked")}>
                              <Icon name="check" size={14} stroke={2.8} />
                            </span>
                          )}
                        </button>
                      );
                    })}
                    <button type="button" className="food-add" onClick={() => setPlanning({ meal: null, slot })}>
                      <Icon name="plus" size={14} stroke={2.4} />
                      {list.length ? t("addAnother") : t("addSlot", { slot: t(slot).toLowerCase() })}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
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
      {sheet === "task" && (
        <TaskSheet
          task={null}
          onClose={() => {
            setSheet(null);
            load();
          }}
        />
      )}
      {planning && (
        <MealSheet
          meal={planning.meal}
          date={today}
          slot={planning.slot}
          onClose={() => {
            setPlanning(null);
            load();
          }}
        />
      )}
      {sheet === "event" && <EventSheet date={today} calendars={calendars} onClose={() => setSheet(null)} />}
    </div>
  );
}
