"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useApp } from "./AppProvider";
import { Icon } from "./Icon";
import { useBaby } from "@/baby/useBaby";
import { addEvent, deleteEvent, events, updateEvent } from "@/baby/store";
import { current, model, predictNext } from "@/baby/analytics";
import { dur, hhmm } from "@/baby/util";

const nightNow = (d: Date) => {
  const h = d.getHours() + d.getMinutes() / 60;
  return h >= 18.5 || h < 5.5 ? "night" : "nap";
};

/** Home card: is the baby asleep or awake, what's next, and one tap to start or stop a sleep. */
export function BabyCard() {
  const st = useBaby();
  const { t, notify } = useApp();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(id);
  }, []);
  const baby = st.baby;
  if (!baby) return null;
  const ev = events();
  const m = model(ev, st.version, baby);
  const cur = current(m, ev, now);
  const next = predictNext(m, cur, now);
  const r = cur.running;
  const since = r ? r._s : cur.lastSleep?._e;

  // A big button on the home screen is easy to tap by accident, so each tap can be taken back.
  function toggle() {
    const d = new Date();
    if (r) {
      const running = r;
      updateEvent(running.id, { ended_at: (d < running._s ? running._s : d).toISOString() });
      notify(t("babyWokeAt", { name: baby!.name, time: hhmm(d) }), { undo: () => updateEvent(running.id, { ended_at: null }) });
    } else {
      const added = addEvent({ kind: "sleep", subtype: nightNow(d), started_at: d.toISOString() });
      notify(t(nightNow(d) === "night" ? "babyNightStarted" : "babyNapStarted", { time: hhmm(d) }), { undo: () => deleteEvent(added.id) });
    }
    setNow(d);
  }

  return (
    <section className={`card home-card baby-card${r ? " is-asleep" : ""}`} aria-labelledby="h-baby">
      <div className="card-head">
        <h2 id="h-baby">{baby.name}</h2>
        <Link href="/baby" className="small">{t("babyOpen")}</Link>
      </div>
      <div className="baby-card-state">
        <span className="baby-card-ico"><Icon name={r ? "moon" : "sun"} size={22} /></span>
        <div className="grow">
          <div className="baby-card-big">
            {t(r ? (r.subtype === "night" ? "babyAsleep" : "babyNapping") : "babyAwake")}
            {since && <span> · {dur(now.getTime() - since.getTime())}</span>}
          </div>
          <div className="small muted">
            {since ? t("babySince", { time: hhmm(since) }) : t("babyNoSleep")}
            {!r && next ? ` · ${t("babyUsually", { what: next.what.toLowerCase(), time: hhmm(next.at) })}` : ""}
          </div>
        </div>
      </div>
      <div className="baby-card-facts">
        <span>
          <b>{cur.lastBottle ? hhmm(cur.lastBottle._s) : "–"}</b>
          {t("babyLastBottle")}
          {cur.lastBottle?.amount ? ` · ${Math.round(cur.lastBottle.amount)} ml` : ""}
        </span>
        <span>
          <b>{cur.lastSolid ? hhmm(cur.lastSolid._s) : "–"}</b>
          {t("babyLastMeal")}
        </span>
      </div>
      <button type="button" className={`btn block${r ? " soft" : ""}`} onClick={toggle}>
        <Icon name={r ? "sun" : "moon"} size={18} />
        {t(r ? "babyWokeUp" : "babyStartSleep")}
      </button>
    </section>
  );
}
