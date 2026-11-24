// 我的行程: a city page like any other, but each hour is the one of the
// city you're in then. The pins say where you are when (school on weekdays
// 07–17…), home (a pin marked so, else the device's place) the rest of the
// time; `routeForecast` stitches the places' forecasts into one, in the
// same shape, so the same cards draw it.

import { placeAt } from './pins.mjs';
import { clock, hourOf, dateOf, dayLabel, rainLevel, wearFor, outFeel } from './format.mjs';
import { W, en } from '#kit/lang.mjs';
import * as rainKit from '#kit/rain-now.mjs';

const HOUR = 3_600_000;
const TZ = 'Asia/Taipei';

const placeKey = pin => (pin ? pin.id : 'here');
// Orbit Class's periods on a date (the kit's family.mjs, set by the app once
// loaded): [{ n, name, from, to, out }], out an outdoor class (體育).
let classesFor = () => [];
export const useClasses = fn => (classesFor = typeof fn === 'function' ? fn : () => []);
// Where you are at `t`: the pins' plan, except while the device says you're
// somewhere else (`live.until`: the hours it's taken as true), then here.
// A plan says where you usually are; the phone says where you are.
const at = (pins, t, live) => (live?.until && t < live.until ? null : placeAt(pins, t));
export const placeName = pin => (pin ? pin.name : W('目前位置', 'Current location'));

// n hours from `from`: [{ t, key, pin, h }] (h: that place's forecast hour,
// null while it isn't loaded).
// (Each forecast's hours by time, made once.)
const byTime = new WeakMap();
const hourAt = (f, t) => {
  if (!f?.hours) return null;
  let m = byTime.get(f);
  if (!m) byTime.set(f, (m = new Map(f.hours.map(h => [h.t, h]))));
  return m.get(t) || null;
};
export function stitch(pins, forecastFor, from, n, live = null) {
  const start = Math.floor(from / HOUR) * HOUR;
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = start + i * HOUR;
    const pin = at(pins, t + 30 * 60_000, live);
    const key = placeKey(pin);
    const h = hourAt(forecastFor(key), t);
    out.push({ t, key, pin, h });
  }
  return out;
}

// The stitched hours as stays: [{ key, pin, from, to, hours }].
// The minute a stay really begins: an hour is placed by its half (07:00–08:00
// is 學校 when 學校 starts 07:30), so its start is the pin's own clock, not
// the hour's (「07:00 到學校」 for a 07:30 school, 11-12).
export function startOf(pins, seg, live = null) {
  for (let t = seg.from - 30 * 60_000; t <= seg.from + 30 * 60_000; t += 60_000) if (placeKey(at(pins, t, live)) === seg.key) return t;
  return seg.from;
}

export function segments(list) {
  const out = [];
  for (const x of list) {
    const last = out[out.length - 1];
    if (last && last.key === x.key && last.to === x.t) {
      last.to = x.t + HOUR;
      last.hours.push(x.h);
    } else out.push({ key: x.key, pin: x.pin, from: x.t, to: x.t + HOUR, hours: [x.h] });
  }
  return out;
}

const known = hs => hs.filter(Boolean);
const maxBy = (hs, k) => known(hs).reduce((a, h) => (h[k] != null && (a == null || h[k] > a[k]) ? h : a), null);
const minBy = (hs, k) => known(hs).reduce((a, h) => (h[k] != null && (a == null || h[k] < a[k]) ? h : a), null);
const feel = h => h?.feels ?? h?.temp ?? null;

// A stay in a line: its hours' temperatures, the wettest hour, the UV peak.
function stayFacts(seg) {
  const hs = known(seg.hours);
  return { hi: maxBy(hs, 'temp')?.temp ?? null, lo: minBy(hs, 'temp')?.temp ?? null, wet: maxBy(hs, 'pop'), uv: maxBy(hs, 'uv'), loaded: hs.length > 0 };
}

// The day the proxy's advice is for (Orbit-Core weather.js adviceWindow:
// today's school hours, tomorrow's once they end at 17:00).
const PROXY_DAY_ENDS = 17;
const proxyDay = now => (hourOf(now, TZ) >= PROXY_DAY_ENDS ? dateOf(now + 24 * HOUR, TZ) : dateOf(now, TZ));

// The day the advice is for: what's left of today (to 22時), or tomorrow
// 6–22時 once it's 21時.
export function adviceSpan(now) {
  const h = hourOf(now, TZ);
  const date = dateOf(now, TZ);
  if (h >= 21) {
    const d = dateOf(now + 12 * HOUR, TZ);
    return { from: Date.parse(`${d}T06:00:00+08:00`), to: Date.parse(`${d}T22:00:00+08:00`), word: W('明天', 'Tomorrow') };
  }
  return { from: Math.max(now, Date.parse(`${date}T06:00:00+08:00`)), to: Date.parse(`${date}T22:00:00+08:00`), word: W('今天', 'Today') };
}

// What to bring and wear for the whole route: [{ kind, icon, title, text, level }].
export function planTips(pins, forecastFor, now, live = null) {
  const span = adviceSpan(now);
  const list = stitch(pins, forecastFor, span.from, Math.max(1, Math.ceil((span.to - span.from) / HOUR)), live);
  const tips = [];
  const withH = list.filter(x => x.h);
  if (!withH.length) return { span, tips };
  // Rain anywhere you'll be.
  const wet = withH.reduce((a, x) => ((x.h.pop ?? -1) > (a.h.pop ?? -1) ? x : a), withH[0]);
  const umbrella = W('雨傘', 'Umbrella');
  const wetAt = `${W(`${hourOf(wet.t, TZ)}時`, `${hourOf(wet.t, TZ)}:00`)} ${wet.h.pop}%`;
  const rain = rainLevel(wet.h.pop);
  tips.push({ kind: 'umbrella', title: umbrella, text: rain === 'yes' ? `${W('要帶，', 'Bring one, ')}${wetAt}` : rain === 'maybe' ? `${W('摺疊傘，', 'Folding, ')}${wetAt}` : W('不用帶', 'Not needed'), level: rain });
  // 體育課 (Orbit Class, the family's notebook; Jay 11-10: Class and Weather
  // together): an outdoor class in the span, with rain or heat where you'll
  // be at its hour; nothing on a dry, mild one.
  const day = dateOf(span.from, TZ);
  for (const c of (classesFor(day) || []).filter(c => c?.out).slice(0, 2)) {
    const t0 = Date.parse(`${day}T${String(c.from).padStart(5, '0')}:00+08:00`);
    if (!Number.isFinite(t0) || t0 + HOUR / 2 < span.from || t0 > span.to) continue;
    const x = list.find(y => y.t <= t0 && t0 < y.t + HOUR);
    if (!x?.h) continue;
    const pop = x.h.pop ?? 0;
    const hot = feel(x.h);
    const lv = rainLevel(pop);
    const name = `${c.from} ${c.name}`;
    if (lv !== 'none') tips.push({ kind: 'pe', title: W('體育課', 'PE'), text: `${name}${W('，雨 ', ', rain ')}${pop}%${lv === 'yes' ? W('，可能改室內', ', may move indoors') : ''}`, level: lv });
    else if (hot != null && hot >= 33) tips.push({ kind: 'pe', title: W('體育課', 'PE'), text: `${name}${W('，體感 ', ', feels ')}${Math.round(hot)}°${W('，多喝水', ', drink water')}`, level: 'maybe' });
  }
  // Clothes for the coolest and warmest place-hours.
  const fs = withH.filter(x => feel(x.h) != null);
  if (fs.length) {
    const cold = fs.reduce((a, x) => (feel(x.h) < feel(a.h) ? x : a), fs[0]);
    const warm = fs.reduce((a, x) => (feel(x.h) > feel(a.h) ? x : a), fs[0]);
    const lo = feel(cold.h);
    const hi = feel(warm.h);
    const layers = hi - lo >= 7;
    tips.push({ kind: 'wear', title: W('穿著', 'Wear'), text: `${wearFor(outFeel(lo, hi)).text}${layers ? W('，帶件外套', ', bring a layer') : ` ${Math.round(lo) === Math.round(hi) ? '' : `${Math.round(lo)}–`}${Math.round(hi)}°`}`, level: layers ? 'yes' : 'none' });
  }
  // Sun where you'll be in the day.
  const sunny = withH.filter(x => x.h.uv >= 3);
  if (sunny.length) {
    const top = sunny.reduce((a, x) => (x.h.uv > a.h.uv ? x : a), sunny[0]);
    tips.push({ kind: 'sun', title: W('防曬', 'Sunscreen'), text: `${W(`${hourOf(top.t, TZ)}時`, `${hourOf(top.t, TZ)}:00`)} UV ${top.h.uv}`, level: top.h.uv >= 6 ? 'yes' : 'maybe' });
  }
  // The moves between places: rain at either end.
  const segs = segments(list);
  for (let i = 1; i < segs.length && i <= 3; i++) {
    const a = segs[i - 1];
    const b = segs[i];
    const ha = a.hours[a.hours.length - 1];
    const hb = b.hours[0];
    if (!ha && !hb) continue;
    const pa = ha?.pop ?? 0;
    const pb = hb?.pop ?? 0;
    const worst = Math.max(pa, pb);
    const level = rainLevel(worst);
    tips.push({ kind: 'move', title: W('移動', 'Move'), text: `${clock(startOf(pins, b, live), TZ)} ${W('到', 'to ')}${placeName(b.pin)}${W('，', ', ')}${level !== 'none' ? `${W('雨', 'rain')} ${worst}%` : W('乾爽', 'dry')}`, level });
  }
  // How different the places are at the same hour (the main stay away from home).
  const away = segs.filter(s => s.pin && !s.pin.home).sort((x, y) => y.to - y.from - (x.to - x.from))[0];
  const homeKey = placeKey(pins.find(p => p.home) || null);
  if (away && away.key !== homeKey) {
    const mid = away.from + Math.floor((away.to - away.from) / 2 / HOUR) * HOUR;
    const there = hourAt(forecastFor(away.key), mid);
    const home = hourAt(forecastFor(homeKey), mid);
    if (there?.temp != null && home?.temp != null && Math.abs(there.temp - home.temp) >= 2) {
      tips.push({ kind: 'diff', title: W('兩地溫差', 'Temp gap'), text: W(`${hourOf(mid, TZ)}時${away.pin.name}${there.temp > home.temp ? '熱' : '涼'} ${Math.round(Math.abs(there.temp - home.temp))}°`, `${away.pin.name} ${Math.round(Math.abs(there.temp - home.temp))}° ${there.temp > home.temp ? 'warmer' : 'cooler'} at ${hourOf(mid, TZ)}:00`), level: 'none' });
    }
  }
  return { span, tips };
}

// ---- One forecast for the route ---------------------------------------------------

const md = date => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;
const wd = date => (en ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] : [...'日一二三四五六'].map(c => '週' + c))[new Date(date + 'T12:00:00Z').getUTCDay()];

// The places' forecasts made one: { tz, now, hours (each with its place),
// days, air, alerts, advice, headline, at, partial, places } — or null until
// the place you're in now has loaded.
export function routeForecast(pins, forecastFor, now, live = null) {
  const cur = at(pins, now, live);
  const fNow = forecastFor(placeKey(cur));
  if (!fNow) return null;
  const tz = fNow.tz || TZ;
  // Every hour any place has, from this one on, each from where you'll be.
  const ends = [...new Set([...pins.map(p => p.id), 'here'])].map(k => forecastFor(k)?.hours?.at(-1)?.t || 0);
  const last = Math.max(...ends);
  const span = Math.max(1, Math.floor((last - Math.floor(now / HOUR) * HOUR) / HOUR) + 1);
  const list = stitch(pins, forecastFor, now, Math.min(span, 240), live);
  // (The first hour of each stay after the first: the minute it begins, `placeFrom`.)
  const starts = new Map(segments(list).slice(1).map(seg => [seg.from, startOf(pins, seg, live)]));
  // (Each hour's place is a label on the track, the hours' band and the graphs: English's short 「Here」,
  // 「Current location」 cut to 「Current loca」 in a quarter of the card, 11-12.)
  const hours = list.filter(x => x.h).map(x => ({ ...x.h, place: x.pin ? x.pin.name : W('目前位置', 'Here'), ...(starts.has(x.t) ? { placeFrom: starts.get(x.t) } : {}) }));
  // The days: the hours where you are make a day's high and low; its rain
  // chance is the highest of the places you're in 7–22時; its words and sun
  // the place you're in at noon.
  const dates = [...new Set((fNow.days || []).map(d => d.date))];
  const days = dates.map(date => {
    const noonT = Date.parse(`${date}T12:00:00+08:00`);
    const main = forecastFor(placeKey(at(pins, noonT, live)))?.days?.find(d => d.date === date) || fNow.days.find(d => d.date === date);
    const dayList = stitch(pins, forecastFor, Date.parse(`${date}T00:00:00+08:00`), 24, live);
    const hs = dayList.map(x => x.h).filter(Boolean);
    const awake = dayList.filter(x => hourOf(x.t, tz) >= 7 && hourOf(x.t, tz) < 22);
    const keys = [...new Set(awake.map(x => x.key))];
    const pops = keys.map(k => forecastFor(k)?.days?.find(d => d.date === date)?.pop).filter(v => v != null);
    const val = (k, fn) => (hs.some(h => h[k] != null) ? fn(...hs.map(h => h[k]).filter(v => v != null)) : null);
    const names = [...new Set(awake.map(x => placeName(x.pin)))];
    return {
      ...main,
      hi: hs.length >= 12 ? val('temp', Math.max) : main?.hi ?? null,
      lo: hs.length >= 12 ? val('temp', Math.min) : main?.lo ?? null,
      feelsHi: hs.length >= 12 ? val('feels', Math.max) : main?.feelsHi ?? null,
      feelsLo: hs.length >= 12 ? val('feels', Math.min) : main?.feelsLo ?? null,
      uvMax: hs.length >= 12 ? val('uv', Math.max) : main?.uvMax ?? null,
      pop: pops.length ? Math.max(...pops) : main?.pop ?? null,
      places: names
    };
  });
  // Advice: the route's own (rain, clothes, sun, the moves, the places'
  // difference), then the place's for the rest (outdoors, mask, heat where
  // you are by day; laundry, the window at night, sleep, the car at home).
  const { span: aSpan, tips } = planTips(pins, forecastFor, now, live);
  const dayKey = placeKey(at(pins, aSpan.from + Math.floor((aSpan.to - aSpan.from) / 2 / HOUR) * HOUR, live));
  // (The proxy's rows are for its own advice day, tomorrow's from 17:00, the
  // route's for today until 21:00: between the two, tomorrow's thunder and
  // heat sat under today's 雨傘 and 穿著, and a week table of tomorrow's
  // titled the card 明天的建議. Only rows of the route's day, one day's tables.)
  const spanDay = dateOf(aSpan.from, tz);
  const dayBound = proxyDay(now) === spanDay ? [] : ['thunder', 'heat'];
  const take = (k, kinds) =>
    (forecastFor(k)?.advice || [])
      .filter(a => kinds.includes(a.kind) && !dayBound.includes(a.kind))
      .map(a => (a.week?.days?.[0]?.date && a.week.days[0].date !== spanDay ? { ...a, week: null } : a));
  const advice = [
    // (In the reader's language already, `own`: not the proxy's Chinese to translate.)
    ...tips.map(t => ({ kind: t.kind, level: t.level, text: `${t.title}：${t.text}`, own: true })),
    // (On the move: what changes the day out there; home things stay on home's page.)
    ...take(dayKey, ['run', 'thunder', 'wind', 'fog', 'temp', 'mask', 'heat'])
  ];
  // The week's table, from the route's days.
  const week = days.filter(d => d.date >= dateOf(aSpan.from, tz)).slice(0, 7);
  const row = (kind, f) => {
    const a = advice.find(x => x.kind === kind);
    if (a && week.length) a.week = { text: '', days: week.map(d => ({ date: d.date, ...f(d) })) };
  };
  row('umbrella', d => ({ mark: d.pop == null || rainLevel(d.pop) === 'none' ? null : rainLevel(d.pop), v: d.pop != null ? `${d.pop}%` : '' }));
  row('sun', d => ({ mark: d.uvMax >= 8 ? 'bad' : d.uvMax >= 6 ? 'yes' : d.uvMax >= 3 ? 'maybe' : null, v: d.uvMax != null ? String(d.uvMax) : '' }));
  row('wear', d => {
    const lo = d.feelsLo ?? d.lo;
    const hi = d.feelsHi ?? d.hi;
    if (lo == null || hi == null) return { mark: null, v: '' };
    const w = wearFor(outFeel(lo, hi));
    return { mark: w.code, v: w.short };
  });
  if (week.length >= 3) {
    const score = d => (d.pop ?? 0) + (d.uvMax ?? 0) * 3 + Math.abs((d.hi ?? 25) - 25) * 2;
    const sorted = [...week].sort((a, b) => score(a) - score(b));
    advice.push({ kind: 'week', level: 'info', text: W(`本週最佳：${md(sorted[0].date)}（${wd(sorted[0].date)}）`, `Best day this week: ${wd(sorted[0].date)} ${md(sorted[0].date)}`), why: { best: sorted[0].date, worst: sorted[sorted.length - 1].date, laundry: null } });
  }
  // One sentence: where you are, and the next move.
  const segs = segments(stitch(pins, forecastFor, now, 36, live));
  const next = segs[1];
  const nf = next && stayFacts(next);
  const nextAt = next ? startOf(pins, next, live) : null;
  const when = next ? `${dateOf(nextAt, tz) === dateOf(now, tz) ? '' : dayLabel(dateOf(nextAt, tz), now, tz)} ${clock(nextAt, tz)}`.trim() : '';
  const temps = nf?.loaded ? `${Math.round(nf.lo) === Math.round(nf.hi) ? '' : `${Math.round(nf.lo)}–`}${Math.round(nf.hi)}°` : '';
  const enHead = next ? `In ${placeName(cur)}; ${when} to ${placeName(next.pin)}${nf.loaded ? `, ${temps}, rain ${nf.wet?.pop ?? 0}%` : ''}.` : `In ${placeName(cur)} all day.`;
  const headline = en ? enHead : next ? `現在在${placeName(cur)}；${when} 到${placeName(next.pin)}${nf.loaded ? `，${Math.round(nf.lo) === Math.round(nf.hi) ? '' : `${Math.round(nf.lo)}–`}${Math.round(nf.hi)}°、雨 ${nf.wet?.pop ?? 0}%` : ''}。` : `今天都在${placeName(cur)}。`;
  const alerts = [];
  for (const k of new Set(list.slice(0, 24).map(x => x.key))) for (const a of forecastFor(k)?.alerts || []) if (!alerts.some(b => b.title === a.title)) alerts.push(a);
  // (`own`: its headline is in the reader's language already.)
  const radar = routeRadar(pins, forecastFor, fNow, live, { keys: list.slice(0, 24), now });
  return { tz, at: fNow.at, partial: fNow.partial, now: fNow.now, hours, days, air: fNow.air, alerts, advice, headline, own: true, place: fNow.place, dayOff: fNow.dayOff, ...(radar ? { radar } : {}), places: [...new Set(list.map(x => placeName(x.pin)))] };
}

// The radar's next two hours along the route (Jay 11-14: 我的行程 at home in
// 竹北 showed no shower while 竹北市 did): each step from the radar of where
// you'll be then, on the clock of the place you're in now; a place with no
// radar ends it there (rain-now.mjs reads only as far as it can say).
// Both places in one card (Jay 11-24: "merge two location, not showing only
// one"): `moves`, where the bars go from one place to the next ({ t, name });
// `also`, the route's other places today (`keys`: stitch's hours) that the
// bars don't reach, each with the radar's shower there within two hours
// ({ name, kind, from, to, peak }), so rain at school is said while you're home.
export function routeRadar(pins, forecastFor, fNow, live = null, { keys = [], now = Date.now() } = {}) {
  const base = fNow?.radar;
  if (!base?.rate?.length) return null;
  const step = (base.step || 5) * 60_000;
  const moves = [];
  const seen = new Set();
  let was = null;
  const rate = base.rate.map((v, i) => {
    const t = base.at + i * step;
    const pin = at(pins, t + step / 2, live);
    const key = placeKey(pin);
    seen.add(key);
    if (was != null && key !== was && t > now) moves.push({ t, name: placeName(pin) });
    was = key;
    const r = forecastFor(key)?.radar;
    if (!r?.rate?.length) return null;
    const j = Math.round((t - r.at) / ((r.step || 5) * 60_000));
    return r.rate[j] ?? null;
  });
  const also = [];
  for (const { key, pin } of keys) {
    if (seen.has(key)) continue;
    seen.add(key);
    const r = forecastFor(key)?.radar;
    const said = r?.rate?.length ? rainKit.rainNow?.(r, now) : null;
    if (said && said.kind !== 'dry') also.push({ name: placeName(pin), kind: said.kind, from: said.from, to: said.to, peak: said.peak });
  }
  return { ...base, rate, ...(moves.length ? { moves } : {}), ...(also.length ? { also } : {}) };
}
