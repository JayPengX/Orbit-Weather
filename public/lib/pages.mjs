// Weather's two tabs, built from the family's pieces (Jay 2026-12-31: Weather
// "doesn't even align with the regular orbit apps"): one hero in the sky's
// colour, then plain cards; colour only on an icon's tile, a level's dot and a
// day's range.
//
// 天氣: the sky's card (the place, which opens 地點; now; the day's four
// facts; 我的行程's stops), the hours, then the owner's cards (版面) in their
// order: the ten days as rows, the advice as rows, the readings two to a line
// on one card. A swipe goes to the place beside.
// 地點: the place in view as the same sky card, the others one list.

import { W, en } from '#kit/lang.mjs';
import { escHtml as e } from '#kit/ui.mjs';
import * as kitUI from '#kit/ui.mjs';
import { clock, hourOf, dateOf, dayLabel, shortDate, weekday, deg, uvLevel, uvColor, aqiColor, aqiLevel, windDir, beaufort, conditionText, staleText, RAIN_MAYBE } from './format.mjs';
import { conditionArt, glyph, placeGlyph, sunArt, ADVICE_GLYPH } from './icons.mjs';
import { placeName, skyOf, skyColor, skyStyle, fxHtml, soonLine, radarSay, dayOffSec, hoursFrom, dayPop, rainSummary, uvDays, adviceList, adviceRows, todayOf } from './cards.mjs';
import { tempColor, smooth } from './graph.mjs';
import { rainSoon, radarHours, rainWord, rainTurns } from './soon.mjs';
import { OLD_MS } from './api.mjs';
import { DEFAULT_LAYOUT } from './pins.mjs';

const HOUR = 3_600_000;
const hh = n => W(`${n}時`, `${n}:00`);
const r1 = n => Math.round(n * 10) / 10;
// A part of 天氣: its name in the kit's section head, its card under it; `end`
// sits at the head's right (全部), `foot` under the card (再看 5 天).
const part = (cls, title, card, { end = '', foot = '' } = {}) => `<section class="ot-part ${cls}"><div class="q-section-head q-shd ot-head"><h2>${title}</h2>${end}</div>${card}${foot}</section>`;

// The sky's classes for a forecast (a cloudy day while there's none yet).
export const skyClass = f => (f?.now ? skyOf(f.now) : 'sky-cloud sky-day');

// ---- 我的行程's stops --------------------------------------------------------------------------

// Where you'll be in the next day, three at most: now, then each new place
// ({ t, label, v (its first hour's temperature), name, wet (its stay's rain
// chance worth saying), sky }); a day in two places leaves room for rain
// starting or stopping. A place on its own has none: the hours under the card
// say its day.
function stopsOf(f, now) {
  const tz = f.tz;
  const list = hoursFrom(f, now).slice(0, 25);
  if (!list.length) return [];
  const n = f.now || {};
  const sameDay = t => dateOf(t, tz) === dateOf(now, tz);
  // (English says another day by its weekday: 「Tomorrow 07:30」 was cut to 「Tomorrow…」, 11-12.)
  const when = t => (sameDay(t) ? clock(t, tz) : `${en ? weekday(dateOf(t, tz)) : dayLabel(dateOf(t, tz), now, tz)} ${clock(t, tz)}`);
  const out = [{ t: now, now: true, label: W('現在', 'Now'), v: deg(n.temp ?? list[0].temp), name: list[0].place || '' }];
  let cur = list[0].place;
  for (let i = 1; i < list.length && out.length < 3; i++) {
    if (!list[i].place || list[i].place === cur) continue;
    cur = list[i].place;
    const stay = [];
    for (let j = i; j < list.length && list[j].place === cur; j++) stay.push(list[j]);
    const wet = Math.max(...stay.map(x => x.pop ?? 0));
    out.push({ t: list[i].t, label: when(list[i].placeFrom ?? list[i].t), v: deg(list[i].temp), name: cur, wet: wet >= RAIN_MAYBE ? wet : null, sky: list[i] });
  }
  if (out.length < 2) return [];
  // (The radar's shower by its word, not an hour's chance: soon.mjs rainTurns.)
  for (const c of rainTurns(f, now).turns) {
    if (out.length >= 3) break;
    if (c.t <= out[out.length - 1].t) continue;
    out.push(c.kind === 'stop' ? { t: c.t, label: when(c.t), v: W('雨停', 'Dry'), name: '', icon: 'umbrella' } : { t: c.t, label: when(c.t), v: deg(c.h?.temp), name: c.word ? W(c.word.zh, c.word.en) : W('下雨', 'Rain'), wet: c.word ? null : c.h?.pop, sky: c.h });
  }
  return out;
}

function dayTrack(f, page, now) {
  const stops = page.plan ? stopsOf(f, now) : [];
  if (!stops.length) return '';
  const say = stops.map(s => [s.label, s.name, s.v, s.wet ? W(`雨 ${s.wet}%`, `rain ${s.wet}%`) : ''].filter(Boolean).join(' ')).join(W('，', ', '));
  return `<ol class="ot-day" style="--n:${stops.length}" aria-label="${e(say)}">${stops
    .map(
      s => `<li class="ot-stop${s.now ? ' is-now' : ''}"><small>${e(s.label)}</small><b>${s.sky ? conditionArt(s.sky.condition?.code, s.sky.condition?.text, s.sky.day ?? true, { size: 22 }) : s.icon ? glyph(s.icon, { size: 17 }) : ''}${e(s.v)}</b><span>${e(s.name)}</span>${s.wet ? `<span class="ot-wet">${glyph('umbrella', { size: 13 })}${e(`${s.wet}%`)}</span>` : ''}</li>`
    )
    .join('')}</ol>`;
}

// ---- The sky's card: 天氣's, and 地點's for the place in view ------------------------------------

// Now and the day's facts, on the kit's hero in the sky's colour: `head` the
// card's first line (the place), `rest` what stands under the facts, `at` the
// card's own attributes (what a tap opens).
function skyCard(f, page, now, { head, rest = '', at = '', cls = '', live = '' }) {
  const n = f.now || {};
  const d = todayOf(f, now);
  const sky = skyOf(n);
  const pop = dayPop(f, d, now);
  const facts = [`${W('最高', 'H')} ${deg(d?.hi)}`, `${W('最低', 'L')} ${deg(d?.lo)}`, n.feels == null ? '' : `${W('體感', 'Feels')} ${deg(n.feels)}`, pop == null ? '' : `${W('降雨', 'Rain')} ${Math.round(pop)}%`].filter(Boolean);
  return `<section class="ot-hero q-hero-card ${sky}${cls}"${at} style="${skyStyle(skyColor(n))}">
    ${fxHtml(sky)}
    ${head}
    <div class="ot-now">
      <div class="ot-temp"${live}>${n.temp == null ? '–' : Math.round(n.temp)}<i>°</i></div>
      <div class="ot-sky">${conditionArt(n.condition?.code, n.condition?.text, n.day ?? true, { size: 52 })}<p class="ot-cond">${e(conditionText(n.condition?.code, n.condition?.text))}</p></div>
    </div>
    <p class="ot-facts">${facts.map(x => `<span>${e(x)}</span>`).join('')}</p>
    ${rest}
  </section>`;
}

// The card's first line: the place's name (`open`: a button to 地點), its
// township and county or 目前位置 after it.
function placeLine(page, { open = false, bare = false, locate = '' } = {}) {
  const { title, sub } = placeName(page);
  const name = `${placeGlyph(page, { size: 18 })}<span>${e(title)}</span>`;
  // (A place looked up: its name is its sheet's title.)
  const lead = bare ? '' : open ? `<h1><button class="wx-title" type="button" data-act="places" aria-label="${e(title)} · ${W('換地點', 'Change place')}">${name}${glyph('chevD', { size: 18 })}</button></h1>` : `<h2 class="wx-title">${name}</h2>`;
  return `<div class="ot-eyebrow">${lead}${sub ? `<span class="ot-sub">${bare ? placeGlyph(page, { size: 15 }) : ''}${e(sub)}</span>` : ''}${locate}</div>`;
}

function hero(f, page, { now, visit = 0, bare = false }) {
  const locate = page.askable && !page.pin && !page.plan ? `<button class="wx-relocate" type="button" data-locate>${glyph('locate', { size: 14 })}${W('定位', 'Locate')}</button>` : '';
  const head = placeLine(page, { open: true, bare, locate });
  // Before the forecast: the card in the page's own graphite (no sky yet, so none guessed), its shapes shimmering.
  if (!f) return `<section class="ot-hero is-wait">${head}${page.error ? '' : '<div class="ot-now" aria-hidden="true"><i class="q-skel ot-sk-temp"></i></div><i class="q-skel ot-sk-facts" aria-hidden="true"></i>'}</section>`;
  // An old copy (OLD_MS) says so at the card's foot and fades its "now" until
  // the new one is in: 更新中 while asked, 無法更新 when the read failed, a tap tries again.
  const old = f.at && now - f.at > OLD_MS;
  const stale = old
    ? `<div class="ot-foot"><button class="wx-stale${page.error ? ' failed' : ''}" type="button" data-act="retry" data-page="${e(page.key)}"><i class="wx-spin" aria-hidden="true"></i><b class="wx-stale-busy">${W('更新中', 'Updating')}</b><b class="wx-stale-failed">${page.error ? W('無法更新', "Couldn't update") : W('等待更新', 'Not updated')}</b><span class="wx-stale-age" data-at="${Number(f.at)}">${e(staleText(f.at, now))}</span></button></div>`
    : '';
  // (The card opens the day as a whole: pinned at the hour rain was due, the
  // graph stood fixed on an hour nobody chose, Jay 12-19 "why I am stuck".)
  const date = todayOf(f, now)?.date || dateOf(now, f.tz);
  return skyCard(f, page, now, {
    head,
    cls: old ? ' wx-old' : '',
    at: ` role="button" tabindex="0" data-day="${e(date)}" data-page="${e(page.key)}" aria-label="${W('今天的詳細預報', "Today's full forecast")}"`,
    live: ` data-q-live="wx:temp:${e(page.key)}:${visit}"`,
    rest: old ? stale : `${soonLine(f, now, f.tz)}${dayTrack(f, page, now)}`
  });
}

// ---- The hours, a column each ------------------------------------------------------------------

// Sunrise and sunset in the hours shown: a narrow column of their own, after their hour.
function sunEvents(f, from, to) {
  const out = [];
  for (const d of f.days || []) for (const [kind, t] of [['sunrise', d.sunrise], ['sunset', d.sunset]]) if (t && t > from && t < to) out.push({ kind, t });
  return out.sort((a, b) => a.t - b.t);
}
const COL = 54;
const SUN_COL = 54;
// The temperature's line under the hours, high to low in LINE_H, in the ten
// days' own colours; now a dot on it (Jay 12-31, of now on a solid block: "This
// part is ugly").
const LINE_H = 34;
function tempLine(cols, width) {
  const pts = cols.filter(c => c.h?.temp != null).map(c => ({ x: c.x + COL / 2, t: c.h.temp }));
  if (pts.length < 2) return '';
  const lo = Math.min(...pts.map(p => p.t));
  const hi = Math.max(...pts.map(p => p.t));
  // (A flat day keeps a nearly flat line: never less than six degrees to the height.)
  const span = Math.max(6, hi - lo);
  const mid = (hi + lo) / 2;
  const y = t => r1(LINE_H / 2 - ((t - mid) / span) * (LINE_H - 12));
  const [a, z] = [pts[0], pts[pts.length - 1]];
  const stops = pts.map(p => `<stop offset="${r1(((p.x - a.x) / (z.x - a.x)) * 100)}%" stop-color="${tempColor(p.t)}"/>`).join('');
  return `<svg class="ot-line" width="${width}" height="${LINE_H}" viewBox="0 0 ${width} ${LINE_H}" aria-hidden="true"><defs><linearGradient id="ot-tl" gradientUnits="userSpaceOnUse" x1="${a.x}" x2="${z.x}" y1="0" y2="0">${stops}</linearGradient></defs><path d="${smooth(pts.map(p => [p.x, y(p.t)]), 4, LINE_H - 4)}" stroke="url(#ot-tl)"/><circle cx="${a.x}" cy="${y(a.t)}" r="5" style="--c:${tempColor(a.t)}"/></svg>`;
}
function hourTrack(f, { now, key, page }) {
  const list = hoursFrom(f, now).slice(0, 25);
  if (list.length < 6) return '';
  const hs = list.map((h, i) => (i === 0 && f.now?.temp != null ? { ...h, temp: f.now.temp, condition: f.now.condition ?? h.condition, day: f.now.day ?? h.day } : h));
  // (From now: a sunset ten minutes gone was drawn after 現在 as still to come.)
  const sun = sunEvents(f, Math.max(hs[0].t, now), hs[hs.length - 1].t + HOUR);
  // (The hours the radar sees a shower in say it: its picture and its word, Jay 2026-11-10.)
  const radar = radarHours(f, now);
  const cols = [];
  let x = 0;
  hs.forEach((h, i) => {
    cols.push({ h, i, x });
    x += COL;
    for (const s of sun.filter(s => s.t >= h.t && s.t < h.t + HOUR)) {
      cols.push({ s, x });
      x += SUN_COL;
    }
  });
  const width = x;
  const plan = page.plan && hs.some(h => h.place);
  // (A dry stretch keeps no empty line for its rain.)
  let wet = false;
  const cells = cols
    .map(c => {
      if (c.s)
        return `<span class="ot-hr is-sun" style="width:${SUN_COL}px"><span class="ot-ht">${clock(c.s.t, f.tz)}</span><span class="ot-hi">${sunArt(c.s.kind, { size: 28 })}</span><span class="ot-hv">${c.s.kind === 'sunrise' ? W('日出', 'Rise') : W('日落', 'Set')}</span></span>`;
      const { h, i } = c;
      const date = dateOf(h.t, f.tz);
      const hr = hourOf(h.t, f.tz);
      const label = i === 0 ? W('現在', 'Now') : hr === 0 ? (en ? weekday(date) : dayLabel(date, now, f.tz)) : hh(hr);
      const rr = radar.get(h.t);
      const word = rr == null ? null : rainWord(rr);
      const pop = word ? W(word.zh, word.short || word.en) : h.pop >= 20 ? `${h.pop}%` : '';
      if (pop) wet = true;
      const art = word ? conditionArt(word.level >= 2 ? 'SHOWERS' : 'DRIZZLE', '', h.day ?? true, { size: 28 }) : conditionArt(h.condition?.code, h.condition?.text, h.day ?? true, { size: 28 });
      return `<button class="ot-hr q-press${i === 0 ? ' is-now' : ''}${word ? ' is-radar' : ''}" type="button" style="width:${COL}px" data-hour="${h.t}" data-day="${e(date)}" data-page="${e(key)}" aria-label="${e(`${dayLabel(date, now, f.tz)} ${hh(hr)} ${deg(h.temp)}${pop ? ` ${W('降雨', 'rain')} ${pop}` : ''}`)}">
        <span class="ot-ht">${e(label)}</span>
        <span class="ot-hi">${art}</span>
        <b class="ot-hv">${deg(h.temp)}</b>
        <span class="ot-hp">${e(pop)}</span>
      </button>`;
    })
    .join('');
  // 我的行程: under the hours, one rail of where you'll be. A stretch a place,
  // end to end with no gap (a sunrise or sunset column belongs to the hour it
  // falls in); each name stays at the left edge while its stretch is in view,
  // so the place you scrolled into is always named.
  let band = '';
  if (plan) {
    const segs = [];
    for (const c of cols) {
      const last = segs[segs.length - 1];
      const w = c.h ? COL : SUN_COL;
      if (!c.h || (last && last.place === c.h.place)) {
        if (last) last.to = c.x + w;
        continue;
      }
      segs.push({ place: c.h.place || '', from: c.x, to: c.x + w });
    }
    band = segs
      .map((s, i) => `<span class="ot-where${i % 2 ? ' is-alt' : ''}" style="left:${s.from}px;width:${s.to - s.from}px"><i></i><small>${e(s.place)}</small></span>`)
      .join('');
  }
  return part(
    `ot-hours${wet ? '' : ' is-dry'}`,
    W('每小時', 'Hourly'),
    `<div class="q-rowcard ot-card ot-hrs"><div class="ot-hrs-in" style="width:${width}px"><div class="ot-hrs-row">${cells}${tempLine(cols, width)}</div>${band ? `<div class="ot-rail">${band}</div>` : ''}</div></div>`
  );
}

// ---- The ten days: a row each, low to high on one scale -----------------------------------------

// The day, its sky, its rain, then its low to its high on the ten days' one
// scale, the bar in the temperatures' own colours (as the day's graph draws
// them). A phone shows five, the rest behind 再看 5 天; a wide screen's column
// all of them. 我的行程 says every place you'll be that day, in the day's
// order: its numbers are all of theirs, so a school day is 學校·家, never 學校
// alone (Jay 12-17); the phone's own place, 這裡.
const DAYS_SHOWN = 5;
export const daysMore = (n, open) => kitUI.moreHtml({ more: W(`再看 ${n - DAYS_SHOWN} 天`, `${n - DAYS_SHOWN} more days`), less: W('收起', 'Show less'), open, attr: `data-act="more-days" data-n="${n}"`, cls: 'ot-days-more' });
function skyline(f, { now, key, page, daysOpen = false }) {
  const list = (f.days || []).filter(d => d.date >= dateOf(now, f.tz)).slice(0, 10);
  if (!list.length) return '';
  const lo = Math.min(...list.map(d => d.lo ?? Infinity));
  const hi = Math.max(...list.map(d => d.hi ?? -Infinity));
  const at = t => r1(((t - lo) / Math.max(1, hi - lo)) * 100);
  const today = dateOf(now, f.tz);
  const here = W('目前位置', 'Current location');
  const rows = list
    .map((d, i) => {
      const c = d.day?.condition || {};
      const pop = dayPop(f, d, now);
      const isToday = d.date === today;
      const name = isToday ? W('今天', 'Today') : en ? weekday(d.date) : dayLabel(d.date, now, f.tz);
      const named = (d.places || []).filter(p => p !== here);
      const where = page.plan ? (named.length ? named.join('·') : d.places?.length ? W('這裡', 'Here') : '') : '';
      return `<button class="ot-dr q-press${isToday ? ' is-today' : ''}${i >= DAYS_SHOWN ? ' is-more' : ''}" type="button" data-day="${e(d.date)}" data-page="${e(key)}" aria-label="${e(`${name} ${shortDate(d.date)} ${deg(d.lo)}–${deg(d.hi)}${pop >= 20 ? ` ${W('降雨', 'rain')} ${pop}%` : ''}${where ? ` · ${where}` : ''}`)}">
        <span class="ot-dr-d"><b>${e(name)}</b><small>${e(where || shortDate(d.date))}</small></span>
        <span class="ot-dr-i">${conditionArt(c.code, c.text, true, { size: 28 })}</span>
        <span class="ot-dr-p">${pop >= 20 ? `${pop}%` : ''}</span>
        <span class="ot-dr-lo">${deg(d.lo)}</span>
        <span class="ot-dr-t" aria-hidden="true">${d.lo == null || d.hi == null ? '' : `<i style="left:${at(d.lo)}%;right:${r1(100 - at(d.hi))}%;--a:${tempColor(d.lo)};--b:${tempColor(d.hi)}"></i>`}</span>
        <b class="ot-dr-hi">${deg(d.hi)}</b>
      </button>`;
    })
    .join('');
  return part(`ot-days${page.plan ? ' is-plan' : ''}${en ? ' is-en' : ''}${daysOpen ? ' is-open' : ''}`, W(`${list.length} 天`, `${list.length} days`), `<div class="q-rowcard ot-card ot-drs">${rows}</div>`, { foot: list.length > DAYS_SHOWN ? daysMore(list.length, daysOpen) : '' });
}

// ---- The readings: one card, two to a line -----------------------------------------------------

// A reading: its tile in its kind's colour, its name, its number, one line
// under them; a level (UV, air) a dot in its colour before its word.
const TILE = { rain: 'blue', uv: 'orange', air: 'green', humidity: 'cyan', wind: 'teal', sun: 'pink', night: 'indigo', feels: 'red', vis: 'gray' };
const gauge = ({ kind, words = false, metric = '', key = '', icon, name, sub = '', v, unit = '', level = '' }) => {
  const tag = metric ? 'button' : 'div';
  const open = metric ? ` type="button" data-metric="${metric}" data-page="${e(key)}"` : '';
  return `<${tag} class="ot-g k-${kind}${words ? ' is-words' : ''}${metric ? ' q-press' : ''}"${open}>
    ${kitUI.tileHtml(glyph(icon, { size: 18 }), `var(--q-${TILE[kind]})`, 'sm')}
    <span class="ot-g-name">${name}</span>
    <b class="ot-g-v">${e(v)}${unit ? `<small>${e(unit)}</small>` : ''}</b>
    ${sub || level ? `<small class="ot-g-sub">${level ? `<i class="ot-lv" style="--c:${level}"></i>` : ''}${sub}</small>` : ''}
  </${tag}>`;
};
// A dry day's rain row: when rain comes next, from the second day's hours,
// then the day after; else that it stays dry that long. Never further: past
// three days a forecast's rain is a guess (Jay 2026-11-03), and the ten days
// below still show each day's chance.
const RAIN_DAYS = 3;
function nextRain(f, list, now) {
  const tz = f.tz;
  const h = list.slice(24, 48).find(x => (x.pop ?? 0) >= RAIN_MAYBE);
  if (h) return { v: W(`${dayLabel(dateOf(h.t, tz), now, tz)} ${hourOf(h.t, tz)}時起`, `${dayLabel(dateOf(h.t, tz), now, tz)} from ${hourOf(h.t, tz)}:00`), unit: `${h.pop}%` };
  const after = dateOf(list[Math.min(list.length, 48) - 1].t, tz);
  const days = (f.days || []).filter(d => d.date >= dateOf(now, tz)).slice(0, RAIN_DAYS);
  // (The hours' last day counts too: they end in its early morning, and its
  // afternoon's rain is still to come. Checklist 2026-11-12: a full forecast
  // said 三天內不太會下雨 over the day after tomorrow's 60%.)
  const wet = days.find(d => d.date >= after && (d.pop ?? 0) >= RAIN_MAYBE);
  if (wet) return { v: W(`${dayLabel(wet.date, now, tz)}可能下雨`, `Rain likely ${dayLabel(wet.date, now, tz)}`), unit: `${wet.pop}%` };
  return { v: days.length >= RAIN_DAYS ? W('三天內不太會下雨', 'Dry for 3 days') : W('兩天內不太會下雨', 'Dry for 2 days') };
}

// A tile's line of parts breaks only between them, each part whole (with keep-all on its tile):
// 「東風 10 km/h · 陣 / 風 21」 at 320, 12-23.
const parts = (...xs) => xs.filter(Boolean).map(x => String(x).replace(/ /g, '\u00a0')).join(' · ');
function readings(f, { now, key }) {
  const n = f.now || {};
  const list = hoursFrom(f, now);
  const out = [];
  // The radar's shower coming or here: the reading says it as the sky card does (cards.mjs radarSay).
  // (A reading in words, 06:50 起小雨 or 三天內不太會下雨, is one phrase at one size, Jay 12-14, 12-17: is-words.)
  const soon = rainSoon(f, now);
  if (list.length && soon?.radar && soon.kind !== 'stop') {
    const s = radarSay(soon, now, f.tz);
    out.push(gauge({ kind: 'rain', words: true, metric: 'rain', key, icon: 'umbrella', name: W('降雨', 'Rain'), sub: e(`${W('雷達', 'Radar')} · ${s.lasts}`), v: soon.kind === 'now' ? W(`正在下${s.word.zh}`, 'Now') : W(`${clock(soon.at, f.tz)} 起${s.word.zh}`, clock(soon.at, f.tz)), unit: W('', ` ${s.word.en.toLowerCase()}`) }));
  } else if (list.length) {
    // Rain in the next day: its chance now, and when it comes. A dry day (most
    // days) is one line saying when rain comes next (Jay 2026-11-03).
    if (list.slice(0, 24).some(h => (h.pop ?? 0) >= RAIN_MAYBE)) out.push(gauge({ kind: 'rain', metric: 'rain', key, icon: 'umbrella', name: W('降雨', 'Rain'), sub: e(rainSummary(list, f.tz, now, { short: true })), v: `${list[0].pop ?? '–'}`, unit: '%' }));
    else out.push(gauge({ kind: 'rain', words: true, metric: 'rain', key, icon: 'umbrella', name: W('降雨', 'Rain'), ...nextRain(f, list, now) }));
  }
  // UV: the strongest sun still to come today, after dark tomorrow's (never a 0 on an empty track).
  const uvDay = uvDays(f, now)
    .map(d => ({ date: d.date, peak: d.hours.filter(h => h.uv != null).reduce((a, h) => (h.uv > (a?.uv ?? -1) ? h : a), null) }))
    .find(d => d.peak?.uv >= 1);
  if (uvDay) {
    const { peak } = uvDay;
    const day = uvDay.date === dateOf(now, f.tz) ? '' : dayLabel(uvDay.date, now, f.tz);
    out.push(gauge({ kind: 'uv', metric: 'uv', key, icon: 'sun', name: W('紫外線', 'UV'), sub: e(parts(uvLevel(peak.uv), W(`${day ? `${day} ` : ''}${hourOf(peak.t, f.tz)}時最高`, `${day ? `${day}, ` : ''}peak ${hourOf(peak.t, f.tz)}:00`))), v: `${peak.uv}`, level: uvColor(peak.uv) }));
  }
  // (A long level, 對敏感族群不健康, is the line on its own.)
  if (f.air) out.push(gauge({ kind: 'air', metric: 'air', key, icon: 'air', name: W('空氣', 'Air'), sub: e(parts(aqiLevel(f.air.level), String(f.air.level || '').length > 4 ? '' : `PM2.5 ${f.air.pm25 ?? '–'}`)), v: `${f.air.aqi ?? '–'}`, level: aqiColor(f.air.aqi) }));
  const hum = n.humidity ?? list[0]?.humidity;
  if (hum != null) {
    const dew = n.dew ?? list[0]?.dew;
    out.push(gauge({ kind: 'humidity', icon: 'drop', name: W('濕度', 'Humidity'), sub: dew != null ? e(`${W('露點', 'Dew point')} ${deg(dew)}`) : '', v: `${Math.round(hum)}`, unit: '%' }));
  }
  const w = n.wind || {};
  if (w.speed != null) {
    const bf = beaufort(w.speed);
    out.push(gauge({ kind: 'wind', icon: 'wind', name: W('風', 'Wind'), sub: `${e(parts(`${windDir(w.dir)} ${Math.round(w.speed)} km/h`))}${w.gust ? `<span class="ot-g-x"> · ${e(parts(W(`陣風 ${Math.round(w.gust)}`, `gusts ${Math.round(w.gust)}`)))}</span>` : ''}`, v: `${bf}`, unit: W('級', 'Bft') }));
  }
  // The sun: whichever comes next, the other under it.
  const d = todayOf(f, now);
  if (d?.sunrise && d?.sunset) {
    const before = now < d.sunrise;
    const up = !before && now < d.sunset;
    const tomorrow = (f.days || []).find(x => x.date > d.date);
    const next = before ? ['sunrise', d.sunrise] : up ? ['sunset', d.sunset] : ['sunrise', tomorrow?.sunrise];
    const other = up ? `${W('日出', 'Sunrise')} ${clock(d.sunrise, f.tz)}` : `${W('日落', 'Sunset')} ${clock(d.sunset, f.tz)}`;
    if (next[1]) out.push(gauge({ kind: up ? 'sun' : 'night', icon: next[0], name: next[0] === 'sunrise' ? W('日出', 'Sunrise') : W('日落', 'Sunset'), sub: e(other), v: clock(next[1], f.tz) }));
  }
  if (n.vis != null) out.push(gauge({ kind: 'vis', icon: 'eye', name: W('能見度', 'Visibility'), sub: n.cloud != null ? e(`${W('雲量', 'Cloud')} ${Math.round(n.cloud)}%`) : '', v: `${n.vis}`, unit: 'km' }));
  // (Two to a line under the rain: 體感, already on the sky's card, only fills a line's empty half.)
  if (out.filter(x => !x.includes('k-rain')).length % 2 && n.feels != null) out.push(gauge({ kind: 'feels', icon: 'thermo', name: W('體感', 'Feels like'), sub: n.temp != null ? e(`${W('氣溫', 'Actual')} ${deg(n.temp)}`) : '', v: deg(n.feels) }));
  return out.length ? part(`ot-reads${en ? ' is-en' : ''}`, W('今日數據', "Today's readings"), `<div class="q-rowcard ot-card ot-figs">${out.join('')}</div>`) : '';
}

// ---- What to do -------------------------------------------------------------------------------

const SHOWN = 4;
function advice(f, { now, key }) {
  const { list, tomorrow } = adviceList(f, now);
  if (!list.length) return '';
  const rows = adviceRows(list, SHOWN);
  const more = list.length > SHOWN ? `<button class="ot-more" type="button" data-act="advice" data-page="${e(key)}">${W('全部', 'All')}${glyph('chevR', { size: 14 })}</button>` : '';
  // (Framed by the Orbit AI mark, as every smart thing is (Jay 11-11).)
  const title = tomorrow ? W('明天的建議', "Tomorrow's advice") : W('今天的建議', "Today's advice");
  return part('ot-advice', kitUI.aiMarkHtml ? `<span class="q-h-ai">${kitUI.aiMarkHtml()}<span>${title}</span></span>` : title, rows, { end: more });
}

// ---- 天氣: the whole page --------------------------------------------------------------------

// The owner's cards (版面) on 天氣, in their order: the readings, the advice,
// the ten days (更多資訊 is in today's sheet). 我的行程: what matters on the
// move, all shown.
// The cards to come, as graphite cards of their size: the hours' line, then the days' rows.
const WAIT_ROW = '<i class="q-skel ot-wait-row"></i>';
const WAIT_PART = body => `<div class="ot-part" aria-hidden="true"><i class="q-skel ot-wait-cap"></i><div class="q-rowcard ot-card ot-wait">${body}</div></div>`;
const WAIT_CARDS = WAIT_PART('<i class="q-skel ot-wait-line"></i>') + WAIT_PART(WAIT_ROW.repeat(5));
const CARD = { metrics: readings, advice, days: skyline };
const shownCards = (page, cards = DEFAULT_LAYOUT, hidden = []) => (page.plan ? ['days', 'advice', 'metrics'] : cards.filter(k => !hidden.includes(k)));
// (`bare`: a place looked up, whose name is its sheet's title; `daysOpen`: 再看 5 天 tapped.)
export function nowHtml(f, page, { now, cards, hidden, visit = 0, bare = false, daysOpen = false } = {}) {
  // Before the forecast: the cards' shapes, shimmering; a failure says so, with 再試一次.
  if (!f)
    return `<div class="ot">${hero(null, page, { now, bare })}${page.error ? kitUI.emptyHtml({ icon: 'cloud', title: page.error, action: { label: W('再試一次', 'Try again'), data: { act: 'retry', page: page.key } } }) : `<div class="ot-waiting" role="status" aria-label="${W('正在取得天氣', 'Getting the weather')}">${WAIT_CARDS}</div>`}</div>`;
  const opts = { now, key: page.key, page, visit, bare, daysOpen };
  const off = dayOffSec(f, now);
  // (A looked-up place is a sheet: its cards in the kit's flow. The page: nowBoard places them.)
  const parts = [hero(f, page, opts), off ? `<div class="ot-off">${off}</div>` : '', hourTrack(f, opts), ...shownCards(page, cards, hidden).filter(k => CARD[k]).map(k => CARD[k](f, opts))].filter(Boolean);
  return `<div class="ot"><div class="${bare || !kitUI.board ? 'q-flow ' : ''}ot-flow">${parts.join('')}</div></div>`;
}
// 天氣 on a wide screen: now and the ten days on the left, the hours across the
// rest over the other cards, in the owner's order; on two columns now and the
// hours run across, the ten days and the advice beside the readings; a phone on
// its side: now over the ten days, the hours over the readings.
export function nowBoard(box) {
  const flow = box?.querySelector('.ot-flow');
  if (!flow || flow.matches('.q-flow')) return kitUI.flowColumns(box);
  if (flow.__qSpec) return;
  const phone = [...flow.children];
  const its = sel => phone.filter(x => x.matches(sel));
  const now = its('.ot-hero, .ot-off');
  const hours = its('.ot-hours');
  const days = its('.ot-days');
  const cards = phone.filter(x => ![...now, ...hours, ...days].includes(x));
  // (版面 hid the ten days: the first card stands under now.)
  const left = days.length || !cards.length ? days : [cards[0]];
  const rest = cards.filter(x => !left.includes(x)).map(x => [x]);
  const reads = its('.ot-reads');
  const others = [...days, ...cards.filter(x => !reads.includes(x))];
  kitUI.board({ phone, cols3: [[...now, ...left], { span: 2, parts: hours, cols: rest }], cols2: [{ span: 2, parts: [...now, ...hours], cols: [others, reads] }], side: [[...now, ...others], [...hours, ...reads]] }, flow);
}

// ---- 地點: the place in view as the hero, the others one list ------------------------------------

const goAt = (r, label) => ` data-go-key="${e(r.key)}" aria-label="${e(label)}"`;
const saidOf = n => conditionText(n?.condition?.code, n?.condition?.text);

// The place on 天氣: the same sky card, a tap back to it.
function placeHero(r, now) {
  const page = r.page || { key: r.key };
  const line = `<div class="ot-eyebrow"><h2 class="wx-title">${r.glyph}<span>${e(r.title)}</span></h2>${r.sub ? `<span class="ot-sub">${e(r.sub)}</span>` : ''}</div>`;
  const at = ` role="button" tabindex="0"${goAt(r, r.f?.now ? `${r.title} ${deg(r.f.now.temp)} ${saidOf(r.f.now)}` : r.title)} aria-current="true"`;
  if (!r.f?.now) return `<div class="ot-hero is-wait wx-phero"${at}>${line}<div class="ot-now" aria-hidden="true"><i class="q-skel ot-sk-temp"></i></div></div>`;
  return skyCard(r.f, page, now, { head: line, at, cls: ' wx-phero' });
}

// Another place: a row (its tile in its own colour; the sky and when rain
// comes; 我的行程 where it has you now), now over the day's range at its end.
function placeRow(r, now) {
  const f = r.f;
  const n = f?.now;
  const tile = `<span class="q-tile" style="--t:var(--q-${r.color})">${r.glyph}</span>`;
  const text = sub => `<span class="q-ritem-text"><span class="q-ritem-title">${e(r.title)}</span>${sub ? `<small>${sub}</small>` : ''}</span>`;
  if (!n) return `<button class="q-ritem wx-prow" type="button"${goAt(r, r.title)}>${tile}${text(e(r.sub || ''))}<i class="q-skel wx-pr-sk" aria-hidden="true"></i></button>`;
  const d = todayOf(f, now);
  const list = hoursFrom(f, now);
  const wet = list.slice(0, 24).some(h => (h.pop ?? 0) >= RAIN_MAYBE) ? rainSummary(list, f.tz, now, { short: true }) : '';
  return `<button class="q-ritem q-press wx-prow" type="button"${goAt(r, `${r.title} ${deg(n.temp)} ${saidOf(n)}`)}>${tile}${text(r.page?.plan && r.sub ? e(r.sub) : `<span class="wx-pr-sky${wet ? ' has-rain' : ''}">${e(saidOf(n))}${wet ? ' · ' : ''}</span>${e(parts(wet))}`)}<span class="wx-pr-art">${conditionArt(n.condition?.code, n.condition?.text, n.day ?? true, { size: 30 })}</span><span class="wx-pr-now"><b>${deg(n.temp)}</b>${d?.hi != null ? `<small>${deg(d.lo)} / ${deg(d.hi)}</small>` : ''}</span></button>`;
}

// rows: placeRows' plus { page, f } (the place's page and forecast).
// side: a phone on its side, the search in the title's row.
export function placesHtml(rows, { brief, editing = false, now = Date.now(), side = false } = {}) {
  const pins = rows.some(r => r.pin);
  const places = rows.filter(r => !r.page?.plan);
  // The line of facts: how many places, how many may see rain today (the hours still to come, dayPop).
  const wet = places.filter(r => r.f && (dayPop(r.f, todayOf(r.f, now), now) ?? 0) >= RAIN_MAYBE).length;
  const line = W(`${places.length} 個地點${wet ? ` · 今天 ${wet} 個可能下雨` : ''}`, `${places.length} ${places.length === 1 ? 'place' : 'places'}${wet ? ` · rain likely in ${wet} today` : ''}`);
  const act = pins ? { label: editing ? W('完成', 'Done') : W('編輯', 'Edit'), icon: editing ? 'check' : 'pencil', data: { act: 'edit-places' } } : null;
  const head = `<header class="q-page-head wx-head q-slim">${kitUI.navTitleHtml(W('地點', 'Places'), { line, act })}</header>`;
  // 編輯: the places as rows, each pin opening its editor (the others can't be edited).
  if (editing) {
    const row = r => {
      const tile = `<span class="q-tile" style="--t:var(--q-${r.color})">${r.glyph}</span>`;
      const text = `<span class="q-ritem-text"><span class="q-ritem-title">${e(r.title)}</span>${r.sub ? `<small>${e(r.sub)}</small>` : ''}</span>`;
      return r.pin
        ? `<button class="q-ritem chevron wx-place-row" type="button" data-act="edit-pin" data-pin="${e(r.pin)}" aria-label="${W(`編輯「${e(r.title)}」`, `Edit “${e(r.title)}”`)}">${tile}${text}</button>`
        : `<div class="q-ritem wx-place-row is-still">${tile}${text}</div>`;
    };
    return `${head}<div class="q-rowcard wx-places">${rows.map(row).join('')}</div>`;
  }
  // A place looked up (Jay 2026-11-06: tomorrow somewhere, one look, nothing saved):
  // the search field opens 搜尋地點; a result shows its weather, 加入 keeps it.
  const find = `<button class="q-search wx-find" type="button" data-act="find"><span>${W('搜尋地點', 'Search a place')}</span></button>`;
  const on = rows.find(r => r.on);
  const others = rows.filter(r => r !== on);
  // 加入地點 the list's last row, never only the search field (Jay 2026-12-07: a new account
  // couldn't see how to add a place or 行程): with none yet, what one is for.
  const add = `<button class="q-ritem q-add wx-add" type="button" data-act="find"><span class="q-add-i">${glyph('plus', { size: 22 })}</span><span class="q-ritem-text"><span class="q-ritem-title">${W('加入地點', 'Add a place')}</span>${pins ? '' : `<small>${W('家、學校或公司', 'Home, school or work')}</small>`}</span></button>`;
  const cards = `<section class="q-section wx-b-cards">${others.length ? `<div class="q-section-head q-shd"><h2>${W('其他地點', 'Other places')}</h2></div>` : ''}<div class="q-rowcard wx-places">${others.map(r => placeRow(r, now)).join('')}${add}</div></section>`;
  const settings = `<section class="q-section wx-b-set"><div class="q-section-head q-shd"><h2>${W('設定', 'Settings')}</h2></div><div class="q-rowcard">
      <label class="q-ritem wx-brief"><span class="q-tile" style="--t:var(--q-orange)">${glyph('bell')}</span><span class="q-ritem-text"><span class="q-ritem-title">${W('早晨天氣', 'Morning weather')}</span></span><input id="brief-time" class="wx-time" type="time" value="${e(brief)}"></label>
      <button class="q-ritem chevron" type="button" data-act="layout"><span class="q-tile" style="--t:var(--q-indigo)">${glyph('layout')}</span><span class="q-ritem-text"><span class="q-ritem-title">${W('版面', 'Layout')}</span></span></button>
    </div></section>`;
  return `${head}${side ? `<div class="q-slim-rest">${find}</div>` : ''}<div class="wx-board">${side ? '' : `<div class="wx-b-find">${find}</div>`}${on ? `<div class="wx-b-hero">${placeHero(on, now)}</div>` : ''}${cards}${settings}</div>`;
}
