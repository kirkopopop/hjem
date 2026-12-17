// History: day-by-day entries with filters, a two-week timeline and a jump-to-date.
import { esc, dayKey, keyAdd, fromKey, addDays, hhmm } from '../util.js';
import { events, state } from '../store.js';
import { model, rhythm } from '../analytics.js';
import { entryRow, dayLabel, pic, rhythmStrip } from '../ui.js';
import { editEvent } from '../sheets.js';
import { actogram } from '../charts.js';
import { dayRows } from './today.js';

// Multi-select filters: none selected = everything. "Other" catches kinds that are no longer logged
// from the quick buttons (nappies, vitamin D, medicine, milestones, baths, walks, notes).
const FILTERS = [['sleep', 'Sleep'], ['feed', 'Milk'], ['solids', 'Food'], ['growth', 'Growth'], ['other', 'Other']];
const FILTER_PIC = { sleep: 'moon', feed: 'bottle', solids: 'porridge', growth: 'scale', other: 'star' };
const MAIN = new Set(['sleep', 'bottle', 'nursing', 'pump', 'solids', 'growth']);
const match1 = (f, e) => f === 'feed' ? (e.kind === 'bottle' || e.kind === 'nursing' || e.kind === 'pump') : f === 'other' ? !MAIN.has(e.kind) : e.kind === f;
const ui = { filters: new Set(), days: 7, end: null };
const match = e => !ui.filters.size || [...ui.filters].some(f => match1(f, e));

const on = f => !ui.filters.size || ui.filters.has(f);
const legend = () => [
  on('sleep') && '<span><i class="sw" style="background:var(--night)"></i>Night</span><span><i class="sw" style="background:var(--nap)"></i>Nap</span>',
  on('feed') && '<span><i class="sw dot" style="background:var(--bottle)"></i>Bottle</span>',
  on('solids') && '<span><i class="sw dia" style="background:var(--solid)"></i>Food</span>',
  on('other') && '<span><i class="sw dot" style="background:var(--nappy)"></i>Nappy</span>',
].filter(Boolean).join('') || '<span class="faint">Growth isn’t drawn on the timeline</span>';

export function render(root) {
  const ev = events(); const m = model(ev, state.version, state.baby);
  const endKey = ui.end || dayKey(new Date());
  const keys = [...Array(ui.days).keys()].map(i => keyAdd(endKey, -i));
  const byDay = new Map(keys.map(k => [k, []]));
  for (const e of ev) { const k = dayKey(e._s); if (byDay.has(k) && match(e)) byDay.get(k).push(e); }
  const first = ev[0] ? dayKey(ev[0]._s) : endKey;
  // With nothing on any of the days, one message says so instead of a box for each.
  const none = !keys.some(k => byDay.get(k).length);
  const nothing = `<p class="empty">Nothing logged${ui.filters.size ? ' for this filter' : ''}`;
  const blocks = none ? `<div class="panel">${nothing} in these ${ui.days} days.</p></div>` : keys.map(k => {
    const list = byDay.get(k).slice().reverse(); const d = m.days.get(k); const n0 = m.nights.get(k); const n = n0?.segs.length ? n0 : null;
    // The day at a glance: each total beside its picture, read out in words.
    const bit = (p, text, said) => `<span>${pic(p, 20)}<span aria-hidden="true">${esc(text)}</span><span class="sr">${esc(said)}</span></span>`;
    const bits = [];
    if (d?.ml) bits.push(bit('bottle', `${Math.round(d.ml)} ml`, `${Math.round(d.ml)} ml of milk`));
    if (d?.solids.length) bits.push(bit('porridge', String(d.solids.length), `${d.solids.length} meal${d.solids.length > 1 ? 's' : ''}`));
    if (d?.napH) bits.push(bit('nap', `${d.napH.toFixed(1)} h`, `${d.napH.toFixed(1)} hours of naps`));
    if (n) bits.push(bit('moon', hhmm(n.bed), `night from ${hhmm(n.bed)}`));
    return `<div class="daylabel"><span>${esc(dayLabel(k))}</span><span class="daybits">${bits.join('')}</span></div>
      <div class="panel" style="padding:2px 12px">${list.length ? `<div class="entries">${list.map(entryRow).join('')}</div>` : `${nothing}.</p>`}</div>`;
  }).join('');
  root.innerHTML = `
    <section class="h-tools">
      <div class="chips" role="group" aria-label="Filter (pick one or more)"><button class="chip-btn" data-f="all" aria-pressed="${!ui.filters.size}">All</button>${FILTERS.map(([k, l]) => `<button class="chip-btn" data-f="${k}" aria-pressed="${ui.filters.has(k)}">${pic(FILTER_PIC[k], 22)}${l}</button>`).join('')}</div>
      <input type="date" id="h-date" aria-label="Jump to a day" value="${endKey}" max="${dayKey(new Date())}" min="${first}">
    </section>
    <section style="margin-top:12px"><div class="panel"><h3>Two weeks, hour by hour</h3>${ui.end ? `<div class="sub">Ending ${esc(dayLabel(endKey))}</div>` : ''}${rhythmStrip(rhythm(m, endKey))}<div class="chart" id="h-acto"></div>
      <div class="legend">${legend()}</div></div></section>
    <section style="gap:0">${blocks}
      <div class="row" style="justify-content:center;margin-top:16px">${keys[keys.length - 1] > first ? `<button class="btn secondary" data-more>Show 7 earlier days</button>` : `<p class="faint small">Start of the log</p>`}${ui.end ? `<button class="btn ghost" data-today>Back to today</button>` : ''}</div>
    </section>`;
  root.querySelectorAll('[data-f]').forEach(b => b.addEventListener('click', () => {
    const f = b.dataset.f;
    if (f === 'all') ui.filters.clear();
    else if (ui.filters.has(f)) ui.filters.delete(f);
    else ui.filters.add(f);
    if (ui.filters.size === FILTERS.length) ui.filters.clear(); // everything picked = All
    render(root);
  }));
  root.querySelectorAll('.entry').forEach(b => b.addEventListener('click', () => editEvent(state.events.get(b.dataset.id))));
  root.querySelector('[data-more]')?.addEventListener('click', () => { ui.days += 7; render(root); });
  root.querySelector('[data-today]')?.addEventListener('click', () => { ui.end = null; ui.days = 7; render(root); });
  root.querySelector('#h-date').addEventListener('change', e => { if (e.target.value) { ui.end = e.target.value === dayKey(new Date()) ? null : e.target.value; ui.days = 7; render(root); } });
  const days = [...Array(14).keys()].map(i => addDays(fromKey(endKey), -i)); // newest day on top
  actogram(root.querySelector('#h-acto'), dayRows(ev.filter(match), days), { label: 'Sleep and feeds, two weeks' });
}
