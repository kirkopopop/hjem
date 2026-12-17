"use client";

import { useEffect, useState } from "react";
import { useApp } from "./AppProvider";
import { SettingRow, Switch } from "./ui";
import { pushState, turnOffPush, turnOnPush, type PushState } from "@/lib/push";

const HINT = {
  on: "remindersOn",
  off: "remindersOff",
  blocked: "remindersBlocked",
  install: "remindersInstall",
  unsupported: "remindersUnsupported",
} as const;

/** Reminders at the times set on your habits, switched on per device. */
export function ReminderRow() {
  const { t, userId, notify, fail } = useApp();
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!userId) return;
    let live = true;
    const look = () => pushState(userId).then((s) => live && setState(s), () => live && setState("off"));
    look();
    // Back from the phone's settings, where notifications may have been allowed or blocked.
    document.addEventListener("visibilitychange", look);
    return () => {
      live = false;
      document.removeEventListener("visibilitychange", look);
    };
  }, [userId]);

  async function change(on: boolean) {
    if (!userId) return;
    setBusy(true);
    try {
      if (on) {
        const next = await turnOnPush(userId);
        setState(next);
        if (next === "on") notify(t("remindersTestSent"));
      } else {
        await turnOffPush(userId);
        setState("off");
      }
    } catch (e) {
      fail((e as Error).message);
      setState(await pushState(userId).catch(() => "off" as const));
    }
    setBusy(false);
  }

  return (
    <SettingRow icon="bell" title={t("reminders")} hint={state ? t(HINT[state]) : " "}>
      <Switch on={state === "on"} disabled={busy || (state !== "on" && state !== "off")} label={t("reminders")} onChange={change} />
    </SettingRow>
  );
}
