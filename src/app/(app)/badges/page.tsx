"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { useApp } from "@/components/AppProvider";
import { Avatar, Icon } from "@/components/Icon";
import { BADGES, badgeDesc, badgeName, type BadgeDef, type Metric } from "@/lib/badges";
import type { BadgeRow } from "@/lib/types";
import { LoadError, ProgressRing } from "@/components/ui";
import { useLoadState } from "@/lib/useLoadState";
import { intlLocale } from "@/lib/dates";

type Counts = Record<Metric, number>;
const ZERO: Counts = { myDone: 0, teamDone: 0, myCooked: 0, myPlanned: 0, myTicked: 0 };

export default function BadgesPage() {
  const { t, locale, userId, household, members, badgeTick } = useApp();
  const [earned, setEarned] = useState<BadgeRow[]>([]);
  const [counts, setCounts] = useState<Counts>(ZERO);
  const { loaded, failed, settle } = useLoadState();
  const hid = household?.id;

  const load = useCallback(async () => {
    if (!hid || !userId) return;
    const sb = supabase();
    const head = { count: "exact" as const, head: true };
    const [b, myDone, teamDone, myCooked, myPlanned, myTicked] = await Promise.all([
      sb.from("badges").select("*").eq("household_id", hid).order("earned_at", { ascending: false }),
      sb.from("tasks").select("id", head).eq("household_id", hid).eq("status", "done").eq("completed_by", userId),
      sb.from("tasks").select("id", head).eq("household_id", hid).eq("status", "done"),
      sb
        .from("meals")
        .select("id", head)
        .eq("household_id", hid)
        .eq("cooked", true)
        .or(`cook_id.eq.${userId},and(cook_id.is.null,created_by.eq.${userId})`),
      sb.from("meals").select("id", head).eq("household_id", hid).eq("created_by", userId),
      sb.from("grocery_items").select("id", head).eq("household_id", hid).eq("checked", true).eq("checked_by", userId),
    ]);
    if (!settle([b, myDone, teamDone, myCooked, myPlanned, myTicked].find((r) => r.error)?.error)) return;
    setEarned((b.data ?? []) as BadgeRow[]);
    setCounts({
      myDone: myDone.count ?? 0,
      teamDone: teamDone.count ?? 0,
      myCooked: myCooked.count ?? 0,
      myPlanned: myPlanned.count ?? 0,
      myTicked: myTicked.count ?? 0,
    });
  }, [hid, userId, settle]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load on mount and when a badge arrives
    load();
  }, [load, badgeTick]);

  const fmt = (iso: string) =>
    new Intl.DateTimeFormat(intlLocale(locale), { day: "numeric", month: "short", year: "numeric" }).format(new Date(iso));

  const find = (key: string, uid: string | null) => earned.find((e) => e.badge_key === key && e.user_id === uid);

  function tile(def: BadgeDef, row: BadgeRow | undefined, showProgress: boolean) {
    const n = def.metric ? Math.min(counts[def.metric], def.target ?? 0) : 0;
    const name = t(badgeName(def.key));
    const cut = name.lastIndexOf(" ") + 1;
    const share = showProgress && def.metric && def.target ? n / def.target : 0;
    return (
      <li key={def.key} className={`badge-tile${row ? " is-earned" : ""}`}>
        <span className="badge-ring">
          <ProgressRing value={row ? 0 : share} size={76} stroke={4.5}>
            <span className="badge-icon">
              <Icon name={def.icon} size={28} stroke={1.9} />
            </span>
          </ProgressRing>
        </span>
        <span className="badge-name">
          {name.slice(0, cut)}
          {/* The lock stays on the line of the last word. */}
          <span className="badge-end">
            {name.slice(cut)}
            {def.private && (
              <span className="badge-lock" title={t("onlyYou")}>
                <Icon name="lock" size={12} stroke={2.4} />
                <span className="sr-only">{t("onlyYou")}</span>
              </span>
            )}
          </span>
        </span>
        <span className="badge-desc">{t(badgeDesc(def.key))}</span>
        {row ? (
          <span className="badge-foot">
            <span className="sr-only">{t("earnedOn", { date: fmt(row.earned_at) })}</span>
            <span aria-hidden="true">{fmt(row.earned_at)}</span>
          </span>
        ) : share > 0 ? (
          <span className="badge-foot">{t("progress", { n, target: def.target! })}</span>
        ) : null}
      </li>
    );
  }

  // The wall tablet is on show to everyone, so private milestones are not even listed there.
  const isDevice = members.find((m) => m.user_id === userId)?.role === "device";
  const together = BADGES.filter((b) => b.scope === "together");
  const personal = BADGES.filter((b) => b.scope === "me" && !(b.private && isDevice));
  const me = members.find((m) => m.user_id === userId);
  const others = members.filter((m) => m.user_id !== userId && m.role !== "device");

  // Your shelf: shared badges plus your own.
  const mineEarned = together.filter((d) => find(d.key, null)).length + personal.filter((d) => find(d.key, userId)).length;
  const shelf = together.length + personal.length;
  const next = BADGES.filter((d) => d.metric && d.target && d.target > 1 && !find(d.key, d.scope === "together" ? null : userId))
    .map((d) => ({ d, p: counts[d.metric!] / d.target! }))
    .sort((a, b) => b.p - a.p)[0];

  const head = (
    <div className="page-head">
      <h1 className="page-title">{t("badges")}</h1>
    </div>
  );
  if (failed) {
    return (
      <>
        {head}
        <LoadError onRetry={load} />
      </>
    );
  }

  return (
    <>
      {head}

      <section className="card badges-hero">
        <ProgressRing value={loaded ? mineEarned / shelf : 0} size={78} stroke={8} label={t("badgesEarnedOf", { n: mineEarned, total: shelf })}>
          <span className="badges-hero-num">{loaded ? mineEarned : "–"}</span>
        </ProgressRing>
        <span className="badges-hero-text">
          <b>{t("badgesEarnedOf", { n: mineEarned, total: shelf })}</b>
          {loaded && earned.length === 0 && <span className="small muted">{t("noBadgesYet")}</span>}
          {loaded && next && (
            <span className="badges-next">
              <Icon name={next.d.icon} size={18} stroke={2} />
              {t("badgesNextUp", { name: t(badgeName(next.d.key)) })}
            </span>
          )}
        </span>
      </section>

      <h2 className="section-label">{t("together")}</h2>
      <ul className="badge-grid stagger">{together.map((d) => tile(d, find(d.key, null), true))}</ul>

      {me && (
        <>
          <h2 className="section-label row" style={{ gap: 8 }}>
            <Avatar name={me.profile.display_name} color={me.profile.color} size={22} />
            {t("personalBadges", { name: me.profile.display_name })}
          </h2>
          <ul className="badge-grid stagger">
            {[...personal]
              .sort((a, b) => Number(!!find(b.key, userId)) - Number(!!find(a.key, userId)))
              .map((d) => tile(d, find(d.key, userId), true))}
          </ul>
        </>
      )}

      {others.map((m) => {
        const theirs = personal.filter((d) => find(d.key, m.user_id));
        if (!theirs.length) return null;
        return (
          <section key={m.user_id}>
            <h2 className="section-label row" style={{ gap: 8 }}>
              <Avatar name={m.profile.display_name} color={m.profile.color} size={22} />
              {t("personalBadges", { name: m.profile.display_name })}
            </h2>
            <ul className="badge-grid">{theirs.map((d) => tile(d, find(d.key, m.user_id), false))}</ul>
          </section>
        );
      })}
    </>
  );
}
