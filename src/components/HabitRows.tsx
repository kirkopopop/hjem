"use client";

import { useApp } from "./AppProvider";
import { Icon } from "./Icon";
import { Pic } from "./Pic";
import { ProgressRing, SkeletonRows } from "./ui";
import { isDue, share, type HabitAction, type HabitDay } from "@/lib/habits";

/** A habit's drawing or emoji. */
export function HabitIcon({ icon, size }: { icon: string; size: number }) {
  if (icon.startsWith("pic:")) return <Pic name={icon.slice(4)} size={size} />;
  return (
    <span className="habit-emoji" style={{ fontSize: Math.round(size * 0.82) }} aria-hidden="true">
      {icon}
    </span>
  );
}

/** The streak, once there is one worth showing. */
function Streak({ n }: { n: number }) {
  const { t } = useApp();
  if (n < 2) return null;
  return (
    <span className="habit-streak" title={t("streakDays", { n })}>
      <Icon name="flame" size={14} stroke={2.2} />
      <span aria-hidden="true">{n}</span>
      <span className="sr-only">{t("streakDays", { n })}</span>
    </span>
  );
}

/** A habit's name and streak: the streak never wraps onto a line of its own, unless the last word is very long. */
export function HabitName({ name, streak }: { name: string; streak: number }) {
  const cut = name.lastIndexOf(" ") + 1;
  const last = name.slice(cut);
  return (
    <span className="habit-line task-title">
      {name.slice(0, cut)}
      <span className={last.length <= 8 ? "habit-end" : undefined}>
        {last}
        <Streak n={streak} />
      </span>
    </span>
  );
}

type Act = (row: HabitDay, action: HabitAction) => Promise<boolean>;

/** One habit on one day, with its one-tap controls. */
export function HabitRow({ row, act, now, onNote }: { row: HabitDay; act: Act; now: Date | null; onNote?: (row: HabitDay) => void }) {
  const { t, celebrate, notify } = useApp();
  const { name, kind, unit, amount, target, step, doses } = row;
  const done = row.state === "done";
  const slipped = kind === "avoid" && amount > 0;
  const several = kind === "check" && doses.length > 1;
  const doseName = (i: number) => doses[i].label || (doses[i].time ? "" : t("doseN", { n: i + 1 }));

  function add(el: Element, by: number) {
    if (!done && amount + by >= target) celebrate(el);
    act(row, { type: "add", amount: by });
  }
  function toggle(el: Element, dose: string) {
    const on = row.doses_done.includes(dose);
    if (!on && amount + 1 >= target) celebrate(el);
    act(row, { type: on ? "uncheck" : "check", dose });
  }
  async function slip() {
    if (await act(row, { type: "slip" })) notify(t("slipLogged"), { undo: () => act(row, { type: "clear" }) });
  }

  function status() {
    if (kind === "count") return `${t("habitOf", { n: amount, target })} ${unit}`;
    if (slipped) return <span className="clean-late">{t("slipped")}</span>;
    if (kind === "avoid") return t(row.state === "open" ? "cleanSoFar" : "cleanDay");
    if (several) return t("habitOf", { n: amount, target });
    const when = [doses[0]?.label, doses[0]?.time].filter(Boolean).join(" · ");
    if (now && doses[0] && isDue(doses[0], row, now)) return <span className="habit-due">{`${when} · ${t("doseDue")}`}</span>;
    return when || t(done ? "done" : "notDone");
  }

  return (
    <li className={`home-task habit${done ? " is-done" : ""}${several ? " has-doses" : ""}`}>
      <span className={`dial${slipped ? " is-late" : ""}`} aria-hidden="true">
        <ProgressRing value={share(row)} size={50} stroke={4.5}>
          <HabitIcon icon={row.icon} size={28} />
        </ProgressRing>
      </span>
      <div className="habit-main">
        <HabitName name={name} streak={row.streak} />
        <span className="small muted" aria-live="polite">{status()}</span>
        {row.note && <span className="small habit-note">{row.note}</span>}
        {slipped && !row.note && onNote && (
          <button type="button" className="order-reset small habit-add-note" onClick={() => onNote(row)}>
            {t("addNote")}
          </button>
        )}
      </div>
      {kind === "count" && (
        <span className="habit-count">
          {amount > 0 && (
            <button type="button" className="icon-btn habit-minus" aria-label={t("habitTakeAway", { n: step, name })} onClick={() => act(row, { type: "add", amount: -step })}>
              <Icon name="minus" size={18} stroke={2.2} />
            </button>
          )}
          <button type="button" className="btn small soft habit-plus" aria-label={t("habitAdd", { n: step, name })} onClick={(e) => add(e.currentTarget, step)}>
            +{step}
          </button>
        </span>
      )}
      {kind === "check" && !several && doses[0] && (
        <button
          type="button"
          className={`check habit-check${done ? " on" : ""}`}
          aria-label={t(done ? "habitUncheck" : "habitCheck", { name })}
          onClick={(e) => toggle(e.currentTarget, doses[0].id)}
        >
          {done && <Icon name="check" size={20} stroke={2.6} />}
        </button>
      )}
      {kind === "avoid" &&
        (slipped ? (
          <button type="button" className="btn small ghost" aria-label={t("undoSlipFor", { name })} onClick={() => act(row, { type: "clear" })}>
            {t("undo")}
          </button>
        ) : (
          <button type="button" className="btn small secondary" aria-label={t("logSlipFor", { name })} onClick={slip}>
            {t("logSlip")}
          </button>
        ))}
      {several && (
        <span className="habit-doses">
          {doses.map((d, i) => {
            const on = row.doses_done.includes(d.id);
            const late = !!now && isDue(d, row, now);
            const label = [doseName(i), d.time].filter(Boolean).join(" ");
            return (
              <button
                key={d.id}
                type="button"
                className={`dose${late ? " is-due" : ""}`}
                aria-pressed={on}
                aria-label={`${name}: ${label}${late ? `, ${t("doseDue")}` : ""}`}
                onClick={(e) => toggle(e.currentTarget, d.id)}
              >
                <span className="dose-tick">{on && <Icon name="check" size={13} stroke={3} />}</span>
                {label}
              </button>
            );
          })}
        </span>
      )}
    </li>
  );
}

export function HabitRows({ rows, act, now, onNote }: { rows: HabitDay[] | null; act: Act; now: Date | null; onNote?: (row: HabitDay) => void }) {
  if (!rows) return <SkeletonRows n={2} h={50} />;
  return (
    <ul className="home-list">
      {rows.map((r) => (
        <HabitRow key={r.id} row={r} act={act} now={now} onNote={onNote} />
      ))}
    </ul>
  );
}
