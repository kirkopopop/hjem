// Sheets (bottom drawers), toasts and small shared renderers.
import { esc, hhmm, dur, fmtDateDow, dayKey, addDays, hToHHMM } from './util.js';
import { ICON, KCOLOR } from './icons.js';
import { state } from './store.js';
import { fmtAmount } from './foods.js';
import { foodPic, picUrl } from '../lib/pics.ts';

// Overlays (sheets, toasts, tooltips) go into the mounted view's shadow root so its styles apply.
let layerEl = null;
export const setLayer = el => { layerEl = el; };
export const layer = () => layerEl || document.body;

let openSheetEl = null;
export function openSheet({ title, kind, body, onMount }) {
  closeSheet(true);
  const scrim = document.createElement('div'); scrim.className = 'scrim';
  const sh = document.createElement('div'); sh.className = 'sheet'; sh.setAttribute('role', 'dialog'); sh.setAttribute('aria-modal', 'true'); sh.setAttribute('aria-label', title);
  sh.innerHTML = `<header><h2>${kind ? `<span class="ic" style="--k:${KCOLOR[kind] || 'var(--ink-3)'}">${ICON[kind] || ''}</span>` : ''}${esc(title)}</h2><button class="btn ghost" data-close aria-label="Close">${ICON.close}</button></header><div class="sheet-body">${body}</div>`;
  layer().append(scrim, sh);
  document.body.style.overflow = 'hidden';
  requestAnimationFrame(() => { scrim.classList.add('open'); sh.classList.add('open'); });
  const close = () => closeSheet();
  scrim.addEventListener('click', close); sh.querySelector('[data-close]').addEventListener('click', close);
  const onKey = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  openSheetEl = { scrim, sh, onKey };
  onMount?.(sh.querySelector('.sheet-body'), close);
  return close;
}
export function closeSheet(instant) {
  if (!openSheetEl) return; const { scrim, sh, onKey } = openSheetEl; openSheetEl = null;
  document.body.style.overflow = '';
  document.removeEventListener('keydown', onKey);
  if (instant) { scrim.remove(); sh.remove(); return; }
  scrim.classList.remove('open'); sh.classList.remove('open');
  setTimeout(() => { scrim.remove(); sh.remove(); }, 230);
}
export const sheetOpen = () => !!openSheetEl;

let toastEl, toastTimer;
export function toast(msg, action) {
  toastEl?.remove(); clearTimeout(toastTimer);
  toastEl = document.createElement('div'); toastEl.className = 'toast'; toastEl.setAttribute('role', 'status');
  toastEl.innerHTML = `<span>${esc(msg)}</span>${action ? `<button>${esc(action.label)}</button>` : ''}`;
  if (action) toastEl.querySelector('button').addEventListener('click', () => { action.run(); toastEl.remove(); });
  layer().appendChild(toastEl);
  toastTimer = setTimeout(() => toastEl?.remove(), action ? 6000 : 2600);
}

export function member(id) { return state.members[id] || null; }
export function byline(e) {
  if (e.source === 'mybaby') return `<span class="by" title="Imported from MyBaby">MyBaby</span>`;
  const m = member(e.created_by); if (!m) return '';
  return `<span class="by" title="${esc(m.name)}"><i class="avatar" style="background:${esc(m.color)}" aria-hidden="true">${esc(m.name.trim().charAt(0).toUpperCase())}</i><span class="sr">${esc(m.name)}</span></span>`;
}

const SUB = { formula: 'Formula', breast_milk: 'Breast milk', wet: 'Wet', dirty: 'Dirty', mixed: 'Wet + dirty', dry: 'Dry', left: 'Left', right: 'Right', both: 'Both sides', weight: 'Weight', length: 'Length', head: 'Head' };
export function describe(e) {
  const t = e.kind;
  if (t === 'sleep') {
    const name = e.subtype === 'night' ? 'Night sleep' : 'Nap';
    return { kind: e.subtype === 'night' ? 'sleep' : 'sleep', title: name, sub: e._e ? `${hhmm(e._s)}–${hhmm(e._e)} · ${dur(e._e - e._s)}` : `since ${hhmm(e._s)} · sleeping now` };
  }
  if (t === 'bottle') return { kind: 'bottle', title: `Bottle${e.amount != null ? ` ${Math.round(e.amount)} ml` : ''}`, sub: [SUB[e.subtype] || '', e.note].filter(Boolean).join(' · ') };
  if (t === 'nursing') return { kind: 'nursing', title: 'Nursing', sub: [SUB[e.subtype], e._e ? dur(e._e - e._s) : ''].filter(Boolean).join(' · ') };
  if (t === 'pump') return { kind: 'pump', title: `Pumping${e.amount != null ? ` ${e.amount} ml` : ''}`, sub: [SUB[e.subtype] || e.subtype, e.note].filter(Boolean).join(' · ') };
  if (t === 'solids') {
    const d = e.detail || {}; const bits = [d.meal && cap(d.meal), d.texture && ({ puree: 'smooth', mashed: 'mashed', lumpy: 'lumpy', finger: 'finger food' })[d.texture], d.portion && ({ taste: 'a taste', some: 'some', most: 'most', all: 'all of it' })[d.portion], d.reaction && d.reaction !== 'none' && `reaction: ${d.reaction}`, e.note].filter(Boolean);
    // Each food with its amount when one was noted: "Chicken 200 g, Banana 1 pc".
    const foods = e.foods.map(f => [f, fmtAmount(d.amounts?.[f])].filter(Boolean).join(' '));
    return { kind: 'solids', title: foods.length ? foods.join(', ') : (d.text || 'Meal'), sub: bits.join(' · ') };
  }
  if (t === 'nappy') return { kind: 'nappy', title: `Nappy · ${SUB[e.subtype] || 'Wet'}`, sub: e.note || '' };
  if (t === 'med') return e.subtype === 'vitamin_d' ? { kind: 'vitd', title: 'Vitamin D', sub: [e.amount != null ? `${e.amount} ${e.unit || 'µg'}` : '', e.note].filter(Boolean).join(' · ') } : { kind: 'med', title: cap(e.detail?.name || e.subtype || 'Medicine'), sub: [e.amount != null ? `${e.amount} ${e.unit || ''}` : '', e.note].filter(Boolean).join(' · ') };
  if (t === 'growth') return { kind: 'growth', title: `${SUB[e.subtype] || 'Measurement'} ${e.amount} ${e.unit || ''}`, sub: [e.detail?.where === 'home' ? 'Home' : e.detail?.where === 'visitor' ? 'Health visitor' : e.detail?.where === 'doctor' ? 'Doctor' : '', e.note].filter(Boolean).join(' · ') };
  if (t === 'milestone') return { kind: 'milestone', title: e.detail?.label || e.note || 'Milestone', sub: e.detail?.label ? (e.note || '') : '' };
  if (t === 'bath') return { kind: 'bath', title: 'Bath', sub: e._e ? dur(e._e - e._s) : '' };
  if (t === 'walk') return { kind: 'walk', title: 'Walk', sub: e._e ? `${hhmm(e._s)}–${hhmm(e._e)} · ${dur(e._e - e._s)}` : '' };
  return { kind: 'note', title: 'Note', sub: e.note || '' };
}
// ---- pictures: the same small drawings as the rest of hjem (public/pics) ----
export const pic = (name, size = 32) => `<img class="pic" src="${picUrl(name)}" width="${size}" height="${size}" alt="" draggable="false">`;
const KIND_PIC = { bottle: 'bottle', nursing: 'bottle', pump: 'bottle', solids: 'porridge', nappy: 'nappies', med: 'medicine', growth: 'scale', milestone: 'star', bath: 'duck', walk: 'pram', note: 'note' };
export const kindPic = kind => KIND_PIC[kind] || 'note';
export function eventPics(e) {
  if (e.kind === 'sleep') return [e.subtype === 'night' ? 'moon' : 'nap'];
  if (e.kind === 'solids' && e.foods.length) return [...new Set(e.foods.map(foodPic))].slice(0, 2);
  return [kindPic(e.kind)];
}

/** A ring filled to `value` (0..1) with anything in the middle. Not animated: these views redraw as time passes. */
export function ring(value, size, stroke, inner, color = 'var(--accent)') {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, v = Math.max(0, Math.min(1, value || 0));
  const circle = extra => `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke-width="${stroke}" ${extra}/>`;
  return `<span class="dial" style="--k:${color};width:${size}px;height:${size}px"><svg width="${size}" height="${size}" aria-hidden="true">${circle('class="dial-track"')}${v > 0 ? circle(`class="dial-value" stroke-linecap="round" stroke-dasharray="${(c * v).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 ${size / 2} ${size / 2})"`) : ''}</svg>${inner}</span>`;
}

/** Where a value and its target band sit along a scale, in percent. */
export function gaugeAt({ v, lo, hi, min, max }) {
  const at = x => Math.max(0, Math.min(100, ((x - min) / (max - min)) * 100));
  return { at: at(v), from: at(lo), to: at(hi) };
}
/** A target as a picture: the band to be in, and a marker for where things are. Counts of a few things show as dots. */
export function gauge(g, status) {
  if (g.of) return `<span class="gauge-dots is-${status}" aria-hidden="true">${[...Array(g.of).keys()].map(i => `<i${i < g.v ? ' class="on"' : ''}></i>`).join('')}</span>`;
  const p = gaugeAt(g);
  return `<span class="gauge is-${status}" aria-hidden="true"><i class="gauge-band" style="left:${p.from.toFixed(1)}%;right:${(100 - p.to).toFixed(1)}%"></i><i class="gauge-dot" style="left:${p.at.toFixed(1)}%"></i></span>`;
}

const cap = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;

export function entryRow(e) {
  const d = describe(e);
  return `<button class="entry" data-id="${esc(e.id)}"><span class="t">${hhmm(e._s)}</span><span class="pics">${eventPics(e).map(p => pic(p, 34)).join('')}</span><span class="txt"><b>${esc(d.title)}</b>${d.sub ? `<div class="s">${esc(d.sub)}</div>` : ''}</span>${byline(e)}</button>`;
}

export function dayLabel(k) {
  const today = dayKey(new Date()), yest = dayKey(addDays(new Date(), -1));
  if (k === today) return 'Today'; if (k === yest) return 'Yesterday';
  const [y, m, d] = k.split('-').map(Number); return fmtDateDow(new Date(y, m - 1, d));
}

// Two tiles over a timeline: average wake-up and bedtime across the last 7 days, with the shift from the week before.
export function rhythmStrip(r) {
  const shift = (now, before) => {
    if (now == null || before == null) return '';
    const min = Math.round((now - before) * 60);
    if (Math.abs(min) < 5) return 'Same as before';
    return `${Math.abs(min)} min ${min > 0 ? 'later' : 'earlier'} than before`;
  };
  const tile = (label, h, before) => `<div class="kpi"><span class="label">${label}</span><span class="val">${hToHHMM(h)}</span>${h == null ? '' : `<span class="delta">${shift(h, before)}</span>`}</div>`;
  return `<div class="kpis rhythm">${tile('Average wake-up', r.wake, r.prevWake)}${tile('Average bedtime', r.bed, r.prevBed)}</div>`;
}
