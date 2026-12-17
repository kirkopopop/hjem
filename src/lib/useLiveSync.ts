"use client";

import { useEffect, useRef } from "react";
import { supabase } from "@/lib/supabase/client";

/**
 * Keeps a page in step with the rest of the household: any change to the given tables
 * (from the other phone, the wall tablet, or Claude) reloads, and so does coming back to
 * the tab. Bursts of changes are folded into one reload per table.
 *
 *   useLiveSync(hid, "tasks", { tasks: loadTasks });
 *   useLiveSync(hid, "meals", { meals: loadMeals, grocery_items: loadItems });
 *
 * Tables that belong to one person are followed by their user id instead:
 *   useLiveSync(userId, "habits", { habits: load }, { column: "user_id" });
 */
export function useLiveSync(
  ownerId: string | null | undefined,
  channel: string,
  handlers: Record<string, () => unknown>,
  { delay = 150, onReturn = true, column = "household_id" }: { delay?: number; onReturn?: boolean; column?: "household_id" | "user_id" } = {},
) {
  // Latest handlers without resubscribing every render.
  const latest = useRef(handlers);
  useEffect(() => {
    latest.current = handlers;
  });
  const tables = Object.keys(handlers).sort().join(",");

  useEffect(() => {
    if (!ownerId) return;
    const sb = supabase();
    // Keyed by loader, so two tables that share one loader still reload once.
    const timers = new Map<() => unknown, ReturnType<typeof setTimeout>>();
    const schedule = (table: string) => {
      const run = latest.current[table];
      if (!run) return;
      clearTimeout(timers.get(run));
      timers.set(run, setTimeout(() => (latest.current[table] ?? run)(), delay));
    };
    const filter = `${column}=eq.${ownerId}`;
    let ch = sb.channel(`${channel}-${ownerId}`);
    for (const table of tables.split(",")) {
      ch = ch.on("postgres_changes", { event: "*", schema: "public", table, filter }, () => schedule(table));
    }
    ch.subscribe();
    const onVisible = () => {
      if (onReturn && document.visibilityState === "visible") tables.split(",").forEach(schedule);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      timers.forEach(clearTimeout);
      document.removeEventListener("visibilitychange", onVisible);
      sb.removeChannel(ch);
    };
  }, [ownerId, channel, tables, delay, onReturn, column]);
}
