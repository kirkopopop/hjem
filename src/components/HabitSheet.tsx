"use client";

import { useEffect, useId, useRef, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { useApp } from "./AppProvider";
import { HabitIcon } from "./HabitRows";
import { Icon } from "./Icon";
import { ReminderRow } from "./ReminderRow";
import { BLANK, HABIT_KINDS, HABIT_PICS, oneEmoji, weekdayName, type Dose, type Habit, type HabitDraft, type HabitKind } from "@/lib/habits";

const WEEK = [1, 2, 3, 4, 5, 6, 7];
const MAX_DOSES = 8;
const newDose = (taken: Dose[]): Dose => ({
  id: [..."abcdefghijklmnopqrstuvwxyz"].find((c) => !taken.some((d) => d.id === c))!,
  label: "",
  time: "",
});
const whole = (s: string) => (/^\d{1,6}$/.test(s.trim()) ? Number(s) : 0);
const valid = (n: number) => n >= 1 && n <= 100_000;

/** Add or edit a habit. `start` pre-fills a new one from a suggestion. */
export function HabitSheet({ habit, start, nextPosition, onClose }: { habit: Habit | null; start?: HabitDraft; nextPosition: number; onClose: () => void }) {
  const { t, locale, notify, fail } = useApp();
  const from: HabitDraft = habit ?? start ?? BLANK;
  const titleId = useId();
  const first = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(from.name);
  const [icon, setIcon] = useState(from.icon);
  const [emoji, setEmoji] = useState(from.icon.startsWith("pic:") ? "" : from.icon);
  const [kind, setKind] = useState<HabitKind>(from.kind);
  const [target, setTarget] = useState(String(from.target));
  const [unit, setUnit] = useState(from.unit);
  const [step, setStep] = useState(String(from.step));
  const [doses, setDoses] = useState<Dose[]>(from.doses.length ? from.doses : [newDose([])]);
  const [days, setDays] = useState(from.days);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!habit) first.current?.focus();
  }, [habit]);

  const numbersOk = kind !== "count" || (valid(whole(target)) && valid(whole(step)));
  const ready = !!name.trim() && days.length > 0 && numbersOk;

  async function write(fields: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    const sb = supabase();
    const { error } = habit ? await sb.from("habits").update(fields).eq("id", habit.id) : await sb.from("habits").insert(fields);
    if (error) {
      setError(error.message);
      setBusy(false);
      return false;
    }
    onClose();
    return true;
  }

  function save(e: React.FormEvent) {
    e.preventDefault();
    const clean = doses.map((d) => ({ ...d, label: d.label.trim() }));
    const fields = {
      name: name.trim(),
      icon,
      target: kind === "count" ? whole(target) : kind === "check" ? clean.length : 1,
      unit: kind === "count" ? unit.trim() : "",
      step: kind === "count" ? whole(step) : 1,
      doses: kind === "check" ? clean : [],
      days: WEEK.filter((d) => days.includes(d)),
    };
    write(habit ? fields : { ...fields, kind, template: start?.template ?? null, position: nextPosition });
  }

  /** Pause or archive, with a way back from the toast. */
  async function shelve(field: "paused_at" | "archived_at", msg: string) {
    const h = habit!;
    if (await write({ [field]: new Date().toISOString() })) {
      notify(msg, {
        undo: async () => {
          const { error } = await supabase().from("habits").update({ [field]: null }).eq("id", h.id);
          if (error) fail(error.message);
        },
      });
    }
  }

  const setDose = (id: string, patch: Partial<Dose>) => setDoses((list) => list.map((d) => (d.id === id ? { ...d, ...patch } : d)));

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <form className="sheet" role="dialog" aria-modal="true" aria-labelledby={titleId} onClick={(e) => e.stopPropagation()} onSubmit={save}>
        <div className="sheet-head">
          <h2 id={titleId}>{t(habit ? "habitEdit" : "habitNew")}</h2>
          <button type="button" className="icon-btn" aria-label={t("cancel")} onClick={onClose}>
            <Icon name="close" />
          </button>
        </div>

        <label className="field">
          <span>{t("habitName")}</span>
          <input ref={first} className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder={t("habitNamePlaceholder")} required maxLength={60} />
        </label>

        {!habit && (
          <div className="field">
            <span>{t("habitType")}</span>
            <div className="segmented" role="group" aria-label={t("habitType")}>
              {HABIT_KINDS.map((k) => (
                <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>
                  {t(`kind_${k}`)}
                </button>
              ))}
            </div>
            <p className="small muted habit-hint">{t(`kindHint_${kind}`)}</p>
          </div>
        )}

        {kind === "count" && (
          <div className="habit-numbers">
            <label className="field">
              <span>{t("habitTarget")}</span>
              <input className="input" inputMode="numeric" value={target} onChange={(e) => setTarget(e.target.value)} aria-invalid={!valid(whole(target))} maxLength={6} />
            </label>
            <label className="field">
              <span>{t("habitUnit")}</span>
              <input className="input" value={unit} onChange={(e) => setUnit(e.target.value)} placeholder={t("habitUnitPlaceholder")} maxLength={20} autoCapitalize="none" />
            </label>
            <label className="field">
              <span>{t("habitStep")}</span>
              <input className="input" inputMode="numeric" value={step} onChange={(e) => setStep(e.target.value)} aria-invalid={!valid(whole(step))} maxLength={6} />
            </label>
          </div>
        )}

        {kind === "check" && (
          <div className="field">
            <span>{t("habitTimes")}</span>
            {doses.map((d, i) => (
              <div key={d.id} className="dose-edit">
                <input
                  className="input"
                  value={d.label}
                  onChange={(e) => setDose(d.id, { label: e.target.value })}
                  placeholder={t("doseLabelPlaceholder")}
                  aria-label={`${t("doseLabel")} ${i + 1}`}
                  maxLength={30}
                />
                <input className="input" type="time" value={d.time} onChange={(e) => setDose(d.id, { time: e.target.value })} aria-label={`${t("doseTime")} ${i + 1}`} />
                {doses.length > 1 && (
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={t("doseRemove", { name: d.label || t("doseN", { n: i + 1 }) })}
                    onClick={() => setDoses((list) => list.filter((x) => x.id !== d.id))}
                  >
                    <Icon name="close" size={18} />
                  </button>
                )}
              </div>
            ))}
            {doses.length < MAX_DOSES && (
              <button type="button" className="btn small soft dose-add" onClick={() => setDoses((list) => [...list, newDose(list)])}>
                <Icon name="plus" size={16} stroke={2.2} />
                {t("doseAdd")}
              </button>
            )}
            {doses.some((d) => d.time) ? <ReminderRow /> : <p className="small muted habit-hint">{t("habitTimesHint")}</p>}
          </div>
        )}

        <div className="field">
          <span>{t("habitDays")}</span>
          <div className="habit-days" role="group" aria-label={t("habitDays")}>
            {WEEK.map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={days.includes(d)}
                aria-label={weekdayName(d, locale, "long")}
                onClick={() => setDays((list) => (list.includes(d) ? list.filter((x) => x !== d) : [...list, d]))}
              >
                {weekdayName(d, locale).slice(0, 2)}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <span>{t("habitIcon")}</span>
          <div className="habit-icons" role="group" aria-label={t("habitIcon")}>
            {HABIT_PICS.map((p) => (
              <button
                key={p}
                type="button"
                aria-label={p}
                aria-pressed={icon === `pic:${p}`}
                onClick={() => {
                  setIcon(`pic:${p}`);
                  setEmoji("");
                }}
              >
                <HabitIcon icon={`pic:${p}`} size={30} />
              </button>
            ))}
          </div>
          <label className="habit-emoji-field">
            <span className="small muted">{t("habitEmoji")}</span>
            <input
              className="input"
              value={emoji}
              onChange={(e) => {
                const one = oneEmoji(e.target.value);
                setEmoji(one);
                setIcon(one || (icon.startsWith("pic:") ? icon : BLANK.icon));
              }}
              placeholder="🙂"
            />
          </label>
        </div>

        {error && <p className="error" role="alert">{t("somethingWrong", { msg: error })}</p>}

        <div className="row habit-actions">
          {habit && (
            <>
              <button type="button" className="btn small ghost" disabled={busy} onClick={() => shelve("archived_at", t("habitArchivedToast", { name: habit.name }))}>
                <Icon name="archive" size={17} />
                {t("habitArchive")}
              </button>
              {habit.paused_at ? (
                <button type="button" className="btn small ghost" disabled={busy} onClick={() => write({ paused_at: null })}>
                  <Icon name="play" size={17} />
                  {t("habitResume")}
                </button>
              ) : (
                <button type="button" className="btn small ghost" disabled={busy} onClick={() => shelve("paused_at", t("habitPausedToast", { name: habit.name }))}>
                  <Icon name="pause" size={17} />
                  {t("habitPause")}
                </button>
              )}
            </>
          )}
          <span className="grow" />
          <button type="submit" className="btn" disabled={busy || !ready}>
            {busy ? t("working") : t("save")}
          </button>
        </div>
      </form>
    </div>
  );
}
