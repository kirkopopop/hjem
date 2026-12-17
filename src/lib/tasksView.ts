/** Which half of Tasks & Habits was open last, kept per person on this device. */
export type TasksView = "household" | "habits";

const key = (userId: string | null) => `hjem-tasks-view-${userId ?? ""}`;

export function lastView(userId: string | null): TasksView {
  try {
    return localStorage.getItem(key(userId)) === "habits" ? "habits" : "household";
  } catch {
    return "household";
  }
}

export function rememberView(userId: string | null, view: TasksView) {
  try {
    localStorage.setItem(key(userId), view);
  } catch {}
}
