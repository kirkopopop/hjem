"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { useApp } from "./AppProvider";
import { Icon } from "./Icon";
import { ProgressRing } from "./ui";
import { WhoPicker } from "./WhoPicker";
import { planCleaning, type CleaningItem } from "@/lib/cleaning";
import { localISODate } from "@/lib/dates";
import { deviceIcon } from "@/lib/things";
import { useLiveSync } from "@/lib/useLiveSync";
import { useLoadState } from "@/lib/useLoadState";
import type { CleaningRoutine, PurchaseCategory } from "@/lib/types";

type Row = CleaningRoutine & { purchase: { name: string; category: PurchaseCategory } | null };

/** The household's cleaning routines, kept in step with the other devices. Null until loaded. */
export function useCleaning() {
  const { household } = useApp();
  const hid = household?.id;
  const { failed, settle } = useLoadState();
  const [rows, setRows] = useState<Row[] | null>(null);
  const load = useCallback(async () => {
    if (!hid) return;
    const { data, error } = await supabase()
      .from("cleaning_routines")
      .select("*, purchase:purchases(name, category)")
      .eq("household_id", hid)
      .order("created_at");
    if (settle(error)) setRows((data ?? []) as Row[]);
  }, [hid, settle]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load on mount
    load();
  }, [load]);
  useLiveSync(hid, "cleaning", { cleaning_routines: load, purchases: load });
  return { rows, setRows, load, failed };
}

/** A device inside a ring that empties as its next clean gets closer: gold when it is time, red when late. */
function Dial({ item: { routine: r, days, left }, size }: { item: CleaningItem<Row>; size: number }) {
  const state = days < 0 ? " is-late" : days <= 1 ? " is-due" : "";
  return (
    <span className={`dial${state}`} aria-hidden="true">
      <ProgressRing value={days <= 0 ? 1 : left} size={size} stroke={4.5}>
        <Icon name={deviceIcon(r.purchase?.name ?? "", r.purchase?.category ?? "other")} size={Math.round(size * 0.46)} />
      </ProgressRing>
    </span>
  );
}

/** Home card: what needs cleaning by tomorrow, with the rest of the tracked devices as small dials below. */
export function CleaningCard({ rows, setRows, load, today }: Omit<ReturnType<typeof useCleaning>, "failed"> & { today: string }) {
  const { t, userId, member, notify, fail, celebrate } = useApp();
  const [picking, setPicking] = useState<{ row: Row; el: Element } | null>(null);
  const isDevice = member(userId)?.role === "device";
  if (!rows?.length) return null;
  const { due, later } = planCleaning(rows, today);

  const when = (days: number) =>
    days < -1 ? t("cleanLate", { n: -days }) : days === -1 ? t("cleanLateOne") : days === 0 ? t("today") : days === 1 ? t("tomorrow") : t("cleanInDays", { n: days });
  const name = (r: Row) => r.purchase?.name ?? r.title;
  // Two routines on one device would look the same, so those dials also say what to do.
  const shared = (r: Row) => rows.filter((x) => x.purchase_id === r.purchase_id).length > 1;

  async function write(row: Row, last_done_on: string, last_done_by: string | null) {
    setRows((prev) => prev?.map((x) => (x.id === row.id ? { ...x, last_done_on, last_done_by } : x)) ?? null);
    const { error } = await supabase().from("cleaning_routines").update({ last_done_on, last_done_by }).eq("id", row.id);
    if (error) {
      fail(error.message);
      load();
    }
    return !error;
  }

  async function done(row: Row, by: string | null, el: Element) {
    celebrate(el);
    if (await write(row, localISODate(), by)) {
      notify(t("cleanedToast", { name: name(row) }), { undo: () => write(row, row.last_done_on, row.last_done_by) });
    }
  }

  const item = (x: CleaningItem<Row>) => {
    const { routine: r, days } = x;
    return (
      <li key={r.id} className="home-task">
        <Dial item={x} size={50} />
        <Link href={`/things/purchases?open=${r.purchase_id}`} className="clean-main">
          <span className="task-title">{name(r)}</span>
          <span className="small muted">
            {r.title} · <span className={days < 0 ? "clean-late" : "clean-when"}>{when(days)}</span>
          </span>
        </Link>
        <button
          type="button"
          className="btn small soft"
          aria-label={t("markCleaned", { title: r.title, name: name(r) })}
          onClick={(e) => (isDevice ? setPicking({ row: r, el: e.currentTarget }) : done(r, userId, e.currentTarget))}
        >
          {t("cleanDone")}
        </button>
      </li>
    );
  };

  return (
    <section className="card home-card" aria-labelledby="h-cleaning">
      <div className="card-head">
        <h2 id="h-cleaning">{t("cleaning")}</h2>
        <Link href="/things/purchases" className="small">{t("things")}</Link>
      </div>
      {due.length > 0 && <ul className="home-list">{due.map(item)}</ul>}
      {later.length > 0 && (
        <ul className="dials">
          {later.map((x) => (
            <li key={x.routine.id}>
              <Link href={`/things/purchases?open=${x.routine.purchase_id}`} aria-label={`${name(x.routine)}, ${x.routine.title}, ${when(x.days)}`}>
                <Dial item={x} size={50} />
                <span className="dial-name">{name(x.routine)}</span>
                {shared(x.routine) && <span className="dial-what">{x.routine.title}</span>}
                <span className="dial-when">{when(x.days)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {picking && (
        <WhoPicker
          onClose={() => setPicking(null)}
          onPick={(uid) => {
            const { row, el } = picking;
            setPicking(null);
            done(row, uid, el);
          }}
        />
      )}
    </section>
  );
}
