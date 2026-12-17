"use client";

import { useEffect, useId, useRef, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { useApp } from "./AppProvider";
import { Icon } from "./Icon";
import { ToggleRow } from "./ui";
import type { TaskPriority, WishItem } from "@/lib/types";
import { MAX_PHOTOS, deletePhotos, shrinkPhoto, uploadPhotos, usePhotoUrls } from "@/lib/wishPhotos";
import { CURRENCIES, formatMoney, normalizeUrl, parseMoney } from "@/lib/things";

/** Who a wish is for: a member's user id, or "" for the home. */
export type ForWhom = string;

export function WishSheet({
  item,
  initialFor = "",
  onClose,
  onTrack,
}: {
  item: WishItem | null;
  initialFor?: ForWhom;
  onClose: () => void;
  /** Open the purchase form pre-filled from this (bought) wish. */
  onTrack?: (item: WishItem) => void;
}) {
  const { t, userId, household, members, member, confirm, notify } = useApp();
  const isNew = !item;
  const titleId = useId();
  const firstField = useRef<HTMLInputElement>(null);
  const people = members.filter((m) => m.role !== "device");
  const isDevice = member(userId)?.role === "device";
  const canSetPrivacy = !isDevice && (isNew || item?.created_by === userId);

  const [title, setTitle] = useState(item?.title ?? "");
  const [forWhom, setForWhom] = useState<ForWhom>(item ? item.for_user_id ?? "" : initialFor);
  const [priority, setPriority] = useState<TaskPriority>(item?.priority ?? "medium");
  const [isPrivate, setIsPrivate] = useState(item?.is_private ?? false);
  const [price, setPrice] = useState(item?.price_estimate != null ? String(item.price_estimate) : "");
  const [currency, setCurrency] = useState(item?.currency ?? "DKK");
  const [url, setUrl] = useState(item?.url ?? "");
  const [notes, setNotes] = useState(item?.notes ?? "");
  const [bought, setBought] = useState(item?.status === "bought");
  // Photos: what's stored and kept, and what's waiting to upload on save.
  const [photos, setPhotos] = useState<string[]>(item?.photos ?? []);
  const [added, setAdded] = useState<{ blob: Blob; url: string }[]>([]);
  const [reading, setReading] = useState(false);
  const photoInput = useRef<HTMLInputElement>(null);
  const photoUrls = usePhotoUrls(item?.photos ?? []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const priceNum = price.trim() ? parseMoney(price) : null;
  const priceBad = !!price.trim() && priceNum === null;
  const link = normalizeUrl(url);
  const urlBad = !!url.trim() && !link;

  // Focus once on open; Escape closes. onClose lives in a ref so a parent refresh doesn't re-run this.
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  useEffect(() => {
    if (isNew) firstField.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && closeRef.current();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isNew]);

  // Previews hold the photo in memory until they're let go.
  const previews = useRef<string[]>([]);
  useEffect(() => () => previews.current.forEach((u) => URL.revokeObjectURL(u)), []);

  async function addPhotos(list: FileList | null) {
    const picked = Array.from(list ?? []);
    if (!picked.length) return;
    const room = MAX_PHOTOS - photos.length - added.length;
    if (picked.length > room) notify(t("photoLimit", { n: MAX_PHOTOS }), 3600);
    setReading(true);
    for (const f of picked.slice(0, room)) {
      const blob = await shrinkPhoto(f);
      if (!blob) {
        notify(t("photoUnreadable", { name: f.name }), 3600);
        continue;
      }
      const url = URL.createObjectURL(blob);
      previews.current.push(url);
      setAdded((xs) => [...xs, { blob, url }]);
    }
    setReading(false);
    if (photoInput.current) photoInput.current.value = "";
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!household || !userId || priceBad || urlBad || reading) return;
    setBusy(true);
    setError(null);
    const id = item?.id ?? crypto.randomUUID();
    // Photos go up first, so the wish only ever points at ones that exist.
    const up = await uploadPhotos(household.id, id, added.map((a) => a.blob));
    if (up.error) {
      setError(up.error);
      setBusy(false);
      return;
    }
    const fields = {
      title: title.trim(),
      for_user_id: forWhom || null,
      priority,
      is_private: canSetPrivacy ? isPrivate : item?.is_private ?? false,
      price_estimate: priceNum,
      currency,
      url: link,
      notes: notes.trim() || null,
      status: bought ? "bought" : "wanted",
      photos: [...photos, ...up.paths],
    };
    const sb = supabase();
    const { error } = isNew
      ? await sb.from("wishlist_items").insert({ ...fields, id, household_id: household.id, created_by: userId })
      : await sb.from("wishlist_items").update(fields).eq("id", id);
    if (error) {
      await deletePhotos(up.paths);
      setError(error.message);
      setBusy(false);
      return;
    }
    await deletePhotos((item?.photos ?? []).filter((p) => !photos.includes(p)));
    onClose();
  }

  async function remove() {
    if (!item || !(await confirm({ title: t("deleteWishConfirm"), action: t("delete") }))) return;
    setBusy(true);
    // Photos first: once the wish is gone, only whoever uploaded a photo may delete it.
    const photoError = await deletePhotos(item.photos ?? []);
    if (photoError) {
      setError(photoError);
      setBusy(false);
      return;
    }
    const { error } = await supabase().from("wishlist_items").delete().eq("id", item.id);
    if (error) {
      setError(error.message);
      setBusy(false);
      return;
    }
    onClose();
  }

  const shown = [
    ...photos.map((path) => ({ key: path, url: photoUrls[path], drop: () => setPhotos((xs) => xs.filter((x) => x !== path)) })),
    ...added.map((a) => ({ key: a.url, url: a.url, drop: () => setAdded((xs) => xs.filter((x) => x.url !== a.url)) })),
  ];

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <form
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
        onSubmit={save}
      >
        <div className="sheet-head">
          <h2 id={titleId}>{isNew ? t("newWish") : t("editWish")}</h2>
          <button type="button" className="icon-btn" aria-label={t("cancel")} onClick={onClose}>
            <Icon name="close" />
          </button>
        </div>

        {!isNew && (
          <div className="segmented" role="group" aria-label={t("status")}>
            <button type="button" aria-pressed={!bought} onClick={() => setBought(false)}>
              {t("wishlist")}
            </button>
            <button type="button" aria-pressed={bought} onClick={() => setBought(true)}>
              <Icon name="check" size={16} stroke={2.4} />
              {t("boughtRecently")}
            </button>
          </div>
        )}

        <label className="field">
          <span>{t("title")}</span>
          <input
            ref={firstField}
            className="input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t("wishTitlePlaceholder")}
            required
            maxLength={200}
          />
        </label>

        <div className="field">
          <span>{t("photos")}</span>
          <div className="photo-strip">
            {shown.map((p, i) => (
              <div key={p.key} className="photo-tile">
                {p.url && (
                  <a href={p.url} target="_blank" rel="noopener noreferrer" aria-label={t("openPhoto", { n: i + 1 })}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- private, short-lived link */}
                    <img src={p.url} alt="" />
                  </a>
                )}
                <button type="button" className="photo-drop" aria-label={t("removePhoto", { n: i + 1 })} onClick={p.drop} disabled={busy}>
                  <Icon name="close" size={14} stroke={2.4} />
                </button>
              </div>
            ))}
            {shown.length < MAX_PHOTOS && (
              <button type="button" className="photo-add" onClick={() => photoInput.current?.click()} disabled={busy || reading}>
                <Icon name="plus" size={20} stroke={2.2} />
                {reading ? t("working") : t("addPhoto")}
              </button>
            )}
          </div>
          <input ref={photoInput} type="file" accept="image/*" multiple hidden aria-label={t("addPhoto")} onChange={(e) => addPhotos(e.target.files)} />
        </div>

        <div className="field">
          <span>{t("forWhom")}</span>
          {people.length <= 3 ? (
            <div className="segmented" role="group" aria-label={t("forWhom")}>
              {people.map((m) => (
                <button key={m.user_id} type="button" aria-pressed={forWhom === m.user_id} onClick={() => setForWhom(m.user_id)}>
                  <i className="for-dot" style={{ background: m.profile.color }} aria-hidden="true" />
                  <span className="seg-text">{m.profile.display_name}</span>
                </button>
              ))}
              <button type="button" aria-pressed={forWhom === ""} onClick={() => setForWhom("")}>
                <Icon name="home" size={16} />
                {t("forHome")}
              </button>
            </div>
          ) : (
            <select className="select" value={forWhom} onChange={(e) => setForWhom(e.target.value)}>
              {people.map((m) => (
                <option key={m.user_id} value={m.user_id}>
                  {m.profile.display_name}
                </option>
              ))}
              <option value="">{t("forHomeLong")}</option>
            </select>
          )}
        </div>

        <div className="field">
          <span>{t("wishPriority")}</span>
          <div className="segmented prio-seg" role="group" aria-label={t("wishPriority")}>
            {(["high", "medium", "low"] as const).map((p) => (
              <button key={p} type="button" aria-pressed={priority === p} onClick={() => setPriority(p)}>
                <i className={`prio-dot ${p}`} aria-hidden="true" />
                {t(`wish_${p}`)}
              </button>
            ))}
          </div>
        </div>

        {canSetPrivacy && (
          <ToggleRow
            icon="lock"
            title={t("visPrivate")}
            hint={isPrivate ? t("wishPrivateHint") : t("wishSharedHint")}
            on={isPrivate}
            onChange={setIsPrivate}
          />
        )}

        <div className="money-row">
          <label className="field grow">
            <span>{t("estPrice")}</span>
            <input
              className="input"
              inputMode="decimal"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              placeholder="1500"
              aria-invalid={priceBad}
            />
          </label>
          <label className="field currency-field">
            <span className="sr-only">Currency</span>
            <select className="select" value={currency} onChange={(e) => setCurrency(e.target.value)} aria-label="Currency">
              {CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
        </div>
        {priceNum != null && <small className="muted money-preview">{formatMoney(priceNum, currency)}</small>}

        <label className="field">
          <span>{t("whereToBuy")}</span>
          <div className="link-input">
            <input
              className="input"
              type="url"
              inputMode="url"
              autoCapitalize="none"
              autoCorrect="off"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder={t("urlPlaceholder")}
              aria-invalid={urlBad}
            />
            {link && (
              <a className="icon-btn" href={link} target="_blank" rel="noopener noreferrer" aria-label={t("openLink")}>
                <Icon name="external" size={20} />
              </a>
            )}
          </div>
        </label>

        <label className="field">
          <span>{t("notes")}</span>
          <textarea className="textarea" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} />
        </label>

        {item && item.status === "bought" && !item.purchase_id && onTrack && (
          <button type="button" className="btn soft block" onClick={() => onTrack(item)}>
            <Icon name="shield" size={18} />
            {t("trackPurchase")}
          </button>
        )}

        {error && <p className="error" role="alert">{t("somethingWrong", { msg: error })}</p>}

        <div className="row">
          {!isNew && (
            <button type="button" className="btn danger" onClick={remove} disabled={busy}>
              {t("delete")}
            </button>
          )}
          <span className="grow" />
          <button type="submit" className="btn" disabled={busy || reading || !title.trim() || priceBad || urlBad}>
            {busy ? t("working") : t("save")}
          </button>
        </div>
      </form>
    </div>
  );
}
