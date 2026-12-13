// "Rain starting soon": the radar's first, then the hourly numbers.
//
// The radar (the proxy's `f.radar`: CWA's echoes tracked as they move,
// Orbit-Core weather-radar.js; read by the kit's rain-now.mjs, as the rain
// notice reads it) says the next two hours at the place, to ~1.5 km: a shower
// coming ({ kind: 'start', radar: true, at, to, peak, until, bars }) or
// already here ('now'), its words by how hard it falls (`rainWord`). Seeing
// nothing coming while the hours say it's wet: the rain is ending ('stop').
// A wet hour within the hour it sees nothing of isn't said (Jay 2026-11-10:
// a pill said rain while the hours said 晴); past that, the hours speak.
//
// The hours: rain is an hour at RAIN_YES (the same line as everywhere,
// format.mjs). { kind: 'start' | 'stop', at, mins, pop }: dry now and an
// hour of rain begins within 2 hours, or raining now and an hour under
// RAIN_MAYBE comes within 2 hours. null: nothing worth saying.

import * as rainKit from '#kit/rain-now.mjs';
import { RAIN_YES, RAIN_MAYBE, conditionKind } from './format.mjs';

const HOUR = 3_600_000;
const FIVE = 300_000;
const SOON_MS = 2 * HOUR;
// A copy older than this isn't "now" (cards.mjs OLD_MS says the same).
const FRESH_FOR = 30 * 60_000;

// (Read with a fallback: a phone may hold a kit from before rain-now.mjs's words.)
export const rainWord = mmh => rainKit.rainWord?.(mmh) || { level: 2, zh: '雨', en: 'Rain', tipZh: '記得帶傘', tipEn: 'take an umbrella' };
const radarOf = (f, now) => (f.radar?.rate ? rainKit.rainNow?.(f.radar, now) || null : null);

// The word for the sky now (the top line, 現在 on the day's stops, 地點's rows): the radar's
// while it's fresh, Google's otherwise (Jay 2026-12-14, 竹北 05:45: 小雨 on top while the radar's
// card below said the rain starts at 06:50; "decide by what you think is the best"). The radar sees
// what's over the place, to ~1.5 km; Google's word is a model of the area. Rain over the place:
// how hard it falls now. None over it: 陰, or 多雲 under 60% cloud, never a rain word. A
// thunderstorm or snow keeps Google's word (lightning is heard from further than 1.5 km).
const RAIN_CODE = ['DRIZZLE', 'DRIZZLE', 'LIGHT_RAIN', 'RAIN', 'HEAVY_RAIN', 'HEAVY_RAIN'];
export function skyNow(f, now) {
  const c = f?.now?.condition || null;
  if (!f?.radar?.rate || (f.at && now - f.at > FRESH_FOR)) return c;
  const radar = radarOf(f, now);
  const kind = conditionKind(c?.code, c?.text);
  if (!radar || kind === 'storm' || kind === 'snow') return c;
  if (radar.kind === 'now') {
    const w = rainWord(radar.bars[0].v);
    return { code: RAIN_CODE[w.level] || 'RAIN', text: w.zh };
  }
  if (kind !== 'rain' && !kind.startsWith('drizzle')) return c;
  const cloud = f.now?.cloud;
  return cloud != null && cloud < 60 ? { code: 'PARTLY_CLOUDY', text: '多雲' } : { code: 'CLOUDY', text: '陰' };
}
// The forecast with that word in `now` (the same object when it's Google's).
export function withSky(f, now) {
  const c = skyNow(f, now);
  return !f?.now || c === f.now.condition ? f : { ...f, now: { ...f.now, condition: c } };
}

export function rainSoon(f, now) {
  if (!f?.hours?.length || (f.at && now - f.at > FRESH_FOR)) return null;
  const hours = f.hours.filter(h => h.t + HOUR > now && h.pop != null);
  const h0 = hours[0];
  // (The first hour must be this one: a gap in the hours is not "dry now".)
  if (!h0 || h0.t > now) return null;
  const radar = radarOf(f, now);
  const wetNow = h0.pop >= RAIN_YES || f.now?.rain1h > 0.5;
  const mins = t => Math.max(5, Math.round((t - now) / FIVE) * 5);
  if (radar && radar.kind !== 'dry') return { kind: radar.kind, radar: true, at: radar.from, mins: mins(radar.from), to: radar.to, peak: radar.peak, until: radar.until, bars: radar.bars, moves: f.radar.moves || [] };
  if (radar && wetNow) return { kind: 'stop', radar: true, at: now };
  // (The radar sees nothing coming: a wet hour said only past the next hour it watches.)
  const seen = radar ? Math.min(radar.until, now + HOUR) : now;
  const ahead = hours.filter(h => h.t > now && h.t <= now + SOON_MS && h.t >= seen);
  if (h0.pop < RAIN_YES) {
    const wet = ahead.find(h => h.pop >= RAIN_YES);
    return wet ? { kind: 'start', at: wet.t, mins: mins(wet.t), pop: wet.pop } : null;
  }
  const dry = ahead.find(h => h.pop < RAIN_MAYBE);
  return dry ? { kind: 'stop', at: dry.t, mins: mins(dry.t), pop: h0.pop } : null;
}

// The day track's rain (pages.mjs stopsOf): wet now or not, and when it
// starts or stops, up to three turns in order ({ t, kind: 'start' | 'stop',
// h: that hour, word: the radar's words for its shower }). What the radar sees
// first, the hours only past it (Jay 2026-11-20: 「21:00 雨停」 from the hours
// sat under the radar's 「約 50 分鐘後下毛毛雨」; rainSoon's rule).
export function rainTurns(f, now) {
  const hours = (f?.hours || []).filter(h => h.t + HOUR > now && h.pop != null).slice(0, 13);
  const at = t => hours.find(h => h.t <= t && t < h.t + HOUR) || hours[0];
  if (!hours.length || hours[0].t > now) return { wet: false, turns: [] };
  const r = f.radar?.rate && !(f.at && now - f.at > FRESH_FOR) ? radarOf(f, now) : null;
  const next = (from, raining) => {
    const h = hours.find(x => x.t + HOUR > from && x.t > now && (raining ? x.pop < RAIN_MAYBE : x.pop >= RAIN_YES));
    return h ? { t: Math.max(h.t, from), kind: raining ? 'stop' : 'start', h } : null;
  };
  if (!r) {
    const wet = hours[0].pop >= RAIN_YES;
    const turn = next(now + 1, wet);
    return { wet, turns: turn ? [turn] : [] };
  }
  const turns = [];
  const word = r.kind === 'dry' ? null : rainWord(r.peak);
  if (r.kind === 'start') turns.push({ t: r.from, kind: 'start', h: at(r.from), word });
  if (word && r.to) turns.push({ t: r.to, kind: 'stop', h: at(r.to) });
  // (Past what the radar sees, the hours: raining at its end, when they say it stops; else when it starts.)
  const after = next(r.until, Boolean(word) && r.to == null);
  if (after) turns.push(after);
  return { wet: r.kind === 'now', turns };
}

// The radar's rain by hour (the hour's start → the most it rains in it, mm
// an hour), so the hours say what the radar says (pages.mjs hourTrack).
export function radarHours(f, now) {
  const out = new Map();
  if (!f?.radar?.rate || (f.at && now - f.at > FRESH_FOR)) return out;
  const r = radarOf(f, now);
  if (!r || r.kind === 'dry') return out;
  for (const h of f.hours || []) {
    const inIt = r.bars.filter(b => b.t >= r.from && (r.to == null || b.t < r.to) && b.t + FIVE > h.t && b.t < h.t + HOUR && b.v >= (rainKit.WET_RATE ?? 0.5));
    if (inIt.length) out.set(h.t, Math.max(...inIt.map(b => b.v)));
  }
  return out;
}

// Where rain is due in the next 12 hours, as stretches of time ([from, to],
// ms; merged): the radar's shower for the two hours it sees, then each hour
// at RAIN_YES. Told to the family's notebook (weather.rain) for Orbit
// Transit's 下雨改搭車: its trips favour a bus or the metro over a YouBike
// and a long walk while it rains on them (Jay 11-10, the family's links).
export function wetSpans(f, now, { span = 12 * HOUR } = {}) {
  if (!f?.hours?.length || (f.at && now - f.at > 3 * HOUR)) return [];
  const out = [];
  let seen = now;
  const r = f.radar?.rate && !(f.at && now - f.at > FRESH_FOR) ? radarOf(f, now) : null;
  if (r) {
    if (r.kind !== 'dry') out.push([r.from ?? now, r.to ?? r.until]);
    // (What the radar sees, it says: the hours only past it, as rainSoon.)
    seen = Math.min(r.until, now + HOUR);
  }
  for (const h of f.hours) if (h.pop != null && h.pop >= RAIN_YES && h.t + HOUR > seen && h.t < now + span) out.push([Math.max(h.t, seen), h.t + HOUR]);
  out.sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const [a, b] of out) {
    const last = merged.at(-1);
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else merged.push([a, b]);
  }
  return merged;
}
