"use client";

import { useId, useState } from "react";
import { useApp } from "./AppProvider";
import { HabitRow } from "./HabitRows";
import { Icon } from "./Icon";
import { LoadError, SkeletonRows } from "./ui";
import { formatShortDate, localISODate } from "@/lib/dates";
import { useCheckIn } from "@/lib/useHabits";

/** One habit on one day: put right what was logged, and leave a note. */
export function HabitDaySheet({ habitId, day, onClose }: { habitId: string; day: string; onClose: () => void }) {
  const { t, locale } = useApp();
  const titleId = useId();
  const { rows, act, failed, reload } = useCheckIn(day, { all: true });
  const row = rows?.find((r) => r.id === habitId);
  const [note, setNote] = useState<string | null>(null);

  async function close() {
    if (row && note !== null && note.trim() !== (row.note ?? "") && !(await act(row, { type: "note", note }))) return;
    onClose();
  }

  return (
    <div className="sheet-backdrop" onClick={close}>
      <form
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          close();
        }}
      >
        <div className="sheet-head">
          <h2 id={titleId}>{day === localISODate() ? t("today") : formatShortDate(day, locale)}</h2>
          <button type="button" className="icon-btn" aria-label={t("cancel")} onClick={onClose}>
            <Icon name="close" />
          </button>
        </div>
        {row ? (
          <ul className="home-list">
            <HabitRow row={{ ...row, note: null }} act={act} now={null} />
          </ul>
        ) : failed ? (
          <LoadError compact onRetry={reload} />
        ) : (
          <SkeletonRows n={1} h={50} />
        )}
        <label className="field">
          <span>{t("notes")}</span>
          <input
            className="input"
            value={note ?? row?.note ?? ""}
            onChange={(e) => setNote(e.target.value)}
            placeholder={row?.kind === "avoid" ? t("notePlaceholder") : ""}
            maxLength={300}
            disabled={!row}
          />
        </label>
        <button type="submit" className="btn block">
          {t("done")}
        </button>
      </form>
    </div>
  );
}
