"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { useApp } from "@/components/AppProvider";
import { applyAction, checkInOrder, type HabitAction, type HabitDay } from "./habits";
import { keepPush } from "./push";
import { useLiveSync } from "./useLiveSync";
import { useLoadState } from "./useLoadState";

export type HabitSettings = { timezone: string | null; skipped_templates: string[] };

/**
 * Your habit settings. Also tells the database which time zone this device is in, so "today" means the
 * same day here, for Claude and (later) for a widget.
 */
export async function loadHabitSettings(userId: string): Promise<HabitSettings> {
  const sb = supabase();
  const { data } = await sb.from("habit_settings").select("timezone, skipped_templates").eq("user_id", userId).maybeSingle();
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  if (timezone && data?.timezone !== timezone) {
    // If the database doesn't know the zone it keeps the last one.
    await sb.from("habit_settings").upsert({ user_id: userId, timezone });
  }
  return { timezone, skipped_templates: data?.skipped_templates ?? [] };
}

let askedForBadges = false;

/** The check-in list for `day`, with taps that show at once. `rows` is null until loaded. `off` loads nothing (the wall tablet has no habits). */
export function useCheckIn(day: string, { all = false, off = false, onLogged }: { all?: boolean; off?: boolean; onLogged?: () => void } = {}) {
  const { userId, fail } = useApp();
  const [rows, setRows] = useState<HabitDay[] | null>(null);
  const { failed, settle } = useLoadState(day);
  const [order, setOrder] = useState<string[]>([]);
  const [settings, setSettings] = useState<HabitSettings | null>(null);
  // Taps not yet answered. Until the last one is, what is on screen is newer than any reload.
  const pending = useRef(0);
  // A day sheet over a card means two of these at once, and each needs a live channel of its own.
  const channel = `habits-${useId()}`;
  const dayRef = useRef(day);
  useEffect(() => {
    dayRef.current = day;
  }, [day]);

  const load = useCallback(async () => {
    if (!userId || off) return;
    const s = await loadHabitSettings(userId);
    const { data, error } = await supabase().rpc("habits_today", { p_day: day, p_all: all });
    if (dayRef.current !== day) return;
    setSettings(s);
    keepPush(userId);
    if (!settle(error)) return;
    if (pending.current > 0) return;
    const list = (data ?? []) as HabitDay[];
    setRows(list);
    // "Avoid" streaks grow without a tap, so a milestone reached overnight is awarded on opening.
    if (!askedForBadges && list.some((r) => r.kind === "avoid" && r.best_streak >= 7)) {
      askedForBadges = true;
      supabase().rpc("refresh_habit_badges").then();
    }
  }, [userId, day, all, off, settle]);

  useEffect(() => {
    load();
  }, [load]);
  useLiveSync(off ? null : userId, channel, { habits: load, habit_logs: load }, { column: "user_id" });

  // Settled habits sink to the bottom, but only once the taps stop: a row must not move from under a finger.
  useEffect(() => {
    if (!rows) return;
    const next = checkInOrder(rows);
    const id = setTimeout(() => setOrder(next), order.length ? 1600 : 0);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a change of rows restarts the wait
  }, [rows]);

  const act = useCallback(
    async (row: HabitDay, action: HabitAction): Promise<boolean> => {
      pending.current++;
      setRows((prev) => prev?.map((r) => (r.id === row.id ? applyAction(r, action) : r)) ?? null);
      const { data, error } = await supabase().rpc("log_habit", {
        p_habit_id: row.id,
        p_action: action.type,
        p_amount: action.type === "add" ? (action.amount ?? row.step) : null,
        p_dose: "dose" in action ? action.dose : null,
        p_day: row.day,
        p_note: action.type === "note" ? action.note : null,
      });
      pending.current--;
      if (error) {
        fail(error.message);
        load();
        return false;
      }
      if (pending.current === 0 && data) setRows((prev) => prev?.map((r) => (r.id === row.id ? { ...r, ...(data as HabitDay) } : r)) ?? null);
      onLogged?.();
      return true;
    },
    [fail, load, onLogged],
  );

  const at = new Map(order.map((id, i) => [id, i]));
  // Rows of another day are never shown (or tapped) while the chosen one loads.
  const sorted = rows && (!rows.length || rows[0].day === day) && [...rows].sort((a, b) => (at.get(a.id) ?? 999) - (at.get(b.id) ?? 999) || a.position - b.position);
  return { rows: sorted || null, act, failed, settings, setSettings, reload: load };
}
