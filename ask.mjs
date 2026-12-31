// What an AI app can ask of Orbit Weather (Orbit-Core's connector, mcp/weather.js), answered by the
// app's own code: the same forecast, radar rain, advice, day off and 我的行程 the screens are drawn
// from, said in words. Deployed with the site as a private Worker (Orbit-Core deploy/ask-worker.mjs);
// nothing here knows who asks or keeps what was asked. 我的行程 is asked with its places and hours alone.
import { fetchForecast, fetchPlaces, searchSpots, spotAt, PROXY } from './public/lib/api.mjs';
import { readAsk } from './public/lib/ask.mjs';
import { radarSay, sheetHours, offGroups } from './public/lib/cards.mjs';
import { clock, dateOf, weekday, windDir, beaufort, uvLevel, moonName, conditionText } from './public/lib/format.mjs';
import { cleanPin, useHolidays, scheduleText } from './public/lib/pins.mjs';
import { routeForecast, stitch, segments, startOf, placeName } from './public/lib/plan.mjs';
import { rainSoon } from './public/lib/soon.mjs';
import { twHoliday } from '#kit/holidays.mjs';

const APP = 'https://orbit.jaypengx.com/weather/';
const TOKEN = 'door';
const HOUR = 3_600_000;
// (A sentence for the person, not a fault: the door says it as it is.)
const say = message => Object.assign(new Error(message), { say: true });
const has = v => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length) && !(typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length);
const tidy = o => Object.fromEntries(Object.entries(o).filter(([, v]) => has(v)));
const T = s => String(s || '').trim().replace(/台/g, '臺');
const isDay = d => /^\d{4}-\d{2}-\d{2}$/.test(String(d || ''));
useHolidays(date => Boolean(twHoliday(date)));

let towns = null;
const townList = async () => (towns ||= await fetchPlaces().catch(() => null)) || [];
const SEATS = /^(信義區|板橋區|西屯區|安平區|苓雅區|東區|仁愛區|頭份市|斗六市|太保市|馬公市|金城鎮|南竿鄉)$/;
// A place as a person says it: a county or township by its name (竹北, Zhubei, 臺南東區), else an address or landmark.
async function placed({ place, lat, lon, name }) {
  if (Number.isFinite(lat) && Number.isFinite(lon)) return { lat, lon, name };
  const q = T(place);
  if (!q) throw say('Give a place: a 縣市 or 鄉鎮市區, an address or a landmark in Taiwan, or lat and lon.');
  const all = await townList();
  const flat = q.replace(/[\s,，]+/g, '');
  const read = /[A-Za-z]/.test(q) ? readAsk(`${q} weather`, all, { today: dateOf(Date.now()) })?.place : null;
  const county = read ? !read.town && read.county : all.find(([c]) => c === flat || c.slice(0, 2) === flat)?.[0];
  // (A county by itself: its seat, the township its name means or the family's middle of it.)
  const own = all.filter(([c]) => c === county);
  const town = county ? own.find(([c, t]) => t.slice(0, 2) === c.slice(0, 2)) || own.find(([, t]) => SEATS.test(t)) || own[0] : read ? [read.county, read.town, read.lat, read.lon] : all.find(([c, t]) => `${c}${t}` === flat || t === flat) || all.find(([c, t]) => `${c}${t}`.includes(flat));
  if (town) return { lat: town[2], lon: town[3], name: county ? county : `${town[0]}${town[1]}` };
  const s = 'door' + Math.random().toString(36).slice(2, 10);
  for (const hit of (await searchSpots(q, null, s, TOKEN).catch(() => [])).slice(0, 2)) {
    const at = Number.isFinite(hit.lat) ? hit : { ...hit, ...(await spotAt(hit.id, s, TOKEN).catch(() => null)) };
    if (Number.isFinite(at.lat)) return { lat: at.lat, lon: at.lon, name: hit.name, address: hit.sub };
  }
  throw say(`No place in Taiwan found for "${place}". Try a 縣市 or 鄉鎮市區 (竹北市), or a fuller address.`);
}
// The whole forecast there (the second line when the first wasn't the last word), or what's in.
async function forecastAt(p) {
  const r = await fetchForecast({ lat: p.lat, lon: p.lon }, TOKEN, fetch, { firstMs: 12_000, restMs: 8000 }).catch(() => null);
  if (!r) throw say('The forecast can’t be read just now. Try again in a minute.');
  return (await r.rest.catch(() => null)) || r.f;
}

const sky = c => (c ? conditionText(c.code, c.text) : '');
const windSaid = w => (w?.speed == null ? undefined : `${windDir(w.dir)} ${beaufort(w.speed)} 級${w.gust ? `，陣風 ${beaufort(w.gust)} 級` : ''}`);
const hourSaid = (h, tz) => tidy({ time: clock(h.t, tz), at: h.place, temp: Math.round(h.temp), rain: h.pop, mm: h.mm || undefined, sky: sky(h.condition) });
const daySaid = d => tidy({ date: d.date, weekday: weekday(d.date), high: Math.round(d.hi), low: Math.round(d.lo), rain: d.pop, mm: d.mm ? Math.round(d.mm) : undefined, sky: [...new Set([sky(d.day?.condition), sky(d.night?.condition)].filter(Boolean))].join('，晚上'), uv: d.uvMax, places: d.places?.length > 1 ? d.places : undefined });
// The rain the radar sees coming, in the app's words; else when the hours say it comes.
function rainSaid(f, now) {
  const r = rainSoon(f, now);
  const also = (f.radar?.also || []).map(a => `${a.name} ${a.kind === 'now' ? '正在下雨' : `${clock(a.from, f.tz)} 起下雨`}`);
  if (r?.radar && r.kind !== 'stop') {
    const s = radarSay(r, now, f.tz);
    return [s.head, s.span, s.tip, ...also].join('，');
  }
  if (r?.radar) return ['雨快停了，雷達看附近已沒有雨雲', ...also].join('；');
  if (r) return r.kind === 'start' ? `${clock(r.at, f.tz)} 起可能下雨（${r.pop}%）` : `雨約 ${clock(r.at, f.tz)} 後減弱`;
  const seen = f.radar?.rate?.length ? '雷達看，接下來兩小時附近沒有雨' : '';
  return [seen, ...also].filter(Boolean).join('；');
}
const OFF = { all: '停班停課', class: '停課', work: '停班', open: '照常上班上課', wait: '尚未宣布' };
const offWord = (d, open, off) => (d?.off ? `${off}${d.from ? `（${d.from} 起）` : ''}` : `照常${open}`);
const offLines = o => (o?.lines ? offGroups(o.lines).flatMap(g => g.notes.map(n => [g.place || '全縣市', n.when, OFF[n.off] || OFF.open].filter(Boolean).join(' '))) : []);
function offSaid(d) {
  if (!d) return null;
  return tidy({ typhoon: d.name, date: d.date, decided: offLines(d.official), chance: d.chance != null ? `${d.chance}%` : undefined, towns: offLines(d.local) });
}
const said = (f, now, { date, hours = 24 } = {}) => {
  const tz = f.tz;
  const link = date ? undefined : APP;
  if (date) {
    const d = (f.days || []).find(x => x.date === date);
    if (!d) throw say(`The forecast goes from ${f.days?.[0]?.date} to ${f.days?.at(-1)?.date}; ${date} is outside it.`);
    return tidy({
      day: tidy({
        ...daySaid(d),
        feels: d.feelsHi != null ? `${Math.round(d.feelsLo)}–${Math.round(d.feelsHi)}` : undefined,
        byDay: d.day ? tidy({ sky: sky(d.day.condition), rain: d.day.pop, wind: windSaid(d.day.wind) }) : undefined,
        byNight: d.night ? tidy({ sky: sky(d.night.condition), rain: d.night.pop, wind: windSaid(d.night.wind) }) : undefined,
        uvLevel: d.uvMax != null ? uvLevel(d.uvMax) : undefined,
        sunrise: d.sunrise ? clock(d.sunrise, tz) : undefined,
        sunset: d.sunset ? clock(d.sunset, tz) : undefined,
        moon: d.moon ? moonName(d.moon.phase) : undefined
      }),
      hours: sheetHours(f, date, now).map(h => hourSaid(h, tz)),
      dayOff: f.dayOff?.date === date ? offSaid(f.dayOff) : undefined,
      air: (a => (a ? `AQI ${a.aqi} ${a.level}` : undefined))((f.air?.forecast?.days || []).find(x => x.date === date)),
      units: '°C, rain is the chance in %'
    });
  }
  const n = f.now || {};
  return tidy({
    summary: f.headline,
    now: tidy({ temp: n.temp, feels: n.feels, humidity: n.humidity, sky: sky(n.condition), uv: n.uv, wind: windSaid(n.wind), rainToday: n.rainToday || undefined, station: n.station ? `${n.station.name}（${n.station.km} km）` : undefined }),
    rainNext2h: rainSaid(f, now),
    alerts: (f.alerts || []).map(a => tidy({ title: a.title, text: a.text ? String(a.text).replace(/\s+/g, ' ').slice(0, 300) : undefined, until: a.to ? `${dateOf(a.to, tz)} ${clock(a.to, tz)}` : undefined })),
    dayOff: offSaid(f.dayOff),
    advice: (f.advice || []).map(x => x.text).filter(Boolean),
    hours: (f.hours || []).filter(h => h.t + HOUR > now).slice(0, Math.min(72, Math.max(0, hours))).map(h => ({ ...hourSaid(h, tz), ...(dateOf(h.t, tz) === dateOf(now, tz) ? {} : { date: dateOf(h.t, tz) }) })),
    days: (f.days || []).map(daySaid),
    air: f.air?.aqi != null ? tidy({ aqi: f.air.aqi, level: f.air.level, pm25: f.air.pm25, main: f.air.main, station: f.air.station?.name, tomorrow: f.air.forecast?.tomorrow ? `AQI ${f.air.forecast.tomorrow.aqi} ${f.air.forecast.tomorrow.level}` : undefined }) : undefined,
    units: '°C, rain is the chance in %, mm the hour’s',
    link
  });
};

async function forecast({ place, lat, lon, name, date, hours }) {
  if (date && !isDay(date)) throw say('date is YYYY-MM-DD (Taiwan).');
  const p = await placed({ place, lat, lon, name });
  const f = await forecastAt(p);
  return { for: p.name || `${f.place?.county || ''}${f.place?.town || ''}`, ...tidy({ address: p.address, town: `${f.place?.county || ''}${f.place?.town || ''}` }), ...said(f, Date.now(), { date, hours }) };
}

// 我的行程: each hour's forecast from where the places' hours have the person then.
async function plan({ pins = [], date, hours }) {
  if (date && !isDay(date)) throw say('date is YYYY-MM-DD (Taiwan).');
  const list = pins.map((p, i) => cleanPin({ id: `p${i}`, t: 1, ...p })).filter(Boolean);
  if (!list.length) throw say('No place is pinned in Orbit Weather, so there is no 我的行程 yet: pin the places of the day with their hours (weather_pin_add).');
  const now = Date.now();
  const got = new Map(await Promise.all(list.map(async p => [p.id, await forecastAt(p).catch(() => null)])));
  const at = key => got.get(key) || null;
  const f = routeForecast(list, at, now) || routeForecast(list.filter(p => got.get(p.id)), k => at(k) || at(list.find(p => got.get(p.id))?.id), now);
  if (!f) throw say('The forecast can’t be read just now. Try again in a minute.');
  const from = date && date !== dateOf(now) ? Date.parse(`${date}T00:00:00+08:00`) : now;
  const until = Date.parse(`${dateOf(from)}T24:00:00+08:00`);
  const stays = segments(stitch(list, at, from, Math.ceil((until - from) / HOUR))).map(s => {
    const hs = s.hours.filter(Boolean);
    return tidy({ at: placeName(s.pin), from: clock(Math.max(from, startOf(list, s))), low: hs.length ? Math.round(Math.min(...hs.map(h => h.temp))) : undefined, high: hs.length ? Math.round(Math.max(...hs.map(h => h.temp))) : undefined, rain: hs.length ? Math.max(...hs.map(h => h.pop ?? 0)) : undefined });
  });
  return { for: '我的行程', route: stays, places: list.map(p => `${p.name}（${scheduleText(p)}）`), ...said(f, now, { date, hours }), link: `${APP}#pin=plan` };
}

// 停班停課: the government's own words for a county (人事行政總處), and the chance while a typhoon warning is out.
async function dayoff({ place, lat, lon, name }) {
  const p = await placed({ place, lat, lon, name });
  const [f, r] = await Promise.all([forecastAt(p).catch(() => null), fetch(`${PROXY}/weather/dayoff?lat=${p.lat.toFixed(4)}&lon=${p.lon.toFixed(4)}`).then(x => (x.ok ? x.json() : null)).catch(() => null)]);
  if (!r?.at && !f) throw say('The day-off notices can’t be read just now. Try again in a minute.');
  const county = r?.place?.county || f?.place?.county || '';
  const days = Object.entries(r?.days || {}).map(([date, d]) => tidy({ date, weekday: weekday(date), work: offWord(d.work, '上班', '停班'), school: offWord(d.class, '上課', '停課'), says: d.text }));
  const typhoon = offSaid(f?.dayOff);
  return tidy({
    county,
    asked: p.name,
    days,
    typhoon,
    note: days.length || typhoon ? undefined : r?.at ? `${county} has announced no 停班停課, and no typhoon warning is out: work and school as usual.` : 'The government’s day-off page couldn’t be read just now; no typhoon warning is out.',
    read: r?.at ? `${dateOf(r.at)} ${clock(r.at)}` : undefined,
    source: '行政院人事行政總處'
  });
}

export default { forecast, plan, dayoff };
