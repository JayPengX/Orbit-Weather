// Pinned places: a name, a point in Taiwan (its township), and when it's
// "the" place: the days of the week and the hours. Opening the app inside a
// pin's hours shows that pin; any other time, the current location.
// Saved on the Orbit Pass (the app's payload), newest wins.

import { W, en } from '#kit/lang.mjs';
import * as rainKit from '#kit/rain-now.mjs';

export const MAX_PINS = 8;
const DAY_MS = 86_400_000;
const TPE = 8 * 3_600_000;

const clockOk = c => typeof c === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(c);
const minutes = c => Number(c.slice(0, 2)) * 60 + Number(c.slice(3, 5));
// Taiwan's weekday (0 Sunday) and minute of the day at t.
export function taipeiClock(t) {
  const d = new Date(t + TPE);
  return { day: d.getUTCDay(), min: d.getUTCHours() * 60 + d.getUTCMinutes(), date: d.toISOString().slice(0, 10) };
}

export function newPinId(rand = () => Math.random()) {
  return `p${Math.floor(rand() * 36 ** 6).toString(36).padStart(6, '0')}`;
}

// A pin as stored: anything odd dropped or fixed.
export function cleanPin(p) {
  if (!p || typeof p !== 'object') return null;
  const lat = Number(p.lat);
  const lon = Number(p.lon);
  if (!/^p[a-z0-9]{1,12}$/.test(String(p.id)) || !(lat > 20 && lat < 27) || !(lon > 116 && lon < 124)) return null;
  const days = [...new Set((Array.isArray(p.days) ? p.days : []).map(Number).filter(d => Number.isInteger(d) && d >= 0 && d <= 6))].sort();
  return {
    id: String(p.id),
    name: String(p.name || '').trim().slice(0, 20) || W('釘選地點', 'Pinned place'),
    lat: Math.round(lat * 1e5) / 1e5,
    lon: Math.round(lon * 1e5) / 1e5,
    // (A place abroad is a country and a city: longer than Taiwan's names.)
    county: String(p.county || '').slice(0, 40),
    town: String(p.town || '').slice(0, 40),
    // An exact spot's own name (成功九街90號, 竹北高中), picked by address or landmark; a township's or the phone's own position has none.
    ...(p.spot ? { spot: String(p.spot).trim().slice(0, 40) } : {}),
    days: p.cls === true && !days.length ? [1, 2, 3, 4, 5] : days,
    from: clockOk(p.from) ? p.from : '07:00',
    to: clockOk(p.to) ? p.to : '17:00',
    // Home: where you are when no other pin's hours hold (one at most).
    home: p.home === true,
    // (When it was made home: the home is the one made home last, never the one
    // edited last; a rename of the old home on a phone not synced yet took
    // home back from the place made home on the iPad.)
    ...(p.home === true && Number(p.homeT) > 0 ? { homeT: Number(p.homeT) } : {}),
    // (A place once set to 跟著課表, Orbit Class's hours (cut 11-24): kept as the school, on weekdays
    // by its own hours when it had no days of its own.)
    ...(p.cls === true ? { cls: true } : {}),
    t: Number(p.t) || 0
  };
}

// Taiwan's national holidays (the kit's holidays.mjs, set by the app once
// loaded): a pin for weekdays only (school, work) keeps the work calendar,
// so on 國慶日補假 it isn't where you are and its 到學校 advice and rain
// watch don't come. A pin for weekends too is kept every day it says.
let holidayOn = () => false;
export const useHolidays = fn => (holidayOn = typeof fn === 'function' ? fn : () => false);
const workPin = pin => !pin.days.includes(0) && !pin.days.includes(6);
const pinDay = (pin, day, date) => pin.days.includes(day) && !(workPin(pin) && holidayOn(date, pin));
const dayBefore = date => new Date(Date.parse(`${date}T00:00:00Z`) - DAY_MS).toISOString().slice(0, 10);


// Inside its hours now? (A window past midnight, 22:00–06:00, counts the
// morning after as the same day's.)
export function pinActiveAt(pin, t) {
  if (!pin?.days?.length) return false;
  const { day, min, date } = taipeiClock(t);
  const from = minutes(pin.from);
  const to = minutes(pin.to);
  if (from <= to) return pinDay(pin, day, date) && min >= from && min < to;
  return (pinDay(pin, day, date) && min >= from) || (pinDay(pin, (day + 6) % 7, dayBefore(date)) && min < to);
}

// Kilometres between two points (near enough for a town's distances).
export const kmBetween = (a, b) => {
  const rad = Math.PI / 180;
  const x = (b.lon - a.lon) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
  const y = (b.lat - a.lat) * rad;
  return 6371 * Math.hypot(x, y);
};
// Where 我的行程 has you is a radar square (Jay 2026-11-20: 「whether it's in
// the same rain radar tile」, ~1.25 × 1.4 km, kit rain-now.mjs radarSquare):
// out of it you're somewhere else, so 我的行程 takes the phone's own
// position, 目前位置 is a page of its own and the app opens on it.
// (A phone on a kit from before radarSquare: within OFF_PLAN_KM.)
export const OFF_PLAN_KM = 1;
export const sameSquare = (a, b) => (rainKit.radarSquare ? rainKit.radarSquare(a.lat, a.lon) === rainKit.radarSquare(b.lat, b.lon) : kmBetween(a, b) <= OFF_PLAN_KM);

// The pin to open on now, or null (the current location).
// What a place is to the family's other apps: 'home', 'school' (Class's 停課
// is read there), 'work' or null. One rule for the kit's dayoff place and the
// family's notebook: a place following Class's timetable is the school with
// or without weekdays (dayoff left it out, so Class read 停課 at home's).
export function pinRole(pin, isClass = false) {
  if (!pin) return null;
  if (pin.home) return 'home';
  const weekday = (pin.days || []).some(d => d > 0 && d < 6);
  return pin.cls || (weekday && isClass) ? 'school' : weekday ? 'work' : null;
}
export const activePin = (pins, t = Date.now()) => (pins || []).find(p => !p.home && pinActiveAt(p, t)) || (pins || []).find(p => p.home && pinActiveAt(p, t)) || null;
// Not where 我的行程 has you at t: the phone's position known and in another
// radar square than that place's, or no place has you then. (No position: on plan.)
export function offPlan(here, pins, t = Date.now()) {
  if (here?.lat == null || here?.lon == null) return false;
  const at = placeAt(pins, t);
  return !at || !sameSquare(here, at);
}
// Where you are at t by the schedule: a pin inside its hours, else home,
// else null (wherever the device is).
export const placeAt = (pins, t) => activePin(pins, t) || (pins || []).find(p => p.home) || null;

// A pin's hours in words: 「週一至週五 07:00–17:00」.
const WEEK = '日一二三四五六';
const WEEK_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export function scheduleText(pin) {
  if (pin?.home && !pin.days?.length) return W('其他時間', 'Other times');
  if (!pin?.days?.length) return W('不自動開啟', 'Not automatic');
  const d = pin.days;
  const key = d.join('');
  const days = key === '12345' ? W('週一至週五', 'Mon–Fri') : key === '06' ? W('週末', 'Weekends') : key === '0123456' ? W('每天', 'Every day') : en ? d.map(x => WEEK_EN[x]).join(', ') : d.map(x => '週' + WEEK[x]).join('、');
  return `${days} ${pin.from}–${pin.to}`;
}

// ---- The payload on the pass ------------------------------------------------------
//
// 'w1:' + JSON { pins, brief, t, st, gone: { id: t }, cards, hidden } (a
// deleted pin is kept as gone, so an older copy elsewhere doesn't bring it
// back; the brief's time, the cards' order and the hidden ones from the copy
// whose settings were set last, `st`: any edit moved `t`, so a place added on
// a phone offline put back the iPad's older brief time and layout).

// The cards under the top, in the owner's order; `hidden` ones left out.
// (The ten days first, right under the hours: Jay 12-31. `lv`: the order was
// saved since then; before it every copy carried the old first order, chosen
// or not, so exactly that one counts as not chosen.)
export const DEFAULT_LAYOUT = ['days', 'advice', 'metrics', 'info'];
const LAYOUT_V = 2;
const OLD_LAYOUT = 'metrics,advice,days,info';
function cleanLayout(cards, hidden, lv = LAYOUT_V) {
  const known = (Array.isArray(cards) && (lv >= LAYOUT_V || String(cards) !== OLD_LAYOUT) ? cards : []).filter(k => DEFAULT_LAYOUT.includes(k));
  const order = [...new Set([...known, ...DEFAULT_LAYOUT])];
  return { cards: order, hidden: [...new Set((Array.isArray(hidden) ? hidden : []).filter(k => DEFAULT_LAYOUT.includes(k)))] };
}

export function emptyData() {
  return { pins: [], brief: '06:30', t: 0, st: 0, gone: {}, cards: [...DEFAULT_LAYOUT], hidden: [] };
}
export function encodeData(data) {
  return 'w1:' + JSON.stringify({ pins: data.pins, brief: data.brief, t: data.t, ...(data.st ? { st: data.st } : {}), gone: data.gone, cards: data.cards, hidden: data.hidden, lv: LAYOUT_V });
}
export function decodeData(text) {
  if (typeof text !== 'string' || !text.startsWith('w1:')) return null;
  try {
    const j = JSON.parse(text.slice(3));
    return {
      pins: (Array.isArray(j.pins) ? j.pins : []).map(cleanPin).filter(Boolean).slice(0, MAX_PINS),
      brief: clockOk(j.brief) ? j.brief : '06:30',
      t: Number(j.t) || 0,
      st: Number(j.st) || 0,
      gone: j.gone && typeof j.gone === 'object' ? Object.fromEntries(Object.entries(j.gone).filter(([, v]) => Number.isFinite(v))) : {},
      ...cleanLayout(j.cards, j.hidden, Number(j.lv) || 0)
    };
  } catch {
    return null;
  }
}
// Two copies made one: each pin the newer of the two, a deletion newer than
// the pin wins, one home (the one made home last); the brief time and the
// cards from the copy whose settings were set last. Order: the newer copy's,
// then the other's new ones (`a`'s first kept each device's own order for
// good, and the pass was written over at every return; a tie goes to `b`,
// the pass's, so the two settle on one).
export function mergeData(a, b, now = Date.now()) {
  if (!a) return b || emptyData();
  if (!b) return a;
  const gone = { ...a.gone };
  for (const [id, t] of Object.entries(b.gone || {})) gone[id] = Math.max(gone[id] || 0, t);
  for (const [id, t] of Object.entries(gone)) if (now - t > 60 * DAY_MS) delete gone[id];
  const byId = new Map();
  for (const p of [...a.pins, ...b.pins]) {
    const had = byId.get(p.id);
    if (!had || p.t > had.t) byId.set(p.id, p);
  }
  const newer = (b.t || 0) >= (a.t || 0) ? b : a;
  const older = newer === b ? a : b;
  const order = [...newer.pins.map(p => p.id), ...older.pins.map(p => p.id)];
  let pins = [...new Set(order)].map(id => byId.get(id)).filter(p => p && !(gone[p.id] >= p.t)).slice(0, MAX_PINS);
  // One home at most: two devices each marking one, the one marked last.
  const home = pins.filter(p => p.home).sort((x, y) => (y.homeT || 0) - (x.homeT || 0) || y.t - x.t)[0];
  if (home) pins = pins.map(p => (p.home && p !== home ? { ...p, home: false } : p));
  const set = (a.st || 0) === (b.st || 0) ? newer : (b.st || 0) > (a.st || 0) ? b : a;
  return { pins, brief: set.brief, t: Math.max(a.t || 0, b.t || 0), st: Math.max(a.st || 0, b.st || 0), gone, ...cleanLayout(set.cards, set.hidden) };
}

// ---- Notices: where each one is for ----------------------------------------------
//
// For the next 7 Taiwan days: the morning brief at `brief`, about that day's
// 我的行程 when it goes to more than one place (Jay 12-14: 家 → 學校 → 家,
// each hour the place the plan page puts it, to 22:00: Orbit-Core
// weather.js routeBrief), else for the pin whose hours hold that moment
// (else where the app last was), and the rain
// watch from 07:00 to 21:00, split by the pins' hours: each pin's at the
// pin, the rest where the app last was.
const at = (date, clock) => Date.parse(`${date}T${clock}:00+08:00`);
const HOUR_MS = 3_600_000;
// The day's places from the brief's hour to 22:00, as 我的行程 places them
// (plan.mjs: an hour by its half; a pin's hours, else home, else where the
// app was): [{ pin, p, from, to }], each stay once.
export function dayStops(pins, date, from, device = null) {
  const end = at(date, '22:00');
  const out = [];
  for (let t = Math.floor(from / HOUR_MS) * HOUR_MS; t < end; t += HOUR_MS) {
    const pin = placeAt(pins, t + HOUR_MS / 2);
    const p = pin || device;
    if (!p) continue;
    const last = out[out.length - 1];
    if (last && last.pin === pin && last.to === t) last.to = t + HOUR_MS;
    else out.push({ pin, p, from: t, to: t + HOUR_MS });
  }
  return out.slice(0, 8);
}
export function planNotices({ pins = [], brief = '06:30', here: device = null, now = Date.now(), days = 7, briefOn = true, rainOn = true }) {
  const items = [];
  // Outside every pin's hours: home if one is set, else where the app was.
  const homePin = pins.find(p => p.home) || null;
  const here = homePin || device;
  const all = pins;
  pins = pins.filter(p => !p.home);
  const where = p => ({ lat: Math.round(p.lat * 1e4) / 1e4, lon: Math.round(p.lon * 1e4) / 1e4 });
  for (let i = 0; i <= days; i++) {
    const date = taipeiClock(now + i * DAY_MS).date;
    if (briefOn && clockOk(brief)) {
      const t = at(date, brief);
      // (帶傘提醒: on a school day, before school, the morning's brief is the school's, where the day is spent.)
      const pin = activePin(pins, t) || homePin;
      const p = pin || here;
      const stops = dayStops(all, date, t, device);
      if (stops.length > 1 && t > now && items.filter(x => x.kind === 'brief').length < days) {
        items.push({ at: t, kind: 'brief', title: W('我的行程 今天天氣', 'Your day today'), tag: `brief:${date}`, hash: 'pin=plan', check: { weather: { ...where(stops[0].p), kind: 'brief', stops: stops.map(s => ({ ...where(s.p), name: s.pin ? s.pin.name : W('目前位置', 'Current location'), from: s.from, to: s.to })) } } });
      } else if (p && t > now && items.filter(x => x.kind === 'brief').length < days) {
        items.push({ at: t, kind: 'brief', title: pin ? W(`${pin.name} 今天天氣`, `${pin.name} today`) : W('{place}今天天氣', '{place} today'), tag: `brief:${date}`, hash: pin ? `pin=${pin.id}` : '', check: { weather: { ...where(p), kind: 'brief' } } });
      }
    }
    if (rainOn && i < days) {
      const dayStart = at(date, '07:00');
      const dayEnd = at(date, '21:00');
      // The pins' windows that day, clipped to 07–21, in time order.
      const { day } = taipeiClock(dayStart);
      const prev = dayBefore(date);
      const segs = pins
        .flatMap(p => {
          const from = minutes(p.from);
          const to = minutes(p.to);
          if (from < to) return pinDay(p, day, date) ? [{ pin: p, from: at(date, p.from), to: at(date, p.to), sfx: '' }] : [];
          // Past midnight: the morning end of last night's stay, and this evening's start.
          return [
            ...(pinDay(p, (day + 6) % 7, prev) ? [{ pin: p, from: dayStart, to: at(date, p.to), sfx: ':am' }] : []),
            ...(pinDay(p, day, date) ? [{ pin: p, from: at(date, p.from), to: dayEnd, sfx: '' }] : [])
          ];
        })
        .map(s => ({ ...s, from: Math.max(dayStart, s.from), to: Math.min(dayEnd, s.to) }))
        .filter(s => s.to > s.from)
        .sort((a, b) => a.from - b.from);
      // Each stretch of the day at the place the screen puts it (activePin: of
      // the pins whose hours hold it, the first in the list), home between
      // them. (Overlapping pins, 學校 07:30–17:00 and 補習班 16:30–21:00, had
      // the later one dropped whole, so its rain was never watched: home's was.)
      const cuts = [...new Set([dayStart, dayEnd, ...segs.flatMap(s => [s.from, s.to])])].sort((a, b) => a - b);
      const all = [];
      for (let k = 0; k < cuts.length - 1; k++) {
        const [from, to] = [cuts[k], cuts[k + 1]];
        const s = segs.filter(x => x.from <= from && x.to >= to).sort((a, b) => pins.indexOf(a.pin) - pins.indexOf(b.pin))[0];
        const p = s ? s.pin : here;
        if (!p) continue;
        const last = all[all.length - 1];
        if (last && last.to === from && last.p === p && last.sfx === (s?.sfx || '')) last.to = to;
        else all.push({ from, to, p, pin: s ? s.pin : homePin, sfx: s?.sfx || '' });
      }
      for (const s of all) {
        if (s.to <= now) continue;
        items.push({ at: Math.max(s.from, now + 60_000), until: s.to, kind: 'rain', title: s.pin ? W(`${s.pin.name} 快下雨了`, `Rain soon at ${s.pin.name}`) : W('{place}快下雨了', 'Rain soon in {place}'), tag: `rain:${date}:${s.pin?.id || 'here'}${s.sfx || ''}`, hash: s.pin ? `pin=${s.pin.id}` : '', check: { weather: { ...where(s.p), kind: 'rain' } } });
      }
    }
  }
  return items.sort((a, b) => a.at - b.at).slice(0, 60);
}
