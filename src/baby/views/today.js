// Today: live status, quick log, today's totals, timeline and entries.
import { esc, hhmm, dur, dayKey, fromKey, addDays, hourOf, ageMonths } from '../util.js';
import { events, state } from '../store.js';
import { model, current, predictNext, rhythm, milkBand } from '../analytics.js';
import { ICON } from '../icons.js';
import { entryRow, eventPics, kindPic, pic, rhythmStrip, ring } from '../ui.js';
import { sky } from '../../lib/daylight.ts';
import { openFor, editEvent, startSleep, stopSleep, sleepSheet } from '../sheets.js';
import { actogram } from '../charts.js';

const ago = d => d ? dur(Date.now() - d) + ' ago' : '–';
const TILES = [['sleep', 'Sleep'], ['bottle', 'Bottle'], ['solids', 'Meal'], ['growth', 'Growth']];

// The same hills and sky as Home's banner: the sun or moon is where it really is now.
function heroScene(now) {
  const { day, t } = sky(now); const x = 282 + 34 * t, y = 66 - 30 * Math.sin(Math.PI * t);
  const stars = [[232, 18, 1], [262, 92, 1.2], [276, 24, 1], [328, 72, 1.3], [312, 106, 1]];
  return `<svg class="hero-scene${day ? '' : ' is-night'}" viewBox="0 0 343 200" aria-hidden="true">
    ${day ? '' : `<g fill="var(--hero-ink)" opacity=".7">${stars.map(([a, b, s]) => `<circle cx="${a}" cy="${b}" r="${s}"/>`).join('')}</g>`}
    <g transform="translate(${x.toFixed(1)} ${y.toFixed(1)})"><circle r="26" class="scene-glow"/>${day ? '<circle r="11" fill="var(--peach)"/>' : '<path d="M3.5-10.5A11 11 0 1 0 10.5 3.5 8.7 8.7 0 0 1 3.5-10.5z" fill="var(--hero-ink)"/>'}</g>
    <path class="scene-far" d="M20 200C100 186 140 126 206 132s84 22 137-4v72z"/><path class="scene-near" d="M0 200c80-6 120-46 190-44s100 8 153-4v48z"/></svg>`;
}

export function render(root) {
  const ev = events(); const m = model(ev, state.version, state.baby); const now = new Date();
  const cur = current(m, ev, now); const nx = predictNext(m, cur, now);
  const tk = dayKey(now);
  // hero: a ring of how far through his usual stretch awake he is (full while he sleeps), like the card on Home
  const r = cur.running; const from = r ? r._s : cur.lastSleep?._e;
  const tired = nx && nx.windowH > 0 ? nx.awake / nx.windowH : 0;
  const late = nx && now > nx.at;
  const doing = r ? (r.subtype === 'night' ? 'Asleep' : 'Napping') : 'Awake';
  const hero = `<div class="hero${r ? ' asleep' : ''}">${heroScene(now)}
    <div class="state">${ring(r ? 1 : tired, 92, 7, `<span class="hero-ic">${r ? ICON.sleep : ICON.vitd}</span>`, late ? 'var(--peach)' : 'var(--hero-glow)')}
      <div><div class="big">${from ? dur(now - from) : '–'}</div>
        <div class="hero-sub">${doing}${from ? ` since ${hhmm(from)}` : ''}</div>
        ${!r && nx ? `<div class="hero-next">${nx.what} ${late ? 'was due' : 'around'} <b class="num">${hhmm(nx.at)}</b></div>` : ''}</div></div>
    ${r ? `<button class="btn big light" data-act="stop">Woke up</button>` : `<button class="btn big light" data-act="start">${ICON.sleep}Start sleep</button>`}</div>`;
  const lb = cur.lastBottle, ls = cur.lastSolid;
  const fact = (p, label, when, more) => `<div>${pic(p, 42)}<span><span class="l">${label}</span><span class="v">${when}</span><span class="x">${more}</span></span></div>`;
  const since = `<div class="since">
    ${fact('bottle', 'Last bottle', lb ? ago(lb._s) : 'None yet', lb ? `${hhmm(lb._s)}${lb.amount ? ` · ${Math.round(lb.amount)} ml` : ''}` : '')}
    ${fact(ls ? eventPics(ls)[0] : 'porridge', 'Last meal', ls ? ago(ls._s) : 'None yet', ls ? esc([hhmm(ls._s), ls.foods.slice(0, 2).join(', ')].filter(Boolean).join(' · ')) : '')}
  </div>`;
  const quick = `<div class="quick">${TILES.map(([k, l]) => `<button class="qbtn" data-log="${k}">${pic(k === 'sleep' ? 'moon' : kindPic(k), 46)}${l}</button>`).join('')}</div>`;
  // totals: last night (ending today) + today, each as a ring that is full at what is usual for the age
  const ln0 = m.nights.get(dayKey(addDays(now, -1))); const lastNight = ln0?.segs.length ? ln0 : null;
  const td = m.days.get(tk);
  const runNap = r && r.subtype !== 'night' ? (now - r._s) / 3600e3 : 0;
  const napH = (td?.napH || 0) + runNap, naps = (td?.naps.length || 0) + (runNap ? 1 : 0), meals = td?.solids.length || 0;
  const ageM = ageMonths(fromKey(state.baby.birth_date), now); const milk = milkBand(ageM);
  const many = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
  const total = (p, color, share, value, label, sub) => `<div>${ring(share, 62, 5, pic(p, 36), color)}<b class="num">${value}</b><span class="l">${label}</span><span class="x">${sub}</span></div>`;
  const totals = `<div class="totals">
    ${total('moon', 'var(--night)', (lastNight?.tot || 0) / 10, lastNight ? `${lastNight.tot.toFixed(1)} h` : '–', 'Last night', lastNight ? (lastNight.wakes ? `woke ${lastNight.wakes}×` : 'unbroken') : '')}
    ${total('nap', 'var(--nap)', napH / (ageM < 12 ? 2.5 : 2), napH ? `${napH.toFixed(1)} h` : '–', 'Naps', many(naps, 'nap'))}
    ${total('bottle', 'var(--bottle)', milk ? (td?.ml || 0) / milk[0] : 0, td?.ml ? `${Math.round(td.ml)} ml` : '–', 'Milk', many(td?.bottles || 0, 'bottle'))}
    ${total('porridge', 'var(--solid)', meals / (ageM >= 8.5 ? 3 : 2), String(meals), meals === 1 ? 'Meal' : 'Meals', '')}
  </div>`;
  // entries for today (incl. the night that ended today)
  const t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const list = ev.filter(e => e._s >= t0 || (e.kind === 'sleep' && (!e._e || e._e >= t0) && e._s >= addDays(t0, -1))).slice().reverse();
  root.innerHTML = `
    ${hero}
    <section style="margin-top:12px">${since}</section>
    <section style="margin-top:12px" aria-label="Log">${quick}</section>
    <section><div class="sec-head"><h2>Today so far</h2><p>${now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</p></div>
      <div class="panel">${totals}<p class="note">A full ring is what’s usual at this age.</p></div>
      <div class="panel">${rhythmStrip(rhythm(m, tk))}<div class="chart" id="t-acto"></div>
      <div class="legend"><span><i class="sw" style="background:var(--night)"></i>Night</span><span><i class="sw" style="background:var(--nap)"></i>Nap</span><span><i class="sw dot" style="background:var(--bottle)"></i>Bottle</span><span><i class="sw dia" style="background:var(--solid)"></i>Meal</span></div></div>
    </section>
    <section><div class="sec-head"><h2>Entries</h2></div>
      <div class="panel" style="padding:4px 12px">${list.length ? `<div class="entries">${list.map(entryRow).join('')}</div>` : `<p class="empty">Nothing logged yet today. Use the buttons above.</p>`}</div></section>`;
  root.querySelector('[data-act="start"]')?.addEventListener('click', startSleep);
  root.querySelector('[data-act="stop"]')?.addEventListener('click', () => stopSleep(cur.running));
  root.querySelectorAll('[data-log]').forEach(b => b.addEventListener('click', () => b.dataset.log === 'sleep' ? openSleepChoice(cur) : openFor(b.dataset.log)));
  root.querySelectorAll('.entry').forEach(b => b.addEventListener('click', () => editEvent(state.events.get(b.dataset.id))));
  actogram(root.querySelector('#t-acto'), dayRows(ev.filter(e => e.kind !== 'nappy'), [now, addDays(now, -1)], now), { nowH: hourOf(now), label: 'Today and yesterday' });
}

// The Sleep tile opens the manual form (or the running sleep); the hero button handles start/stop.
function openSleepChoice(cur) { if (cur.running) editEvent(cur.running); else sleepSheet(null); }

// Build actogram rows for given days (Date objects), with tooltips and edit on click.
export function dayRows(ev, days, now = new Date()) {
  return days.map(d => {
    const k = dayKey(d); const a = new Date(d.getFullYear(), d.getMonth(), d.getDate()); const b = addDays(a, 1);
    const sleep = [], dots = [];
    for (const e of ev) {
      if (e._s >= b) continue;
      if (e.kind === 'sleep') {
        const end = e._e || (dayKey(now) === k || e._s < now ? now : null); if (!end || end <= a) continue;
        const s = Math.max(0, (e._s - a) / 3600e3), en = Math.min(24, (end - a) / 3600e3);
        sleep.push({ s, e: en, k: e.subtype === 'night' ? 'n' : 'd', running: !e._e, tip: `<b>${e.subtype === 'night' ? 'Night sleep' : 'Nap'}</b> ${hhmm(e._s)}–${e._e ? hhmm(e._e) : 'now'}<div class="t-sub">${dur(end - e._s)}</div>`, onClick: () => editEvent(e) });
      } else if (e._s >= a) {
        const t = (e._s - a) / 3600e3;
        if (e.kind === 'bottle') dots.push({ t, r: e.amount ? Math.max(2.8, Math.min(6.5, Math.sqrt(e.amount) / 2.1)) : 3.5, cls: 'm-bottle', tip: `<b>Bottle</b> ${hhmm(e._s)}<div class="t-sub">${e.amount ? Math.round(e.amount) + ' ml' : ''}</div>`, onClick: () => editEvent(e) });
        else if (e.kind === 'nursing') dots.push({ t, r: 3.5, cls: 'm-nurse', tip: `<b>Nursing</b> ${hhmm(e._s)}`, onClick: () => editEvent(e) });
        else if (e.kind === 'solids') dots.push({ t, shape: 'dia', cls: 'm-solid', tip: `<b>Meal</b> ${hhmm(e._s)}<div class="t-sub">${esc(e.foods.join(', '))}</div>`, onClick: () => editEvent(e) });
        else if (e.kind === 'nappy') dots.push({ t, r: 2.6, cls: 'm-nappy', tip: `<b>Nappy</b> ${hhmm(e._s)}<div class="t-sub">${esc(e.subtype || '')}</div>`, onClick: () => editEvent(e) });
      }
    }
    const today = dayKey(now) === k, yest = dayKey(addDays(now, -1)) === k;
    return { label: today ? 'Today' : yest ? 'Yesterday' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }), bold: today, sleep, dots };
  });
}
