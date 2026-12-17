"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useApp } from "./AppProvider";
import { Icon } from "./Icon";
import { ProgressRing } from "./ui";
import { useBaby } from "@/baby/useBaby";
import { addEvent, deleteEvent, events, updateEvent } from "@/baby/store";
import { current, model, predictNext } from "@/baby/analytics";
import { dur, hhmm } from "@/baby/util";

const nightNow = (d: Date) => {
  const h = d.getHours() + d.getMinutes() / 60;
  return h >= 18.5 || h < 5.5 ? "night" : "nap";
};

/** Home card: asleep or awake and for how long, time since the last meal, and one tap to start or stop a sleep. */
export function BabyCard() {
  const st = useBaby();
  const { t, notify } = useApp();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(id);
  }, []);
  const baby = st.baby;
  if (!baby || !st.loaded) return null;
  const ev = events();
  const m = model(ev, st.version, baby);
  const cur = current(m, ev, now);
  const next = predictNext(m, cur, now);
  const r = cur.running;
  const meal = cur.lastSolid;
  // How far through his usual stretch awake he is; asleep, there is nothing to count towards.
  const tired = next && next.windowH > 0 ? next.awake / next.windowH : 0;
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
      <div className="baby-card-top">
        <Link href="/baby" className="baby-card-state">
          <span className={`dial${!r && tired >= 1 ? " is-due" : ""}`} aria-hidden="true">
            <ProgressRing value={r ? 1 : tired} size={56} stroke={5}>
              <Icon name={r ? "moon" : "sun"} size={24} />
            </ProgressRing>
          </span>
          <span className="baby-card-text">
            <h2 id="h-baby">{t(r ? (r.subtype === "night" ? "babyIsAsleep" : "babyIsNapping") : "babyIsAwake", { name: baby.name })}</h2>
            {since && <span className="baby-card-now">{dur(now.getTime() - since.getTime())}</span>}
          </span>
        </Link>
        <button type="button" className={`btn small${r ? " soft" : ""}`} onClick={toggle}>
          {t(r ? "babyWokeUp" : "babyStartSleep")}
        </button>
      </div>
      {(meal || (!r && next)) && (
        <div className="baby-card-facts">
          {meal && (
            <span>
              <Icon name="meals" size={20} />
              <span>
                <span className="small muted">{t("babyLastMeal")}</span>
                <b>{t("ago", { time: dur(now.getTime() - meal._s.getTime()) })}</b>
              </span>
            </span>
          )}
          {!r && next && (
            <span>
              <Icon name="moon" size={20} />
              <span>
                <span className="small muted">{next.what}</span>
                <b>{t("babyAround", { time: hhmm(next.at) })}</b>
              </span>
            </span>
          )}
        </div>
      )}
    </section>
  );
}
