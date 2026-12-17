"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { useApp } from "@/components/AppProvider";
import { Avatar, Icon } from "@/components/Icon";
import { EmptyState, LoadError, ProgressRing, SkeletonRows } from "@/components/ui";
import { Pic } from "@/components/Pic";
import { thingPic } from "@/lib/pics";
import { PurchaseSheet } from "@/components/PurchaseSheet";
import type { Purchase, PurchaseCategory } from "@/lib/types";
import { useLiveSync } from "@/lib/useLiveSync";
import { useLoadState } from "@/lib/useLoadState";
import { CATEGORIES, formatLongDate, formatMoney, formatMonthYear, timeLeft, warrantyLeft, warrantyState } from "@/lib/things";

type Sort = "recent" | "warranty";

export default function PurchasesPage() {
  const { t, household, member } = useApp();
  const [items, setItems] = useState<Purchase[]>([]);
  const { loaded, failed, settle } = useLoadState();
  const [editing, setEditing] = useState<Purchase | null | "new">(null);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<PurchaseCategory | "">("");
  const [sort, setSort] = useState<Sort>("recent");
  const [endingOnly, setEndingOnly] = useState(false);
  const hid = household?.id;

  const load = useCallback(async () => {
    if (!hid) return;
    const { data, error } = await supabase()
      .from("purchases")
      .select("*")
      .eq("household_id", hid)
      .order("purchased_on", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false });
    if (settle(error)) setItems((data ?? []) as Purchase[]);
  }, [hid, settle]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load on mount
    load();
  }, [load]);

  useLiveSync(hid, "purchases", { purchases: load });

  // Deep link: /things/purchases?open=<id> opens that purchase.
  useEffect(() => {
    if (!loaded) return;
    const id = new URLSearchParams(window.location.search).get("open");
    if (!id) return;
    const hit = items.find((p) => p.id === id);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-off deep link
    if (hit) setEditing(hit);
    window.history.replaceState(null, "", "/things/purchases");
  }, [loaded, items]);

  const ending = useMemo(() => items.filter((p) => warrantyState(p).state === "soon"), [items]);
  const total = useMemo(() => {
    const dkk = items.filter((p) => p.price != null && p.currency === "DKK");
    return dkk.length ? dkk.reduce((s, p) => s + (p.price ?? 0), 0) : null;
  }, [items]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const out = items.filter((p) => {
      if (category && p.category !== category) return false;
      if (endingOnly && warrantyState(p).state !== "soon") return false;
      if (!q) return true;
      return [p.name, p.brand, p.model, p.store, p.serial_number, p.notes].some((v) => v?.toLowerCase().includes(q));
    });
    if (sort === "warranty") {
      // Active warranties ending soonest first, then expired, then none.
      const rank = (p: Purchase) => {
        const w = warrantyState(p);
        return w.state === "soon" || w.state === "ok" ? 0 : w.state === "expired" ? 1 : 2;
      };
      out.sort((a, b) => {
        const r = rank(a) - rank(b);
        if (r) return r;
        const byDate = (a.warranty_until ?? "").localeCompare(b.warranty_until ?? "");
        // Active: ending soonest first. Expired: most recently expired first.
        return rank(a) === 1 ? -byDate : byDate;
      });
    }
    return out;
  }, [items, query, category, sort, endingOnly]);

  /** The thing inside a ring of the warranty it has left: gold near the end, empty once it's over. */
  function dial(p: Purchase) {
    const w = warrantyState(p);
    return (
      <span className={`dial${w.state === "soon" ? " is-due" : w.state === "ok" ? "" : " is-off"}`} aria-hidden="true">
        <ProgressRing value={warrantyLeft(p)} size={64} stroke={4.5}>
          <Pic name={thingPic(p.name, p.category)} size={42} />
        </ProgressRing>
      </span>
    );
  }
  function warrantyLine(p: Purchase) {
    const w = warrantyState(p);
    if (w.state === "none") return null;
    const text =
      w.state === "expired"
        ? t("warrantyEnded", { date: formatMonthYear(p.warranty_until!) })
        : w.days === 0
          ? t("warrantyEndsToday")
          : t("warrantyLeft", { time: timeLeft(w.days) });
    return (
      <span className={`w-line is-${w.state}`} title={formatLongDate(p.warranty_until!)}>
        {text}
      </span>
    );
  }

  return (
    <>
      {loaded && items.length > 0 && (
        <p className="small muted wish-summary">
          {total != null ? t("purchaseTotal", { n: items.length, sum: formatMoney(total, "DKK") }) : t("purchaseCount", { n: items.length })}
        </p>
      )}

      {items.length > 0 && (
        <div className="purchase-tools">
          <div className="row">
            <label className="search-field grow">
              <Icon name="search" size={18} />
              <input
                className="input"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("search")}
                aria-label={t("searchPurchases")}
              />
            </label>
            <select className="select sort-select" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label={t("sortBy")}>
              <option value="recent">{t("sortRecent")}</option>
              <option value="warranty">{t("sortWarranty")}</option>
            </select>
          </div>
          <div className="chips-row pic-chips" role="group" aria-label={t("purchaseCategory")}>
            {(ending.length > 0 || endingOnly) && (
              <button type="button" className="cal-chip is-warn" aria-pressed={endingOnly} onClick={() => setEndingOnly((v) => !v)}>
                <Icon name="shield" size={17} stroke={2} />
                {t("endingSoon", { n: ending.length })}
              </button>
            )}
            {CATEGORIES.filter((c) => items.some((p) => p.category === c.key)).map((c) => (
              <button key={c.key} type="button" className="cal-chip" aria-pressed={category === c.key} onClick={() => setCategory(category === c.key ? "" : c.key)}>
                <Pic name={thingPic("", c.key)} size={24} />
                {t(`cat_${c.key}`)}
              </button>
            ))}
          </div>
        </div>
      )}

      {failed && <LoadError onRetry={load} />}
      {!loaded && !failed && <SkeletonRows n={3} h={74} />}

      {loaded && !items.length && (
        <EmptyState
          pics={["vacuum", "tv", "sofa"]}
          title={t("emptyPurchasesTitle")}
          hint={t("emptyPurchasesHint")}
        />
      )}

      {loaded && items.length > 0 && !shown.length && <EmptyState compact pics={["box"]} title={t("emptyPurchasesMatch")} />}

      <ul className="board-list purchase-list">
        {shown.map((p) => {
          const owner = member(p.owner_id);
          const sub = [p.brand, p.model].filter(Boolean).join(" · ");
          const hasManual = !!p.manual_url || p.files.some((f) => f.kind === "manual");
          const hasReceipt = !!p.receipt_url || p.files.some((f) => f.kind === "receipt");
          return (
            <li key={p.id}>
              <button type="button" className="purchase" onClick={() => setEditing(p)}>
                {dial(p)}
                <span className="purchase-main">
                  <span className="purchase-title">{p.name}</span>
                  {sub && <span className="purchase-sub">{sub}</span>}
                  {warrantyLine(p)}
                </span>
                <span className="purchase-side">
                  {p.price != null && <span className="purchase-price">{formatMoney(p.price, p.currency)}</span>}
                  <span className="purchase-marks">
                    {hasManual && (
                      <span title={t("fileKind_manual")}>
                        <Icon name="book" size={16} stroke={2} />
                        <span className="sr-only">{t("fileKind_manual")}</span>
                      </span>
                    )}
                    {hasReceipt && (
                      <span title={t("fileKind_receipt")}>
                        <Icon name="receipt" size={16} stroke={2} />
                        <span className="sr-only">{t("fileKind_receipt")}</span>
                      </span>
                    )}
                    {owner && <Avatar name={owner.profile.display_name} color={owner.profile.color} size={24} />}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      <button type="button" className="fab" onClick={() => setEditing("new")}>
        <Icon name="plus" size={20} stroke={2.2} />
        {t("newPurchase")}
      </button>

      {editing && (
        <PurchaseSheet
          purchase={editing === "new" ? null : editing}
          onClose={() => {
            setEditing(null);
            load();
          }}
        />
      )}
    </>
  );
}
