"use client";

import { useApp } from "./AppProvider";
import { Icon } from "./Icon";
import { localISODate } from "@/lib/dates";
import { formatRepeat, parseRepeat, type RepeatUnit } from "@/lib/tasks";
import type { CleaningRoutine } from "@/lib/types";

/** A routine while it is being edited; the number stays text so the field can be cleared. */
export type CleaningDraft = { id: string; title: string; n: string; unit: RepeatUnit; last: string };

const UNITS: [RepeatUnit, string, string][] = [
  ["d", "day", "days"],
  ["w", "week", "weeks"],
  ["m", "month", "months"],
  ["y", "year", "years"],
];

const count = (d: CleaningDraft) => Number(d.n);
const countOk = (d: CleaningDraft) => Number.isInteger(count(d)) && count(d) >= 1 && count(d) <= 999;
const lastOk = (d: CleaningDraft) => !!d.last && d.last <= localISODate();

export const cleaningDraftOk = (d: CleaningDraft) => !!d.title.trim() && countOk(d) && lastOk(d);
export const draftEvery = (d: CleaningDraft) => formatRepeat({ n: count(d), unit: d.unit });

export function toCleaningDraft(r: CleaningRoutine): CleaningDraft {
  const rule = parseRepeat(r.every) ?? { n: 1, unit: "w" as const };
  return { id: r.id, title: r.title, n: String(rule.n), unit: rule.unit, last: r.last_done_on };
}

/** The "Cleaning" part of a purchase: no routines means it isn't tracked. */
export function CleaningFields({ drafts, onChange }: { drafts: CleaningDraft[]; onChange: (next: CleaningDraft[]) => void }) {
  const { t } = useApp();
  const patch = (id: string, change: Partial<CleaningDraft>) => onChange(drafts.map((d) => (d.id === id ? { ...d, ...change } : d)));
  const add = () =>
    onChange([...drafts, { id: crypto.randomUUID(), title: drafts.length ? "" : t("cleanDefault"), n: "1", unit: "w", last: localISODate() }]);

  return (
    <div className="field-group">
      <span className="field-group-label">{t("cleaning")}</span>
      {!drafts.length && <small className="muted">{t("cleaningHint")}</small>}
      {drafts.map((d) => (
        <div key={d.id} className="clean-edit" role="group" aria-label={d.title || t("cleaning")}>
          <div className="link-input">
            <input
              className="input"
              value={d.title}
              onChange={(e) => patch(d.id, { title: e.target.value })}
              placeholder={t("cleanWhatPlaceholder")}
              aria-label={t("cleanWhat")}
              maxLength={120}
            />
            <button
              type="button"
              className="icon-btn"
              aria-label={t("removeCleaning", { title: d.title || t("cleaning") })}
              onClick={() => onChange(drafts.filter((x) => x.id !== d.id))}
            >
              <Icon name="trash" size={18} />
            </button>
          </div>
          <div className="two">
            <div className="field">
              <span>{t("repeatEvery")}</span>
              <div className="clean-every">
                <input
                  className="input"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={999}
                  value={d.n}
                  onChange={(e) => patch(d.id, { n: e.target.value })}
                  aria-label={t("repeatCount")}
                  aria-invalid={!countOk(d)}
                />
                <select
                  className="select"
                  value={d.unit}
                  onChange={(e) => patch(d.id, { unit: e.target.value as RepeatUnit })}
                  aria-label={t("repeatUnit")}
                >
                  {UNITS.map(([key, one, many]) => (
                    <option key={key} value={key}>
                      {count(d) === 1 ? one : many}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <label className="field">
              <span>{t("lastCleaned")}</span>
              <input
                className="input"
                type="date"
                value={d.last}
                max={localISODate()}
                onChange={(e) => patch(d.id, { last: e.target.value })}
                aria-invalid={!lastOk(d)}
              />
            </label>
          </div>
        </div>
      ))}
      <button type="button" className="btn secondary small add-file" onClick={add}>
        <Icon name="plus" size={16} />
        {t(drafts.length ? "addCleaningAnother" : "addCleaning")}
      </button>
    </div>
  );
}
