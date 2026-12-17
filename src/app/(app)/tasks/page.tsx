"use client";

import { useEffect, useState } from "react";
import { useApp } from "@/components/AppProvider";
import { HabitsView } from "@/components/HabitsView";
import { TaskBoard } from "@/components/TaskBoard";
import { lastView, rememberView, type TasksView } from "@/lib/tasksView";

export default function TasksPage() {
  const { t, userId, member } = useApp();
  // The wall tablet is shared, so it has tasks only.
  const isDevice = member(userId)?.role === "device";
  const [view, setView] = useState<TasksView>(() => lastView(userId));

  // Deep link: /tasks?view=habits opens My habits.
  useEffect(() => {
    const asked = new URLSearchParams(window.location.search).get("view");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read the address once after mount
    if (asked === "habits" || asked === "household") setView(asked);
  }, []);

  const pick = (v: TasksView) => {
    setView(v);
    rememberView(userId, v);
  };

  if (isDevice) {
    return (
      <>
        <div className="page-head">
          <h1 className="page-title">{t("tasks")}</h1>
        </div>
        <TaskBoard />
      </>
    );
  }
  return (
    <>
      <div className="page-head">
        <h1 className="page-title">{t("tasksAndHabits")}</h1>
        <div className="segmented tasks-view" role="group" aria-label={t("tasksAndHabits")}>
          {(["household", "habits"] as const).map((v) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => pick(v)}>
              {t(v === "household" ? "household" : "myHabits")}
            </button>
          ))}
        </div>
      </div>
      {view === "habits" ? <HabitsView /> : <TaskBoard />}
    </>
  );
}
