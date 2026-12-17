"use client";

import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { useApp, type Member } from "@/components/AppProvider";
import { Avatar, Icon } from "@/components/Icon";
import { EmptyState, LoadError, Skeleton } from "@/components/ui";
import { Pic, PicTile } from "@/components/Pic";
import { thingPic } from "@/lib/pics";
import { WishSheet, type ForWhom } from "@/components/WishSheet";
import { PurchaseSheet } from "@/components/PurchaseSheet";
import type { WishItem } from "@/lib/types";
import { usePhotoUrls } from "@/lib/wishPhotos";
import { compareWishes, formatMoney, hostOf } from "@/lib/things";
import { formatDayMonth } from "@/lib/dates";
import { useLiveSync } from "@/lib/useLiveSync";
import { useLoadState } from "@/lib/useLoadState";

const BOUGHT_PREVIEW = 5;
const ALL = "all";

/** The wish's own photo, or a drawing of it when there is none (or while it loads). */
function WishPhoto({ url, children }: { url?: string; children: React.ReactNode }) {
  const [broken, setBroken] = useState<string | null>(null);
  if (!url || broken === url) return children;
  // eslint-disable-next-line @next/next/no-img-element -- private, short-lived link
  return <img className="wish-photo" src={url} alt="" draggable={false} onError={() => setBroken(url)} />;
}

/** "Bought!" — offer to keep warranty, receipt and manual for the thing just bought. */
function BoughtPrompt({ item, photo, onTrack, onClose }: { item: WishItem; photo?: string; onTrack: () => void; onClose: () => void }) {
  const { t } = useApp();
  const titleId = useId();
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet bought-prompt" role="dialog" aria-modal="true" aria-labelledby={titleId} onClick={(e) => e.stopPropagation()}>
        <span className="bought-ico" aria-hidden="true">
          <WishPhoto url={photo}>
            <Pic name={thingPic(item.title)} size={76} />
          </WishPhoto>
        </span>
        <h2 id={titleId}>{t("boughtTitle")}</h2>
        <p className="muted">{t("boughtLead", { title: item.title })}</p>
        <div className="row">
          <button type="button" className="btn secondary grow" onClick={onClose}>
            {t("notNow")}
          </button>
          <button type="button" className="btn grow" onClick={onTrack}>
            <Icon name="shield" size={18} />
            {t("trackPurchase")}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function WishlistPage() {
  const { t, locale, userId, household, members, member, notify, fail, celebrate } = useApp();
  const [items, setItems] = useState<WishItem[]>([]);
  const { loaded, failed, settle } = useLoadState();
  const [filter, setFilter] = useState<string>(ALL);
  const [editing, setEditing] = useState<WishItem | null | "new">(null);
  const [prompt, setPrompt] = useState<WishItem | null>(null);
  const [tracking, setTracking] = useState<WishItem | null>(null);
  const [showAllBought, setShowAllBought] = useState(false);
  const hid = household?.id;

  // Me first, then everyone else, then the home.
  const people = useMemo<Member[]>(() => {
    const ps = members.filter((m) => m.role !== "device");
    return [...ps.filter((m) => m.user_id === userId), ...ps.filter((m) => m.user_id !== userId)];
  }, [members, userId]);

  const load = useCallback(async () => {
    if (!hid) return;
    const sb = supabase();
    const since = new Date(Date.now() - 60 * 86_400_000).toISOString();
    const [wanted, bought] = await Promise.all([
      sb.from("wishlist_items").select("*").eq("household_id", hid).eq("status", "wanted"),
      sb
        .from("wishlist_items")
        .select("*")
        .eq("household_id", hid)
        .eq("status", "bought")
        .gte("bought_at", since)
        .order("bought_at", { ascending: false })
        .limit(50),
    ]);
    if (!settle(wanted.error ?? bought.error)) return;
    setItems([...((wanted.data ?? []) as WishItem[]), ...((bought.data ?? []) as WishItem[])]);
  }, [hid, settle]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load on mount
    load();
  }, [load]);

  // Live sync with the other phone and the wall tablet.
  useLiveSync(hid, "wishlist", { wishlist_items: load });

  const photoUrls = usePhotoUrls(items.flatMap((x) => x.photos?.slice(0, 1) ?? []));
  const cover = (item: WishItem): string | undefined => photoUrls[item.photos?.[0] ?? ""];

  async function setStatus(item: WishItem, status: WishItem["status"], from?: Element | null) {
    const patch = status === "bought" ? { status, bought_at: new Date().toISOString(), bought_by: userId } : { status, bought_at: null, bought_by: null };
    setItems((xs) => xs.map((x) => (x.id === item.id ? { ...x, ...patch } : x)));
    if (status === "bought") celebrate(from ?? null);
    const { error } = await supabase().from("wishlist_items").update({ status }).eq("id", item.id);
    if (error) {
      fail(error.message);
      load();
      return;
    }
    if (status === "bought" && !item.purchase_id) setPrompt({ ...item, ...patch });
    // Un-buying a tracked item keeps its purchase record (receipt, warranty, files): say so, and offer the way back.
    if (status === "wanted" && item.purchase_id) {
      notify(t("backOnWishlist", { title: item.title }), { undo: () => setStatus({ ...item, ...patch }, "bought") });
    }
  }

  const matches = (x: WishItem) => filter === ALL || (filter === "" ? x.for_user_id === null : x.for_user_id === filter);
  const wanted = useMemo(() => items.filter((x) => x.status === "wanted" && matches(x)).sort(compareWishes),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- matches depends only on filter
    [items, filter]);
  const bought = useMemo(() => items.filter((x) => x.status === "bought" && matches(x)),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- matches depends only on filter
    [items, filter]);

  const total = useMemo(() => {
    const dkk = wanted.filter((x) => x.price_estimate != null && x.currency === "DKK");
    return dkk.length ? dkk.reduce((s, x) => s + (x.price_estimate ?? 0), 0) : null;
  }, [wanted]);

  /** Whose it is, drawn: a person's avatar, or the house. */
  function forWhom(item: WishItem) {
    const m = member(item.for_user_id);
    return m ? (
      <Avatar name={m.profile.display_name} color={m.profile.color} size={26} />
    ) : (
      <span className="for-home">
        <Icon name="home" size={15} stroke={2} />
      </span>
    );
  }
  const ownerName = (item: WishItem) => {
    const m = member(item.for_user_id);
    return m ? t("forPerson", { name: m.profile.display_name }) : t("forHomeLong");
  };
  const lockTitle = (item: WishItem) => (item.for_user_id && item.for_user_id !== userId ? t("giftIdea") : t("visPrivate"));

  /** Something wanted: its picture, what it costs, who it's for. */
  function card(item: WishItem) {
    return (
      <li key={item.id} className="wish-card">
        <button type="button" className="wish-main" onClick={() => setEditing(item)}>
          <span className="wish-pic">
            <WishPhoto url={cover(item)}>
              <Pic name={thingPic(item.title)} size={84} />
            </WishPhoto>
            {item.priority === "high" && <span className="wish-soon">{t("wish_high")}</span>}
          </span>
          <span className="wish-title">{item.title}</span>
          <span className="sr-only">{ownerName(item)}</span>
          {(item.price_estimate != null || item.priority === "low") && (
            <span className="wish-price">
              {[item.price_estimate != null && `~${formatMoney(item.price_estimate, item.currency)}`, item.priority === "low" && t("wish_low")].filter(Boolean).join(" · ")}
            </span>
          )}
        </button>
        <button
          type="button"
          className="check"
          aria-label={t("markBought", { title: item.title })}
          title={t("markBought", { title: item.title })}
          onClick={(e) => setStatus(item, "bought", e.currentTarget)}
        />
        <span className="wish-marks">
          {item.is_private && (
            <span className="wish-lock" title={lockTitle(item)}>
              <Icon name="lock" size={14} stroke={2.2} />
              <span className="sr-only">{lockTitle(item)}</span>
            </span>
          )}
          {item.url && (
            <a className="wish-link" href={item.url} target="_blank" rel="noopener noreferrer" aria-label={`${t("openLink")}: ${hostOf(item.url)}`}>
              <Icon name="link" size={16} stroke={2} />
            </a>
          )}
          {filter === ALL && forWhom(item)}
        </span>
      </li>
    );
  }

  /** Something bought: one quiet line. */
  function boughtRow(item: WishItem) {
    const by = member(item.bought_by);
    return (
      <li key={item.id} className="task wish is-done">
        <button type="button" className="check on" aria-label={t("markWanted", { title: item.title })} onClick={(e) => setStatus(item, "wanted", e.currentTarget)}>
          <Icon name="check" size={18} stroke={2.6} />
        </button>
        <WishPhoto url={cover(item)}>
          <PicTile name={thingPic(item.title)} />
        </WishPhoto>
        <button type="button" className="task-main" onClick={() => setEditing(item)}>
          <span className="task-title">{item.title}</span>
          <span className="task-facts">
            {by && <Avatar name={by.profile.display_name} color={by.profile.color} size={18} />}
            {[item.bought_at && formatDayMonth(item.bought_at.slice(0, 10), locale), item.purchase_id && t("tracked")].filter(Boolean).join(" · ")}
          </span>
        </button>
        {!item.purchase_id && (
          <button type="button" className="btn small soft" onClick={() => setTracking(item)}>
            {t("trackIt")}
          </button>
        )}
      </li>
    );
  }

  const boughtShown = showAllBought ? bought : bought.slice(0, BOUGHT_PREVIEW);
  const newFor: ForWhom = filter === ALL ? (member(userId)?.role === "device" ? "" : userId ?? "") : filter;
  const segmentedFilter = people.length <= 2;

  return (
    <>
      {segmentedFilter ? (
        <div className="segmented wish-filter" role="group" aria-label={t("forWhom")}>
          <button type="button" aria-pressed={filter === ALL} onClick={() => setFilter(ALL)}>
            {t("allWishes")}
          </button>
          {people.map((m) => (
            <button key={m.user_id} type="button" aria-pressed={filter === m.user_id} onClick={() => setFilter(m.user_id)}>
              {m.profile.display_name}
            </button>
          ))}
          <button type="button" aria-pressed={filter === ""} onClick={() => setFilter("")}>
            {t("forHome")}
          </button>
        </div>
      ) : (
        <select className="select wish-filter" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label={t("forWhom")}>
          <option value={ALL}>{t("allWishes")}</option>
          {people.map((m) => (
            <option key={m.user_id} value={m.user_id}>
              {m.profile.display_name}
            </option>
          ))}
          <option value="">{t("forHomeLong")}</option>
        </select>
      )}

      {loaded && wanted.length > 0 && (
        <p className="small muted wish-summary">
          {total != null ? t("wishTotal", { n: wanted.length, sum: formatMoney(total, "DKK") }) : t("wishCount", { n: wanted.length })}
        </p>
      )}

      {failed && <LoadError onRetry={load} />}
      {!loaded && !failed && (
        <ul className="wish-grid" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <li key={i}>
              <Skeleton h={190} r={18} />
            </li>
          ))}
        </ul>
      )}

      {loaded && !wanted.length && (
        <EmptyState
          pics={filter === "" ? ["sofa", "lamp", "plant"] : ["shoe", "gift", "book"]}
          title={filter === ALL ? t("emptyWishTitle") : t("emptyWishFilterTitle")}
          hint={filter === ALL ? t("emptyWishHint") : undefined}
        />
      )}

      {wanted.length > 0 && <ul className="wish-grid">{wanted.map(card)}</ul>}

      {bought.length > 0 && (
        <section aria-label={t("boughtRecently")}>
          <h2 className="section-label">{t("boughtRecently")}</h2>
          <ul className="board-list">
            {boughtShown.map(boughtRow)}
            {bought.length > BOUGHT_PREVIEW && (
              <li>
                <button type="button" className="show-more" onClick={() => setShowAllBought((v) => !v)}>
                  {showAllBought ? t("showLess") : t("showMore", { n: bought.length - BOUGHT_PREVIEW })}
                </button>
              </li>
            )}
          </ul>
        </section>
      )}

      <button type="button" className="fab" onClick={() => setEditing("new")}>
        <Icon name="plus" size={20} stroke={2.2} />
        {t("newWish")}
      </button>

      {editing && (
        <WishSheet
          item={editing === "new" ? null : editing}
          initialFor={newFor}
          onTrack={(it) => {
            setEditing(null);
            setTracking(it);
          }}
          onClose={() => {
            setEditing(null);
            load();
          }}
        />
      )}

      {prompt && (
        <BoughtPrompt
          item={prompt}
          photo={cover(prompt)}
          onClose={() => setPrompt(null)}
          onTrack={() => {
            setTracking(prompt);
            setPrompt(null);
          }}
        />
      )}

      {tracking && (
        <PurchaseSheet
          purchase={null}
          draft={{
            name: tracking.title,
            price: tracking.price_estimate,
            currency: tracking.currency,
            owner_id: tracking.for_user_id,
            product_url: tracking.url,
            notes: tracking.notes,
            fromWishId: tracking.id,
          }}
          onClose={(saved) => {
            setTracking(null);
            if (saved) notify(t("tracked"));
            load();
          }}
        />
      )}
    </>
  );
}
