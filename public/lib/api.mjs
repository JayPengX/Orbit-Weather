// The forecast and the place, from the proxy (signed in with the Orbit
// Pass session), and where the device is.

import * as kitLang from '#kit/lang.mjs';
// A county or township in the reader's language (the kit's, once every phone has it).
export const placeIn = name => kitLang.place(name) ?? name;
import * as kit from '#kit/orbit.mjs';

// (api.<domain> on the family's own domain: the kit's API, kit/domain.mjs.)
export const PROXY = kit.API;
// How often the forecast is asked again, after what its sources do: Google's
// current conditions change every 15 minutes and its forecast every 30, the
// stations' and the air's readings every hour, CWA's township forecast every
// 6 hours (the proxy keeps a place 15 minutes, its Google forecast 30).
export const FRESH_MS = 15 * 60_000;
// Older than this, a saved forecast is shown as old (faded now, 更新中 at
// the top) until the new one comes; older than HIDE_MS it isn't shown at
// all while the new one is asked for (only when that fails, marked old).
export const OLD_MS = 30 * 60_000;
export const HIDE_MS = 6 * 3_600_000;
// Nothing is asked twice within RECHECK_MS (but the asks below).
export const RECHECK_MS = 2 * 60_000;
// An answer that isn't the last word (`more`: the proxy is still getting the
// hours to day 10 and the air forecast; `refreshing`: an old copy, its
// refresh still going): the whole one follows on the same request; when it
// doesn't come, asked again MORE_FIRST_MS later, then every MORE_MS, up to
// MORE_TRIES times.
export const MORE_FIRST_MS = 1200;
export const MORE_MS = 2000;
export const MORE_TRIES = 7;
const STORE = 'orbit-weather.v2';

// The proxy caches by 0.01° (about 1 km).
export const cellOf = (lat, lon) => `${(Math.round(lat * 100) / 100).toFixed(2)},${(Math.round(lon * 100) / 100).toFixed(2)}`;

// What this device keeps (signing out wipes it with everything else):
// { here: { lat, lon, county, town, at }, forecasts: { cell: { at,
// f } }, data (the pass's copy, encoded) }.
export function loadLocal(storage = globalThis.localStorage) {
  try {
    const s = JSON.parse(storage?.getItem(STORE) || 'null');
    return s && typeof s === 'object' ? { forecasts: {}, ...s } : { forecasts: {} };
  } catch {
    return { forecasts: {} };
  }
}
export function saveLocal(local, storage = globalThis.localStorage) {
  // The forecasts of the 6 places seen last, so storage stays small.
  const cells = Object.entries(local.forecasts || {})
    .sort((a, b) => b[1].at - a[1].at)
    .slice(0, 6);
  const out = { ...local, forecasts: Object.fromEntries(cells) };
  try {
    storage?.setItem(STORE, JSON.stringify(out));
  } catch {
    try {
      storage?.setItem(STORE, JSON.stringify({ ...out, forecasts: Object.fromEntries(cells.slice(0, 2)) }));
    } catch {}
  }
}
export const cachedForecast = (local, cell) => local.forecasts?.[cell] || null;
// How old a copy's numbers are: when the proxy made them (`f.at`), not
// when this device got them (a copy the proxy was still refreshing is old).
export const dataAge = (entry, now = Date.now()) => (entry ? now - Math.min(entry.at, entry.f?.at || entry.at) : Infinity);
// A copy with the radar's rain is asked again once it's RADAR_MS old: the rain moves by the minute,
// the radar's new every 10 (Jay 12-14: back in the app at 06:50, the card still said 06:50 起, the
// sky 陰, from a copy of a quarter hour before; the proxy reads the radar afresh on every ask).
export const RADAR_MS = 5 * 60_000;
// What a copy is drawn from: a new answer drawn again when it changes, a new radar too (the
// proxy's forecast can be the same quarter hour's, its radar newer).
export const forecastSig = f => `${f?.at || 0}${f?.more ? '+' : ''}${f?.radar?.at ? `~${f.radar.at}` : ''}`;
export const isFresh = (entry, now = Date.now()) => !!(entry && ((dataAge(entry, now) < FRESH_MS && !(entry.f?.radar?.rate && now - entry.at >= RADAR_MS)) || now - entry.at < RECHECK_MS));


// The device's position, as precise as it gives within the time (to the
// township is enough, but Wi-Fi or GPS tells the cell). { lat, lon, acc } or { error }.
export function getPosition(nav = globalThis.navigator, { timeout = 8000, maximumAge = 5 * 60_000, high = true } = {}) {
  return new Promise(resolve => {
    if (!nav?.geolocation) return resolve({ error: 'unsupported' });
    nav.geolocation.getCurrentPosition(
      p => resolve({ lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy }),
      err => resolve({ error: err?.code === 1 ? 'denied' : err?.code === 3 ? 'timeout' : 'unavailable' }),
      { enableHighAccuracy: high, timeout, maximumAge }
    );
  });
}

async function get(path, token, fetchFn) {
  const res = await fetchFn(`${PROXY}${path}${path.includes('?') ? '&' : '?'}qt=${encodeURIComponent(token)}`);
  if (!res.ok) {
    const err = new Error(`${path.split('?')[0]} ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return res.json();
}
// A request that stalls (a dropped connection, an upstream that never
// answers) never holds the page on 更新中: the first answer gets FIRST_MS,
// the whole one REST_MS after it, then the request is dropped (the page
// asks once more; the copy it has stays up meanwhile). Each piece that comes
// gives it that time again: an answer still coming on a slow link is read to
// its end (cut at 8 s on a busy 3G link, each place's forecast was read twice,
// 2026-11-05); only one that has gone quiet is dropped.
export const FIRST_MS = 8000;
export const REST_MS = 30_000;
// An answer is a forecast only when it has something to draw (its time and
// the weather now or its hours): an empty answer, an error page's JSON or a
// changed shape is a failure, so the last good copy stays (never saved over).
export const isForecast = f => Boolean(f && typeof f === 'object' && !Array.isArray(f) && Number.isFinite(f.at) && ((f.now && typeof f.now === 'object') || (Array.isArray(f.hours) && f.hours.length)));
const notForecast = () => Object.assign(new Error('/weather not a forecast'), { status: 0 });
// The forecast for a point, or where the network says (`auto`): → { f, rest }.
// When `f` isn't the last word (`more`, `refreshing`), the proxy sends the
// whole answer on the same request the moment it's in: `rest`, a promise of
// it (null when the request ends without it; then it's asked again).
export async function fetchForecast(where, token, fetchFn = fetch, { firstMs = FIRST_MS, restMs = REST_MS } = {}) {
  // (`tz`: a phone on Taiwan's clock behind a VPN abroad gets Taipei, not the VPN's city.)
  const tz = kit.phoneZone() === 'Asia/Taipei' ? '&tz=Asia%2FTaipei' : '';
  const path = where.auto ? `/weather?auto=1${tz}` : `/weather?lat=${where.lat.toFixed(4)}&lon=${where.lon.toFixed(4)}`;
  const stop = new AbortController();
  // (Raced as well as passed on: a read the signal doesn't reach ends too.)
  const gone = new Promise((_, no) => stop.signal.addEventListener('abort', () => no(stop.signal.reason), { once: true }));
  gone.catch(() => {});
  const within = p => Promise.race([p, gone]);
  const after = ms => setTimeout(() => stop.abort(Object.assign(new Error('/weather timeout'), { status: 0, timeout: true })), ms);
  let limit = firstMs;
  let timer = after(limit);
  let reader = null;
  try {
    const res = await within(fetchFn(`${PROXY}${path}&lines=1&qt=${encodeURIComponent(token)}`, { signal: stop.signal }));
    if (!res.ok) throw Object.assign(new Error(`/weather ${res.status}`), { status: res.status });
    reader = res.body?.getReader?.();
    if (!reader) {
      const [f, rest] = (res.text ? await within(res.text()) : JSON.stringify(await within(res.json()))).trim().split('\n');
      clearTimeout(timer);
      if (!isForecast(JSON.parse(f))) throw notForecast();
      const g = rest ? JSON.parse(rest) : null;
      return { f: JSON.parse(f), rest: Promise.resolve(isForecast(g) ? g : null) };
    }
    const text = new TextDecoder();
    let buf = '';
    const line = async () => {
      for (;;) {
        const nl = buf.indexOf('\n');
        if (nl >= 0) {
          const one = buf.slice(0, nl);
          buf = buf.slice(nl + 1);
          if (one.trim()) return JSON.parse(one);
          continue;
        }
        const { done, value } = await within(reader.read());
        clearTimeout(timer);
        timer = after(limit);
        if (done) {
          const last = buf.trim();
          buf = '';
          return last ? JSON.parse(last) : null;
        }
        buf += text.decode(value, { stream: true });
      }
    };
    const f = await line();
    if (!isForecast(f)) throw notForecast();
    clearTimeout(timer);
    timer = after((limit = restMs));
    const rest = line()
      .then(g => (isForecast(g) ? g : null))
      .catch(() => (reader.cancel().catch(() => {}), null))
      .finally(() => clearTimeout(timer));
    return { f, rest };
  } catch (err) {
    clearTimeout(timer);
    reader?.cancel().catch(() => {});
    if (!stop.signal.aborted) stop.abort();
    throw err;
  }
}
// The place: { county, town }.
// (Abroad the name is OpenStreetMap's, in the page's language: `lang`.)
export const fetchWhere = (lat, lon, token, fetchFn = fetch) => get(`/weather/where?lat=${lat.toFixed(5)}&lon=${lon.toFixed(5)}${kitLang.en ? '&lang=en' : ''}`, token, fetchFn);
// Addresses and landmarks (竹北高中, 光復路二段101號): the family's place search
// (Orbit-Core transit.js, Google's under its free month), near the phone (to ~1 km)
// when known; `s` one search's session (Google bills a search and its pick as one).
// → [{ id, name, sub, lat?, lon? }]; a spot without its position asks spotAt.
export const searchSpots = (text, near, s, token, fetchFn = fetch) =>
  get(`/transit/search?q=${encodeURIComponent(text)}${near ? `&lat=${near.lat.toFixed(2)}&lon=${near.lon.toFixed(2)}` : ''}&s=${s}`, token, fetchFn).then(r => (Array.isArray(r?.items) ? r.items : []).filter(i => i?.id && i.name).slice(0, 8));
export const spotAt = (id, s, token, fetchFn = fetch) => get(`/transit/place?id=${encodeURIComponent(id)}&s=${s}`, token, fetchFn);
// Taiwan's townships [[county, town, lat, lon]…] for the pin picker.
export async function fetchPlaces(fetchFn = fetch) {
  const res = await fetchFn(`${PROXY}/weather/places`);
  if (!res.ok) throw new Error(`places ${res.status}`);
  return res.json();
}

// 「信義區」 and 「臺北市」 for the top of a page (Xinyi and Taipei in English).
export function placeLines(place) {
  if (!place) return { main: '', sub: '' };
  const main = placeIn(place.town || '');
  return { main: main || placeIn(place.county || ''), sub: main ? placeIn(place.county || '') : '' };
}
