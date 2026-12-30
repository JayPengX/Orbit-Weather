// The app's logic without a browser: pins and their hours, the pass's copy,
// the notices' plan, the graphs, the page, the proxy calls.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanPin, pinActiveAt, activePin, scheduleText, encodeData, decodeData, mergeData, emptyData, planNotices, taipeiClock, newPinId, offPlan, sameSquare } from '../public/lib/pins.mjs';
import { uvGraph, rainGraph, airGraph, dayCharts, readout, CHART_W } from '../public/lib/graph.mjs';
import { adviceSheet, hourRead, airCols, airCard, rainCard, rainSummary, daySheet, sheetHours, keepPast, dayTips, hoursFrom, colsFor, uvCols, uvDays, daysCols, metricSheet, offGroups, dayOffSec, placeName } from '../public/lib/cards.mjs';
import { nowHtml as skyPage } from '../public/lib/pages.mjs';
import { cellOf, loadLocal, saveLocal, isFresh, fetchForecast, fetchWhere, searchSpots, spotAt, placeLines, getPosition, FRESH_MS, RECHECK_MS, dataAge } from '../public/lib/api.mjs';
import { clock, dateOf, dayLabel, weekday, uvLevel, windDir, conditionKind } from '../public/lib/format.mjs';
import { sunTimes } from '../public/lib/sun.mjs';

import { H, tpe, NOW, hours, forecast } from './fixture.mjs';
// A place's two tabs, 今天 then 預報, as one page of text.
// 天氣: one page (the old 今天 and 預報 in one, Native).
const pageHtml = (f, page, opts) => skyPage(f, page, opts);
const memStore = () => {
  const m = new Map();
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
};

const school = cleanPin({ id: 'pschool', name: '學校', lat: 25.026, lon: 121.543, county: '臺北市', town: '大安區', village: '龍泉里', days: [1, 2, 3, 4, 5], from: '07:00', to: '17:00', t: 1 });
const night = cleanPin({ id: 'pnight', name: '夜班', lat: 25, lon: 121.5, days: [5], from: '22:00', to: '06:00', t: 1 });

test('a pin is only ever a sane place in Taiwan', () => {
  assert.equal(cleanPin({ id: 'pa', lat: 35.6, lon: 139.7 }), null, 'Tokyo');
  assert.equal(cleanPin({ id: '../x', lat: 25, lon: 121 }), null);
  const p = cleanPin({ id: 'pa', name: '  ', lat: 25.0123456, lon: 121.5, days: [9, 1, 1, 3], from: '25:00' });
  assert.equal(p.name, '釘選地點');
  assert.deepEqual(p.days, [1, 3]);
  assert.equal(p.from, '07:00');
  assert.equal(p.lat, 25.01235);
  assert.match(newPinId(() => 0.5), /^p[a-z0-9]{6}$/);
});

test('which page opens: a pin inside its hours, else here', () => {
  assert.equal(pinActiveAt(school, tpe('2026-10-05T08:00:00')), true, 'Monday 8:00');
  assert.equal(pinActiveAt(school, tpe('2026-10-05T17:00:00')), false, 'until, not including, 17:00');
  assert.equal(pinActiveAt(school, tpe('2026-10-04T10:00:00')), false, 'Sunday');
  assert.equal(pinActiveAt(night, tpe('2026-10-02T23:00:00')), true, 'Friday 23:00');
  assert.equal(pinActiveAt(night, tpe('2026-10-03T05:00:00')), true, 'Saturday 05:00 is still Friday night');
  assert.equal(pinActiveAt(night, tpe('2026-10-03T07:00:00')), false);
  assert.equal(activePin([school, night], tpe('2026-10-05T09:00:00')).id, 'pschool');
  assert.equal(activePin([school, night], NOW), null, 'Friday 19:46: nowhere, the current location');
  assert.equal(activePin([], NOW), null);
  assert.equal(taipeiClock(NOW).day, 5);
  assert.equal(scheduleText(school), '週一至週五 07:00–17:00');
  assert.equal(scheduleText({ days: [] }), '不自動開啟');
  assert.equal(scheduleText({ days: [0, 6], from: '09:00', to: '12:00' }), '週末 09:00–12:00');
});

test('the pass\'s copy: encoded, read back, two copies made one', () => {
  const a = { ...emptyData(), pins: [school], t: 10 };
  const back = decodeData(encodeData(a));
  assert.deepEqual(back.pins, [school]);
  assert.equal(decodeData('junk'), null);
  assert.equal(decodeData('w1:{bad'), null);
  // b renamed school later and added the night pin; a deleted nothing.
  const b = { ...emptyData(), pins: [{ ...school, name: '高中', t: 5 }, night], brief: '07:15', t: 20 };
  const m = mergeData(a, b, NOW);
  assert.deepEqual(m.pins.map(p => p.name), ['高中', '夜班']);
  assert.equal(m.brief, '07:15', 'the newer copy\'s time');
  // A deletion newer than the pin wins, wherever it came from.
  const del = { ...a, pins: [], gone: { pschool: NOW - 1000 }, t: 30 }; // later than b's school (t 5)
  assert.deepEqual(mergeData(del, b, NOW).pins.map(p => p.id), ['pnight']);
  assert.deepEqual(mergeData(null, b, NOW), b);
});

test('notices: the brief where you\'ll be, the rain watch split by the pins\' hours', () => {
  const here = { lat: 25.034, lon: 121.565 };
  const items = planNotices({ pins: [school], brief: '07:30', here, now: NOW });
  const briefs = items.filter(x => x.kind === 'brief');
  assert.equal(briefs.length, 7);
  // Saturday's brief at home, Monday's at school (07:30 is inside 07–17).
  const sat = briefs.find(x => x.tag === 'brief:2026-10-03');
  const mon = briefs.find(x => x.tag === 'brief:2026-10-05');
  assert.equal(sat.at, tpe('2026-10-03T07:30:00'));
  assert.deepEqual(sat.check.weather, { lat: 25.034, lon: 121.565, kind: 'brief' });
  // Monday's is about 我的行程 (Jay 12-14): 學校 07–17, then where the phone was to 22:00.
  assert.equal(mon.title, '我的行程 今天天氣');
  assert.equal(mon.hash, 'pin=plan');
  assert.deepEqual(mon.check.weather.stops.map(s => [s.name, taipeiClock(s.from).min / 60, taipeiClock(s.to).min / 60, s.lat]), [['學校', 7, 17, 25.026], ['目前位置', 17, 22, 25.034]]);
  // Monday's rain watch: at school 07–17, then here 17–21.
  const monRain = items.filter(x => x.kind === 'rain' && x.tag.startsWith('rain:2026-10-05'));
  assert.deepEqual(monRain.map(x => [taipeiClock(x.at).min / 60, taipeiClock(x.until).min / 60, x.check.weather.lat]), [[7, 17, 25.026], [17, 21, 25.034]]);
  // Tonight's (Friday) runs from now to 21:00 here.
  const fri = items.filter(x => x.kind === 'rain' && x.tag.startsWith('rain:2026-10-02'));
  assert.equal(fri.length, 1);
  assert.equal(fri[0].at, NOW + 60_000);
  assert.ok(items.length <= 60);
  assert.ok(items.every((x, i) => !i || items[i - 1].at <= x.at));
  assert.deepEqual(planNotices({ pins: [], here: null, now: NOW }), [], 'nowhere known: nothing');
});

test('charts: fitted to the card (no sideways scroll), the tabs\' ranges', () => {
  const shown = hoursFrom(forecast, NOW);
  // Day tabs: at 19:46, 今晚 runs to 07:00 (the night and the way out); 明天 is all of Saturday.
  const r24 = colsFor('rain', forecast, NOW, 'd0');
  assert.equal(r24.length, 12, '19:00 to 06:00');
  assert.equal(dateOf(r24[r24.length - 1].t), '2026-10-03');
  const tomorrow = colsFor('rain', forecast, NOW, 'd1');
  assert.equal(tomorrow.length, 24);
  assert.equal(tomorrow[0].t, tpe('2026-10-03T00:00:00'));
  assert.equal(colsFor('rain', forecast, tpe('2026-10-03T11:20:00'), 'd0').length, 13, 'by day: now to midnight');
  assert.equal(colsFor('rain', forecast, NOW, '24').length, 12, 'an old saved tab (24 小時) opens 今晚');
  assert.match(rainCard(forecast, { now: NOW, ranges: {} }), />今晚<[^]*>明天<[^]*>10 天</);
  assert.match(rainCard(forecast, { now: tpe('2026-10-03T11:20:00'), ranges: {} }), />今天</);
  assert.ok(!rainCard(forecast, { now: NOW, ranges: { rain: 'd1' } }).includes('>現在<'), 'tomorrow starts at 0時, not 現在');
  const rain = rainGraph(r24, { tz: 'Asia/Taipei' });
  assert.equal((rain.match(/<svg/g) || []).length, 1);
  assert.match(rain, new RegExp(`viewBox="0 0 ${CHART_W} `), 'a fixed width, scaled to the card');
  assert.ok(!/width="\d{4}/.test(rain), 'nothing thousands of pixels wide');
  assert.equal((rain.match(/class="ch-bar"/g) || []).length, 12, 'a bar an hour');
  assert.match(rain, /data-pw="310"[^]*class="ch-ax" x="340"[^>]*>100%</, 'the scale in the gutter beside the plot');
  for (const [, x] of rain.matchAll(/class="ch-val" x="([\d.]+)"/g)) assert.ok(Number(x) <= 310, 'labels inside the plot');
  // Two dry days: no graph, the words.
  const dryCols = r24.map(h => ({ ...h, pop: 0, mm: 0 }));
  assert.match(rainGraph(dryCols, { tz: 'Asia/Taipei' }), /class="wx-dry"[^]*不會下雨/);
  assert.ok(!rainGraph(dryCols, { tz: 'Asia/Taipei' }).includes('<svg class="ch"'));
  assert.match(uvGraph(colsFor('uv', forecast, NOW + 12 * H, 'd0'), { tz: 'Asia/Taipei', now: NOW + 12 * H }), /class="ch-line" d="[^"]+" stroke="url/, 'UV: a line in its levels\' colours');
  assert.match(rain, />70%</, 'the peak labelled');
  assert.match(rain, /class="ch-bar" d="[^"]*" fill="#a9d3fb"/, 'a dry hour pale');
  assert.ok(!rain.includes('fill="#a9d3fb"/><text class="ch-val" x="142'), 'the wet hour deeper: coloured by its amount');
  assert.match(rain, />現在</);
  assert.match(rain, />10\/3 週六</, 'the date at the day change');
  // 10 days: a bar each.
  const d10 = colsFor('rain', forecast, NOW, '10d');
  assert.equal(d10.length, 10);
  assert.equal((rainGraph(d10, { tz: 'Asia/Taipei', daily: true }).match(/class="ch-bar"/g) || []).length, 10);
  // A missing value: no bar there; a line breaks.
  const gap = rainGraph(shown.slice(5, 11).map((h, i) => ({ ...h, pop: i === 3 ? null : h.pop })), { tz: 'Asia/Taipei' });
  assert.equal((gap.match(/class="ch-bar"/g) || []).length, 5);
  const uvGap = uvGraph(colsFor('uv', forecast, NOW, 'd0').map((h, i) => ({ ...h, uv: i === 5 ? null : h.uv })), { tz: 'Asia/Taipei', now: NOW });
  assert.equal((uvGap.match(/class="ch-line"/g) || []).length, 2);
  // UV: the next daylight day, the one after, or the 10 days' peaks.
  const days = uvDays(forecast, NOW);
  assert.equal(days[0].date, '2026-10-03', 'tonight: tomorrow\'s daylight first');
  assert.equal(colsFor('uv', forecast, NOW, 'd0').length, 13);
  assert.equal(colsFor('uv', forecast, NOW, 'd1')[0].t, tpe('2026-10-04T06:00:00'));
  assert.match(uvGraph(colsFor('uv', forecast, NOW, 'd0'), { tz: 'Asia/Taipei', now: NOW }), />7</);
  assert.equal(uvCols(shown, 'Asia/Taipei').length % 13, 0);
  // Air: now, then the forecast days; no history.
  const cols = airCols(forecast, NOW);
  assert.deepEqual(cols.map(c => c.label), ['現在', '今天', '明天', '週日']);
  assert.equal((airGraph(cols, { tz: 'Asia/Taipei' }).match(/class="ch-bar"/g) || []).length, 4);
  // Its hourly forecast, where there is one: 今晚 / 明天 as a line, 每天 as the bars.
  assert.equal(airCard(forecast, { now: NOW }).includes('data-range="air:'), false, 'no hours: the days alone, no tabs');
  const withHours = { ...forecast, air: { ...forecast.air, hourly: Array.from({ length: 60 }, (_, i) => ({ t: tpe('2026-10-02T19:00:00') + i * H, aqi: 40 + i, pm25: 8 })) } };
  assert.match(airCard(withHours, { now: NOW, ranges: {} }), />今晚<[^]*>明天<[^]*>每天</);
  assert.equal(colsFor('air', withHours, NOW, 'd1').length, 24);
  assert.match(airCard(withHours, { now: NOW, ranges: {} }), /class="ch-line"/);
  assert.equal((airCard(withHours, { now: NOW, ranges: { air: 'days' } }).match(/class="ch-bar"/g) || []).length, 4);
  assert.equal(readout('rain', shown[5], 'Asia/Taipei'), '週六 00:00 · 70% · 2.4 mm');
  assert.equal(readout('rain', { ...shown[5], place: '學校' }, 'Asia/Taipei'), '週六 00:00 · 學校 · 70% · 2.4 mm');
  assert.equal(readout('air', cols[2], 'Asia/Taipei'), '明天 10/3 · AQI 55 普通');
  assert.equal(readout('uv', daysCols(forecast, NOW)[1], 'Asia/Taipei'), '明天 10/3 · UV 7');
  assert.equal(readout('uv', null), '');
  const day = dayCharts(shown.filter(h => dateOf(h.t) === '2026-10-03'), { tz: 'Asia/Taipei', aqi: [] });
  assert.match(day, /class="ch-tline"/);
  assert.match(day, /最高 \d+°/, 'the day\'s high and low marked');
  // Only where the curve reaches the day's own numbers (today's low is often before the kept hours).
  const dayHours = shown.filter(h => dateOf(h.t) === '2026-10-03');
  const temps = dayHours.map(h => h.temp).filter(v => v != null);
  const [top, bottom] = [Math.round(Math.max(...temps)), Math.round(Math.min(...temps))];
  const same = dayCharts(dayHours, { tz: 'Asia/Taipei', day: { hi: top, lo: bottom } });
  assert.match(same, new RegExp(`最高 ${top}°`));
  assert.match(same, new RegExp(`最低 ${bottom}°`));
  const before = dayCharts(dayHours, { tz: 'Asia/Taipei', day: { hi: top, lo: bottom - 2 } });
  assert.match(before, new RegExp(`最高 ${top}°`));
  assert.doesNotMatch(before, /最低/, 'the day\'s low came before the hours drawn: no 最低 mark saying otherwise');
  assert.equal((day.match(/<svg class="ch/g) || []).length, 3, 'temperature, rain, UV');
  assert.match(day, /<i class="ch-xh" hidden>/, 'no crosshair until a finger is on it');
  // One frame: the scale in a gutter on the right, the lines never under it.
  assert.match(day, /data-pw="310"/);
  for (const [, x] of day.matchAll(/class="ch-val ch-big" x="([\d.]+)"/g)) assert.ok(Number(x) <= 310, 'the high and low inside the plot, never under the scale');
  // A dry day: no rain chart, the header says so.
  const dryHours = shown.filter(h => dateOf(h.t) === '2026-10-04').map(h => ({ ...h, pop: 0, mm: 0 }));
  const dry = dayCharts(dryHours, { tz: 'Asia/Taipei' });
  assert.ok(!dry.includes('ch-dayrain'), 'no flat line at 0%');
  assert.match(dry, /不會下雨/);
  assert.match(dayCharts(dryHours.map((h, i) => ({ ...h, pop: i === 3 ? 5 : 0 })), { tz: 'Asia/Taipei' }), /最高 5%/);
});

test('the page, top to bottom, one truth, nothing unescaped', () => {
  const page = { key: 'here', pin: null, place: { county: '臺北市', town: '信義區<b>', village: '西村里' }, lat: 25.034, lon: 121.565 };
  const html = pageHtml(forecast, page, { now: NOW });
  // 天氣: the sky's head, the hours, then the owner's cards in their order (the
  // days, the advice, the readings). 更多資訊 is today's sheet's.
  const order = ['ot-hero', 'ot-hours', 'ot-days', 'ot-advice', 'data-metric="rain"', 'data-metric="uv"', 'data-metric="air"'].map(k => html.indexOf(k));
  assert.ok(!html.includes('更多資訊'), 'the details are in today\'s sheet');
  assert.ok(!html.includes('<svg class="ch"'), 'no big graphs on the page: small readings, the graph in a sheet');
  assert.ok(order.every(i => i >= 0), JSON.stringify(order));
  assert.ok(order.every((x, i) => !i || order[i - 1] < x), 'in the asked order');
  assert.match(html, /信義區&#60;b&#62;/);
  assert.ok(!html.includes('西村里'), 'no 村里 anywhere');
  assert.match(html, /最高 30°[^]*最低 23°/);
  assert.match(html, /體感[^]*?27°/);
  assert.match(html, /濕度[^]*?94<small>%<\/small>/, 'humidity is a reading');
  // Over the hours only the route's own line (where you'll be and when): the readings say the rest.
  assert.doesNotMatch(html, /ot-say|wx-say/, 'no sentence over the hours here: the readings say it');
  // No warning banner (the owner, 2026-10-10: rarely useful, and in the way).
  assert.doesNotMatch(html, /大雨特報|wx-alert/);
  // Advice: the day's (tomorrow's in the evening), four at most, the rest behind 全部.
  assert.match(html, /明天的建議/, 'in the evening, the advice is for tomorrow');
  assert.match(html, /wx-tip k-umbrella[^]*?雨傘[^]*?13:00 降雨機率 41%/);
  // (A tile past the fourth is a wide screen's alone: .q-extra.)
  const tiles = page => (page.match(/class="q-ritem wx-tip [^"]*"/g) || []).filter(c => !c.includes('q-extra')).length;
  assert.ok(tiles(html) <= 4, 'four at most on a phone, the rest behind 全部');
  const seven = Array.from({ length: 7 }, (_, i) => ({ kind: ['umbrella', 'wear', 'sun', 'run', 'laundry', 'sleep', 'thunder'][i], level: i === 6 ? 'yes' : 'none', text: `x：${i}` }));
  const many = pageHtml({ ...forecast, advice: seven }, page, { now: NOW });
  assert.match(many, /data-act="advice"[^>]*>全部/, 'the rest behind 全部');
  assert.equal(tiles(many), 4);
  assert.equal((adviceSheet({ ...forecast, advice: seven.map(a => ({ ...a, level: 'none' })) }, { now: NOW }).match(/class="q-ritem wx-tip /g) || []).length, 7, 'every one in its sheet');
  assert.ok(many.indexOf('k-thunder') < many.indexOf('k-umbrella'), 'a warning first');
  assert.equal((many.match(/留意/g) || []).length, 1, 'only the warning says 留意');
  assert.ok(!/wx-weekgrid/.test(html), 'no week table: each day\'s advice is in its sheet');
  // The temperature opens today; under it every hour of the next day, the sun's rising and setting among them.
  assert.match(html, /<section class="ot-hero [^"]*" role="button" tabindex="0" data-day="2026-10-02" data-page="here"/);
  assert.ok((html.match(/class="ot-hr q-press/g) || []).length >= 24, 'every hour');
  assert.match(html, /<span class="ot-ht">現在<\/span>/);
  assert.match(html, /<span class="ot-ht">明天<\/span>/, 'the new day named');
  // The app's own pictures, never emoji.
  assert.ok(!/\p{Extended_Pictographic}/u.test(html), 'no emoji: ' + (html.match(/\p{Extended_Pictographic}/u) || [])[0]);
  // The 10 days: a row a day, each opening its day.
  assert.equal((html.match(/<button class="ot-dr q-press/g) || []).length, forecast.days.filter(d => d.date >= '2026-10-02').slice(0, 10).length);
  assert.ok(!html.includes('西村里<b>'), 'the name escaped everywhere');
  for (const w of ['Google', 'CWA', '氣象署', 'MOENV', '環境部', 'radar', '雷達']) assert.ok(!html.includes(w), w);
  // A pin's page: its name first, its hours.
  const pinPage = pageHtml(forecast, { key: 'pschool', pin: school, place: { county: '臺北市', town: '大安區', village: '龍泉里' } }, { now: NOW });
  assert.match(pinPage, /class="wx-title"[^>]*data-act="places"[^>]*><svg class="wx-g"[^]*?<\/svg><span>學校<\/span>/, 'the name opens 地點');
  assert.match(pinPage, /<span class="ot-sub">大安區 · 臺北市<\/span>/);
  // No forecast yet: the top and the panels' shapes, said to a screen reader; or the error with a retry.
  assert.match(pageHtml(null, page, { now: NOW }), /aria-label="正在取得天氣"/);
  assert.match(pageHtml(null, { ...page, error: '暫時無法取得天氣' }, { now: NOW }), /data-act="retry"/);
  assert.equal(rainSummary(hours, 'Asia/Taipei', NOW), '明天 0時起 70%');
});

test('a day\'s sheet: its numbers, its charts, its own advice', () => {
  const html = daySheet(forecast, '2026-10-03', { now: NOW, lat: 25.03, lon: 121.57 });
  assert.match(html, /明天 10\/3 週六/);
  assert.match(html, /ch-daytemp/);
  assert.match(html, /<b>全天<\/b>/, 'the day\'s summary until a finger reads an hour');
  assert.match(html, /這天的建議/);
  assert.match(html, /k-umbrella/);
  assert.match(html, /k-run/);
  assert.match(html, /k-laundry/);
  assert.match(html, /日出 \/ 日落/);
  assert.match(daySheet({ ...forecast, hours: [] }, '2026-10-09', { now: NOW }), /沒有逐時預報/);
  // The day's advice from its own hours.
  const tips = Object.fromEntries(dayTips(forecast, '2026-10-03', NOW).map(t => [t.k, t]));
  assert.equal(tips.umbrella.text, '不用帶', 'the 70% is at midnight, not in the day');
  assert.match(tips.run.text, /^\d+–\d+時 \d+°$/);
  assert.match(tips.sun.text, /UV 7$/);
  assert.equal(tips.laundry.text, '適合', '10%, partly cloudy');
});

test('the forecast in lines: the first answer at once, the whole one when it comes on the same request', async () => {
  const enc = new TextEncoder();
  let push;
  const body = new ReadableStream({ start: c => (push = c) });
  const res = new Response(body, { status: 200 });
  const asked = fetchForecast({ lat: 25.03, lon: 121.56 }, 'T', async () => res);
  push.enqueue(enc.encode('{"at":1,"more":true,"hours":[1]}\n{"at":2,'));
  const { f, rest } = await asked;
  assert.deepEqual(f, { at: 1, more: true, hours: [1] });
  let whole = null;
  rest.then(g => (whole = g));
  await new Promise(r => setTimeout(r, 10));
  assert.equal(whole, null, 'not before it has come');
  push.enqueue(enc.encode('"hours":[1,2]}\n'));
  push.close();
  assert.deepEqual(await rest, { at: 2, hours: [1, 2] });
  // A proxy that sends one answer (no line after it): no rest.
  const one = await fetchForecast({ auto: true }, 'T', async () => new Response('{"at":3,"hours":[1]}'));
  assert.deepEqual(one.f, { at: 3, hours: [1] });
  assert.equal(await one.rest, null);
});

test('an answer that is not a forecast is a failure, never kept over the last good copy', async () => {
  // An empty object, an empty list, an error's JSON, a changed shape: each turned down.
  for (const body of ['{}', '[]', '{"error":"upstream"}', '{"data":{"now":{}}}', '{"at":1,"hours":[]}'])
    await assert.rejects(fetchForecast({ lat: 25.03, lon: 121.56 }, 'T', async () => new Response(body)), e => e.status === 0, body);
  // An error page with 200: not JSON, a failure too.
  await assert.rejects(fetchForecast({ auto: true }, 'T', async () => new Response('<!doctype html><h1>503</h1>')));
  // A good first line with a broken whole one after it: the first stands, the rest is nothing.
  const two = await fetchForecast({ auto: true }, 'T', async () => new Response('{"at":1,"more":true,"now":{"temp":20}}\n{}\n'));
  assert.equal(two.f.now.temp, 20);
  assert.equal(await two.rest, null);
});

test('a forecast request that stalls is dropped: the first answer within firstMs, the whole one within restMs', async () => {
  const enc = new TextEncoder();
  // Nothing at all (a connection that hangs): turned down, never left waiting.
  const t0 = Date.now();
  await assert.rejects(fetchForecast({ lat: 25.03, lon: 121.56 }, 'T', () => new Promise(() => {}), { firstMs: 50 }), e => e.timeout === true);
  assert.ok(Date.now() - t0 < 500);
  // Headers, then silence.
  await assert.rejects(fetchForecast({ lat: 25.03, lon: 121.56 }, 'T', async () => new Response(new ReadableStream({ start() {} })), { firstMs: 50 }), e => e.timeout === true);
  // The first line in, the rest never: no rest (the page asks again).
  let push;
  const res = new Response(new ReadableStream({ start: c => (push = c) }));
  const asked = fetchForecast({ lat: 25.03, lon: 121.56 }, 'T', async () => res, { firstMs: 50, restMs: 80 });
  push.enqueue(enc.encode('{"at":1,"more":true,"hours":[1]}\n'));
  const { f, rest } = await asked;
  assert.equal(f.at, 1);
  assert.equal(await rest, null);
});

test('a forecast still coming on a slow link is read to its end: each piece gives it its time again', async () => {
  const enc = new TextEncoder();
  const wait = ms => new Promise(r => setTimeout(r, ms));
  let push;
  const res = new Response(new ReadableStream({ start: c => (push = c) }));
  const asked = fetchForecast({ lat: 25.03, lon: 121.56 }, 'T', async () => res, { firstMs: 300, restMs: 300 });
  // The first line in pieces, 60 ms apart: 480 ms in all, past firstMs, never quiet for it.
  for (const piece of ['{"at":1,', '"more":true,', '"hours":[1],', '"pad":"', 'x', 'x', 'x', 'x', '"}\n']) {
    await wait(60);
    push.enqueue(enc.encode(piece));
  }
  const { f, rest } = await asked;
  assert.equal(f.at, 1);
  for (const piece of ['{"at":2,', '"hours":', '[1,', '2]', '}\n', '']) {
    await wait(60);
    if (piece) push.enqueue(enc.encode(piece));
  }
  push.close();
  assert.deepEqual(await rest, { at: 2, hours: [1, 2] });
});

test('proxy calls carry the session; the device keeps a few places', async () => {
  const urls = [];
  const f = async u => (urls.push(u), { ok: true, json: async () => ({ at: 1, hours: [1] }) });
  await fetchForecast({ lat: 25.03412, lon: 121.56456 }, 'TOKEN', f);
  await fetchForecast({ auto: true }, 'T', f);
  await fetchWhere(25.034123, 121.565432, 'T', f);
  assert.deepEqual(urls.map(u => u.replace('https://api.jaypengx.com', '')), ['/weather?lat=25.0341&lon=121.5646&lines=1&qt=TOKEN', '/weather?auto=1&lines=1&qt=T', '/weather/where?lat=25.03412&lon=121.56543&qt=T']);
  await assert.rejects(fetchForecast({ auto: true }, 'T', async () => ({ ok: false, status: 401 })), e => e.status === 401);
  const st = memStore();
  const local = { forecasts: {} };
  for (let i = 0; i < 9; i++) local.forecasts[`c${i}`] = { at: i, f: {} };
  saveLocal(local, st);
  assert.equal(Object.keys(loadLocal(st).forecasts).length, 6);
  assert.deepEqual(Object.keys(loadLocal(st).forecasts).sort(), ['c3', 'c4', 'c5', 'c6', 'c7', 'c8']);
  st.setItem('orbit-weather.v2', '{bad');
  assert.deepEqual(loadLocal(st), { forecasts: {} });
  assert.equal(isFresh({ at: NOW }, NOW + FRESH_MS - 1), true);
  assert.equal(isFresh({ at: NOW }, NOW + FRESH_MS + 1), false);
  // Freshness is the numbers' age: an old copy the proxy was refreshing isn't fresh…
  assert.equal(dataAge({ at: NOW, f: { at: NOW - 2 * 3_600_000 } }, NOW), 2 * 3_600_000);
  assert.equal(isFresh({ at: NOW, f: { at: NOW - 2 * 3_600_000 } }, NOW + RECHECK_MS + 1), false);
  // …but isn't asked for again within RECHECK_MS.
  assert.equal(isFresh({ at: NOW, f: { at: NOW - 2 * 3_600_000 } }, NOW + RECHECK_MS - 1), true);
  assert.equal(cellOf(25.0339, 121.5645), '25.03,121.56');
  assert.deepEqual(placeLines({ county: '臺北市', town: '信義區', village: '西村里' }), { main: '信義區', sub: '臺北市' }, 'no 村里, even from an old copy');
  assert.deepEqual(placeLines(null), { main: '', sub: '' });
});

test('position, whatever the browser does', async () => {
  const ok = { geolocation: { getCurrentPosition: (yes, no, o) => (assert.equal(o.enableHighAccuracy, true), yes({ coords: { latitude: 25, longitude: 121.5, accuracy: 30 } })) } };
  assert.deepEqual(await getPosition(ok), { lat: 25, lon: 121.5, acc: 30 });
  assert.deepEqual(await getPosition({ geolocation: { getCurrentPosition: (y, n) => n({ code: 1 }) } }), { error: 'denied' });
  assert.deepEqual(await getPosition({}), { error: 'unsupported' });
});

test('labels in Taipei time and Taiwan levels; the sun worked out', () => {
  assert.equal(clock(NOW, 'Asia/Taipei'), '19:46');
  assert.equal(dayLabel('2026-10-03', NOW), '明天');
  assert.equal(weekday('2026-10-05'), '週一');
  assert.deepEqual([0, 3, 6, 8, 11].map(uvLevel), ['低', '中', '高', '過量', '危險']);
  assert.equal(windDir(71), '東風');
  assert.equal(conditionKind('CLEAR', '', false), 'clear-night');
  const s = sunTimes('2026-10-03', 25.034, 121.565);
  assert.ok(Math.abs(s.sunrise - 1790977588378) < 3 * 60_000);
});

test('the cards: the owner\'s order and the hidden ones, kept on the pass, the newer copy wins', () => {
  const d = { ...emptyData(), t: 5, cards: ['days', 'metrics', 'nonsense'], hidden: ['info', 'bogus'] };
  const back = decodeData(encodeData(d));
  assert.deepEqual(back.cards, ['days', 'metrics', 'advice', 'info'], 'unknown dropped, missing ones added at the end');
  assert.deepEqual(back.hidden, ['info']);
  const first = ['days', 'advice', 'metrics', 'info'];
  assert.deepEqual(decodeData('w1:' + JSON.stringify({ pins: [], brief: '06:30', t: 1, gone: {} })).cards, first);
  // Every copy before 12-31 carried the old first order: that one is the new default, any other is the person's own.
  const old = cards => decodeData('w1:' + JSON.stringify({ pins: [], brief: '06:30', t: 1, gone: {}, cards, hidden: [] })).cards;
  assert.deepEqual(old(['metrics', 'advice', 'days', 'info']), first);
  assert.deepEqual(old(['advice', 'metrics', 'days', 'info']), ['advice', 'metrics', 'days', 'info']);
  // (Put in that order since then, it's kept.)
  assert.deepEqual(decodeData(encodeData({ ...emptyData(), cards: ['metrics', 'advice', 'days', 'info'] })).cards, ['metrics', 'advice', 'days', 'info']);
  const older = { ...emptyData(), t: 1 };
  assert.deepEqual(mergeData(older, back).cards, back.cards);
  assert.deepEqual(mergeData(back, older).hidden, ['info']);
  // The page follows them.
  const html = pageHtml(forecast, { key: 'here', pin: null, place: { county: '臺北市', town: '信義區' } }, { now: NOW, cards: back.cards, hidden: back.hidden });
  assert.ok(html.indexOf('ot-days') < html.indexOf('ot-reads'), 'days before the readings');
  assert.ok(html.indexOf('ot-hero') < html.indexOf('ot-days'), 'the top stays on top');
  assert.ok(html.indexOf('ot-hours') < html.indexOf('ot-days'), 'the hours under it, then the cards');
  assert.ok(!pageHtml(forecast, { key: 'here', pin: null, place: { town: '信義區' } }, { now: NOW, cards: back.cards, hidden: ['advice'] }).includes('ot-advice'), 'advice hidden');
});

test('the day sheet: its read-out (the days around it are the app’s strip)', () => {
  const html = daySheet(forecast, '2026-10-03', { now: NOW, lat: 25.03, lon: 121.57 });
  // One hero, in the day's sky's colour; the hour under a finger reads in the same shape (it holds its height).
  assert.equal((html.match(/q-hero-card/g) || []).length, 1);
  const day = forecast.days.find(d => d.date === '2026-10-03');
  assert.ok(html.includes(`${Math.round(day.hi)}°<i>${Math.round(day.lo)}°</i>`), 'the high and the low');
  const shape = x => [...x.matchAll(/<(p|strong|small|div)\b/g)].map(m => m[1]).join();
  const hour = hourRead(forecast.hours[3], forecast.tz);
  assert.ok(shape(html).includes(shape(hour)), 'the hour in the day\'s own shape');
});

test('我的行程\'s day graph: one unbroken line across each move, each place named under its hours (Jay 2026-12-28: "Fix this")', () => {
  const start = tpe('2026-10-02T00:00:00');
  // (A colder school than home: the step at each move is where a line a stay broke.)
  const temp = i => (i < 8 || i >= 17 ? 15 + (i % 3) / 10 : i === 8 ? 14.6 : 16 + Math.min(i - 8, 4));
  const day = place => Array.from({ length: 24 }, (_, i) => ({ t: start + i * H, temp: temp(i), feels: temp(i) - 0.5, pop: 0, mm: 0, uv: 0, place: place(i) }));
  const path = (svg, cls) => svg.match(new RegExp(`class="${cls}" d="([^"]*)"`))[1];
  const moves = d => (d.match(/M/g) || []).length;
  const route = dayCharts(day(i => (i < 8 || i >= 17 ? '示範家' : '示範高中')), { tz: 'Asia/Taipei' });
  assert.equal(moves(path(route, 'ch-tline')), 1, 'the temperature: one line, no gap at a move');
  assert.equal(moves(path(route, 'ch-fline')), 1, '體感: one line too');
  // (It runs the whole day: from the first hour's x to the last's.)
  const ends = d => [Number(d.match(/^M([\d.]+),/)[1]), Number(d.match(/([\d.]+),[\d.]+$/)[1])];
  const xs = [...route.matchAll(/class="ch-stay" x="([\d.]+)"[^>]*width="([\d.]+)"/g)].map(m => [Number(m[1]), Number(m[1]) + Number(m[2])]);
  const [a, z] = ends(path(route, 'ch-tline'));
  assert.ok(a > xs[0][0] && a < xs[0][1] && z > xs[2][0] && z < xs[2][1], 'from the first stay\'s first hour to the last stay\'s last');
  assert.deepEqual([...route.matchAll(/class="ch-stay-t"[^>]*>([^<]*)</g)].map(m => m[1]), ['示範家', '示範高中', '示範家']);
  // The high and low are the day's own, wherever they fall (a move's hour too, when it really is the coldest).
  assert.match(route, />最高 20°</);
  assert.match(route, />最低 15°</);
  // The finger reads every hour, across the moves.
  assert.equal(route.match(/data-ys="([^"]*)"/)[1].split(',').filter(Boolean).length, 24);
  const one = dayCharts(day(() => undefined), { tz: 'Asia/Taipei' });
  assert.equal(moves(path(one, 'ch-tline')), 1);
  assert.doesNotMatch(one, /ch-stay/);
  // A stay too short for its name: its block, no words cut.
  assert.equal((dayCharts(day(i => (i === 9 ? '示範公園' : '示範家')), { tz: 'Asia/Taipei' }).match(/class="ch-stay-t"/g) || []).length, 2);
});

test('the day sheet\'s graph: the low\'s words never across the line at now, no chart of 10%s (Jay 2026-12-28)', () => {
  const start = tpe('2026-10-02T00:00:00');
  const at = low => Array.from({ length: 24 }, (_, i) => ({ t: start + i * H, temp: i === low ? 9 : 12 + Math.min(i, 7), feels: i === low ? 8 : 11 + Math.min(i, 7), pop: 10, mm: 0, uv: 0 }));
  for (const low of [6, 7, 8, 9]) {
    const svg = dayCharts(at(low), { tz: 'Asia/Taipei', now: start + 7.2 * H, date: '2026-10-02' });
    const nowX = Number(svg.match(/class="ch-now" x1="([\d.]+)"/)[1]);
    const x = Number(svg.match(/class="ch-val ch-big" x="([\d.]+)"[^>]*>最低/)[1]);
    assert.ok(Math.abs(x - nowX) >= 30, `the low at ${low}時: its words ${Math.abs(x - nowX)} from now`);
  }
  const rain = pops => dayCharts(at(8).map((h, i) => ({ ...h, pop: pops(i) })), { tz: 'Asia/Taipei', now: start + 7.2 * H, date: '2026-10-02' });
  assert.doesNotMatch(rain(() => 10), /data-graph="day-rain"/, '10% all day: the words, not a chart');
  assert.match(rain(i => (i < 5 ? 20 : 10)), /最高 10%/, 'said of the hours ahead, as the number above says');
  assert.match(rain(i => (i === 15 ? 40 : 10)), /data-graph="day-rain"/);
});

// ---- 我的行程 ----
import { stitch, segments, planTips, routeForecast, adviceSpan } from '../public/lib/plan.mjs';
import { placeAt } from '../public/lib/pins.mjs';
import { rainSoon } from '../public/lib/soon.mjs';

test('my route: each hour from where I am — school on weekdays 07–17, home otherwise', () => {
  const home = cleanPin({ id: 'phome', name: '家', lat: 25.03, lon: 121.56, county: '臺北市', town: '信義區', days: [], home: true });
  const sch = cleanPin({ id: 'pschool2', name: '學校', lat: 24.8, lon: 120.97, county: '新竹市', town: '東區', days: [1, 2, 3, 4, 5], from: '07:00', to: '17:00' });
  const pins = [home, sch];
  assert.equal(home.home, true);
  // Monday 10/5 09:00 at school; Saturday at home; Monday 18:00 home.
  assert.equal(placeAt(pins, tpe('2026-10-05T09:00:00')).id, 'pschool2');
  assert.equal(placeAt(pins, tpe('2026-10-03T09:00:00')).id, 'phome');
  assert.equal(placeAt(pins, tpe('2026-10-05T18:00:00')).id, 'phome');
  assert.equal(placeAt([sch], tpe('2026-10-05T18:00:00')), null, 'no home pin: the device\'s place');
  // Two forecasts: the school's hotter and wetter in the afternoon.
  const mk = (base, popAt) => ({ tz: 'Asia/Taipei', now: { temp: base, feels: base }, hours: Array.from({ length: 240 }, (_, i) => { const t = tpe('2026-10-02T19:00:00') + i * H; const hr = (19 + i) % 24; return { t, temp: base + (hr > 9 && hr < 16 ? 6 : 0), feels: base + (hr > 9 && hr < 16 ? 7 : 0), pop: popAt(hr), uv: hr > 9 && hr < 15 ? 6 : 0, condition: { code: 'CLOUDY', text: '陰' } }; }), days: Array.from({ length: 10 }, (_, i) => ({ date: dateOf(tpe('2026-10-02T12:00:00') + i * 86_400_000), hi: base + 6, lo: base, pop: 20, uvMax: 6, day: { condition: { code: 'CLOUDY', text: '陰' } } })) });
  const fc = { phome: mk(22, () => 10), pschool2: mk(25, hr => (hr === 15 ? 70 : 20)) };
  const forecastFor = key => fc[key] || null;
  const monday7 = tpe('2026-10-05T06:00:00');
  const list = stitch(pins, forecastFor, monday7, 16);
  assert.deepEqual(segments(list).map(s => [s.key, s.hours.length]), [['phome', 1], ['pschool2', 10], ['phome', 5]]);
  assert.equal(list[9].h.pop, 70, '15時 at school');
  const { tips, span } = planTips(pins, forecastFor, monday7);
  assert.equal(span.word, '今天');
  const k = Object.fromEntries(tips.map(t => [t.kind, t]));
  assert.equal(k.umbrella.text, '要帶，15時 70%');
  assert.match(k.wear.text, /，帶件外套$/);
  assert.equal(k.sun.text, '10時 UV 6');
  assert.deepEqual(tips.filter(t => t.kind === 'move').map(t => t.text.split('，')[0]), ['07:00 到學校', '17:00 到家']);
  assert.match(k.diff.text, /^\d+時學校熱 \d°$/);
  // After 21時: tomorrow's.
  assert.equal(adviceSpan(tpe('2026-10-05T21:30:00')).word, '明天');
  // One forecast for the route, the same shape as a city's: each hour the
  // city you're in then.
  const at10 = tpe('2026-10-05T10:00:00');
  const f = routeForecast(pins, forecastFor, at10);
  assert.equal(f.hours[0].place, '學校');
  assert.equal(f.hours[5].pop, 70, '15時 at school');
  assert.equal(f.hours.find(h => h.t === tpe('2026-10-05T18:00:00')).place, '家');
  assert.equal(f.hours.find(h => h.t === tpe('2026-10-05T18:00:00')).temp, 22);
  // Today's hours gone by too, each where the plan had you (Jay 12-14: the whole day, as a place's).
  assert.deepEqual(f.past.map(h => h.place), [...Array(7).fill('家'), ...Array(3).fill('學校')]);
  assert.equal(f.past[0].t, tpe('2026-10-05T00:00:00'));
  assert.equal(sheetHours(f, '2026-10-05', at10)[0].t, tpe('2026-10-05T00:00:00'), 'the day sheet from midnight');
  assert.match(f.headline, /^現在在學校；17:00 到家/);
  // A school on the half hour: its own minutes, not the hour's (「07:00 到學校」 for 07:30, 11-12).
  const half = cleanPin({ ...sch, id: 'phalf', from: '07:30', to: '16:30' });
  fc.phalf = fc.pschool2;
  const halfTips = planTips([home, half], forecastFor, monday7).tips.filter(t => t.kind === 'move').map(t => t.text.split('，')[0]);
  assert.deepEqual(halfTips, ['07:30 到學校', '16:30 到家']);
  const hf = routeForecast([home, half], forecastFor, at10);
  assert.match(hf.headline, /^現在在學校；16:30 到家/);
  assert.equal(hf.hours.find(h => h.place === '家').placeFrom, tpe('2026-10-05T16:30:00'));
  const monday = f.days.find(d => d.date === '2026-10-05');
  assert.deepEqual(monday.places, ['學校', '家']);
  assert.equal(monday.hi, 31, 'the high from the hours where you are');
  assert.equal(f.advice.find(a => a.kind === 'umbrella').text, '雨傘：要帶，15時 70%');
  assert.equal(f.advice.find(a => a.kind === 'umbrella').week.days.length > 0, true);
  // The regular page draws it, the route's title on top, the places on the graphs.
  const html = pageHtml(f, { key: 'plan', plan: true, pin: sch, place: { town: '東區' } }, { now: at10 });
  assert.match(html, /class="wx-title"[^>]*><svg[^]*?<\/svg><span>我的行程<\/span>/);
  assert.match(html, /現在在學校 · 東區/);
  // Off every pin: the township, once (「現在在 目前位置 · 信義區」 said where twice).
  assert.equal(placeName({ plan: true, pin: null, place: { county: '臺北市', town: '信義區' } }).sub, '現在在信義區');
  assert.equal(placeName({ plan: true, pin: null, place: null }).sub, '目前位置');
  assert.match(html, /data-metric="rain"/);
  assert.match(metricSheet('rain', f, { now: at10, key: 'plan', ranges: {} }), /class="ch-place"[^>]*>家</, 'the big graph names the city where you move');
  assert.ok(!/更多資訊/.test(html), 'not what doesn\'t matter on the move');
  // The hours' rail of places: end to end, no gap (a sunrise or sunset column
  // included), every stretch named.
  // (The sun sets at 16:40 here, its column just before the move at 17:00.)
  const dusk = { ...f, days: f.days.map(d => (d.date === '2026-10-05' ? { ...d, sunrise: tpe('2026-10-05T05:50:00'), sunset: tpe('2026-10-05T16:40:00') } : d)) };
  const duskHtml = pageHtml(dusk, { key: 'plan', plan: true, pin: sch, place: { town: '東區' } }, { now: at10 });
  assert.match(duskHtml, /ot-hr is-sun/);
  const rail = [...duskHtml.matchAll(/class="ot-where[^"]*" style="left:(\d+)px;width:(\d+)px"><i><\/i><small>([^<]*)</g)].map(m => ({ from: +m[1], to: +m[1] + +m[2], name: m[3] }));
  assert.deepEqual(rail.map(r => r.name).slice(0, 2), ['學校', '家']);
  rail.slice(1).forEach((r, i) => assert.equal(r.from, rail[i].to, 'no gap between places'));
  assert.ok(rail.every(r => r.name), 'every stretch named');
  const dayPlaces = [...html.matchAll(/class="ot-dr-d"><b>[^<]*<\/b><small>([^<]*)</g)].map(m => m[1]);
  assert.ok(dayPlaces.length > 1 && dayPlaces.every(x => x && !/\d/.test(x)), 'the ten days: every day says its places, a weekend at home too');
  assert.match(html, /學校·家/, 'a day\'s places in the 10 days');
  // Jay 12-17: a school day said 學校 alone, though its high, low and rain are both places' (home
  // before and after): each day names every place it's at; a weekend at home, 家.
  assert.equal(dayPlaces[0], '學校·家', 'a school day is school and home');
  assert.ok(!dayPlaces.includes('學校'), 'never school alone');
  assert.equal(routeForecast(pins, () => null, at10), null, 'nothing until the place you\'re in has loaded');
});

test("my route follows the phone when it's elsewhere: here for now, the pins after", () => {
  const home = cleanPin({ id: 'phome', name: '家', lat: 25.03, lon: 121.56, county: '臺北市', town: '信義區', days: [], home: true });
  const sch = cleanPin({ id: 'pschool3', name: '學校', lat: 24.8, lon: 120.97, county: '新竹市', town: '東區', days: [1, 2, 3, 4, 5], from: '07:00', to: '17:00' });
  const pins = [home, sch];
  const mk = base => ({ tz: 'Asia/Taipei', now: { temp: base }, hours: Array.from({ length: 48 }, (_, i) => ({ t: tpe('2026-10-05T00:00:00') + i * H, temp: base })), days: [] });
  const fc = { phome: mk(22), pschool3: mk(25), here: mk(30) };
  const at10 = tpe('2026-10-05T10:00:00');
  // The plan says school; the phone says somewhere else until noon.
  const f = routeForecast(pins, k => fc[k] || null, at10, { until: tpe('2026-10-05T12:00:00') });
  assert.equal(f.hours[0].place, '目前位置');
  assert.equal(f.hours[0].temp, 30);
  assert.equal(f.hours.find(h => h.t === tpe('2026-10-05T13:00:00')).place, '學校', 'the plan again after');
  assert.match(f.headline, /^現在在目前位置/);
  // Without it, the plan as before.
  assert.equal(routeForecast(pins, k => fc[k] || null, at10).hours[0].place, '學校');
});

test("my route's radar: the shower where I'll be, step by step (11-14: none at home in 竹北)", () => {
  const home = cleanPin({ id: 'phome', name: '家', lat: 24.83, lon: 121.01, county: '新竹縣', town: '竹北市', days: [], home: true });
  const sch = cleanPin({ id: 'pschool4', name: '學校', lat: 24.8, lon: 120.97, county: '新竹市', town: '東區', days: [1, 2, 3, 4, 5], from: '07:00', to: '17:00' });
  const pins = [home, sch];
  const now = tpe('2026-10-05T16:20:00');
  const at = now - 60_000;
  const mk = (rate, rAt = at) => ({ tz: 'Asia/Taipei', at, now: { temp: 22 }, hours: Array.from({ length: 6 }, (_, i) => ({ t: tpe('2026-10-05T16:00:00') + i * H, temp: 22, pop: 20 })), days: [], radar: { at: rAt, step: 5, rate } });
  const fc = { pschool4: mk(Array(24).fill(0)), phome: mk([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 3, 3, 1, 0, 0, 0, 0, 0, 0, 0, 0], at - 5 * 60_000) };
  const f = routeForecast(pins, k => fc[k] || null, now);
  // 16:19–17:00 at school (dry), then home: home's shower, on its own clock (one step behind).
  assert.deepEqual(f.radar.rate.slice(0, 9), Array(9).fill(0));
  assert.deepEqual(f.radar.rate.slice(11, 15), [2, 3, 3, 1]);
  const soon = rainSoon(f, now);
  assert.equal(soon.radar, true);
  assert.equal(soon.kind, 'start');
  // All day at home: the home's radar as it is; none: the route has none.
  const r2 = routeForecast([home], k => fc[k] || null, now).radar;
  assert.deepEqual(r2.rate.slice(11, 14), [0, 2, 3]);
  assert.equal(routeForecast(pins, k => (k === 'pschool4' ? fc[k] : { ...fc[k], radar: null }), now).radar.rate[12], null, 'a place without radar ends it');
  delete fc.pschool4.radar;
  assert.equal(routeForecast(pins, k => fc[k] || null, now).radar, undefined);
});

// Jay 2026-11-24: "the rain radar should merge two location, not showing only one".
test("my route's radar, both places in one card: where the bars go on to the next, and rain at the other place said while I'm here", async () => {
  const { soonLine } = await import('../public/lib/cards.mjs');
  const home = cleanPin({ id: 'phome', name: '家', lat: 24.83, lon: 121.01, county: '新竹縣', town: '竹北市', days: [], home: true });
  const sch = cleanPin({ id: 'pschool4', name: '學校', lat: 24.8, lon: 120.97, county: '新竹市', town: '東區', days: [1, 2, 3, 4, 5], from: '07:00', to: '17:00' });
  const at = tpe('2026-10-05T16:19:00');
  const mk = (rate, t0 = '2026-10-05T16:00:00') => ({ tz: 'Asia/Taipei', at, now: { temp: 22 }, hours: Array.from({ length: 6 }, (_, i) => ({ t: tpe(t0) + i * H, temp: 22, pop: 20 })), days: [], radar: { at, step: 5, rate } });
  // At school till 17:00, raining there now; home dry.
  const wetSchool = { pschool4: mk([3, 4, 5, 4, 3, 2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), phome: mk(Array(24).fill(0)) };
  const f = routeForecast([home, sch], k => wetSchool[k] || null, tpe('2026-10-05T16:20:00'));
  assert.deepEqual(f.radar.moves.map(m => m.name), ['家'], 'the bars go on to 家 at 17:00');
  const html = soonLine(f, tpe('2026-10-05T16:20:00'), 'Asia/Taipei');
  assert.match(html, /wx-radar-move[^>]*>17:00 家</);
  // At home all evening (school's day over), school's shower is no step of the bars: a line of its own,
  // even with home dry (Monday morning: home, school at 07:00).
  const early = tpe('2026-10-05T06:00:00');
  const wet = { pschool4: { ...mk(Array(24).fill(0), '2026-10-05T06:00:00'), radar: { at: early - 60_000, step: 5, rate: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] } }, phome: { ...mk(Array(24).fill(0), '2026-10-05T06:00:00'), radar: { at: early - 60_000, step: 5, rate: Array(24).fill(0) } } };
  wet.pschool4.at = wet.phome.at = early - 60_000;
  const g = routeForecast([home], k => wet[k] || null, early);
  assert.equal(g.radar.also, undefined, 'one place: no line');
  wet.pschool4.radar.rate = [0, 0, 0, 2, 3, 3, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const h = routeForecast([home, { ...sch, from: '09:00' }], k => wet[k] || null, early);
  assert.deepEqual(h.radar.also.map(a => [a.name, a.kind]), [['學校', 'start']]);
  assert.match(soonLine(h, early, 'Asia/Taipei'), /學校 06:1\d 起下/);
});

test('notices follow the route: home outside the pins\' hours', () => {
  const home = cleanPin({ id: 'phome', name: '家', lat: 25.03, lon: 121.56, days: [], home: true });
  const sch = cleanPin({ id: 'pschool2', name: '學校', lat: 24.8, lon: 120.97, days: [1, 2, 3, 4, 5], from: '07:00', to: '17:00' });
  const items = planNotices({ pins: [home, sch], here: { lat: 22.6, lon: 120.3 }, now: tpe('2026-10-04T12:00:00'), days: 2 });
  const brief = items.find(x => x.kind === 'brief');
  // Monday's brief at 06:30 is about the day's way (Jay 12-14): 家 → 學校 → 家, never the device's place.
  assert.equal(brief.title, '我的行程 今天天氣');
  assert.deepEqual(brief.check.weather.stops.map(s => [s.name, taipeiClock(s.from).min / 60, taipeiClock(s.to).min / 60]), [['家', 6, 7], ['學校', 7, 17], ['家', 17, 22]]);
  assert.equal(brief.check.weather.lat, 25.03);
  // A day spent in one place keeps that place's own brief.
  const sunday = planNotices({ pins: [home, sch], now: tpe('2026-10-04T05:00:00'), days: 1 }).find(x => x.kind === 'brief');
  assert.equal(sunday.title, '家 今天天氣');
  assert.equal(sunday.check.weather.stops, undefined);
  const monday = items.filter(x => x.kind === 'rain' && x.tag.startsWith('rain:2026-10-05'));
  assert.deepEqual(monday.map(x => x.tag.split(':')[2]), ['pschool2', 'phome'], 'school 07–17, then home');
  assert.ok(!items.some(x => x.check.weather.lat === 22.6), 'never the device\'s place when there\'s a home');
});

test('notices follow overlapping pins as the screen does: 補習班 from where 學校 ends, not home', () => {
  const sch = cleanPin({ id: 'psch3', name: '學校', lat: 24.8, lon: 121.0, days: [1, 2, 3, 4, 5], from: '07:30', to: '17:00' });
  const cram = cleanPin({ id: 'pcram', name: '補習班', lat: 24.81, lon: 121.02, days: [1, 2, 3, 4, 5], from: '16:30', to: '21:00' });
  const rain = planNotices({ pins: [sch, cram], here: { lat: 24.7, lon: 121.1 }, now: tpe('2026-11-18T06:00:00'), days: 1, briefOn: false }).filter(x => x.kind === 'rain');
  assert.deepEqual(rain.map(x => x.tag.split(':')[2]), ['here', 'psch3', 'pcram']);
  assert.equal(rain[2].at, tpe('2026-11-18T17:00:00'));
  assert.equal(rain[2].check.weather.lat, 24.81);
  // A pin inside another's hours: the first in the list holds them, as on screen.
  const lunch = cleanPin({ id: 'plunch', name: '午餐', lat: 24.9, lon: 121.1, days: [1, 2, 3, 4, 5], from: '12:00', to: '13:00' });
  const inside = planNotices({ pins: [lunch, sch], here: null, now: tpe('2026-11-18T06:00:00'), days: 1, briefOn: false }).filter(x => x.kind === 'rain');
  assert.deepEqual(inside.map(x => x.tag.split(':')[2]), ['psch3', 'plunch', 'psch3']);
  assert.equal(activePin([lunch, sch], tpe('2026-11-18T12:30:00')).id, 'plunch');
});

test('the app\'s own pictures: a weather picture for each kind, glyphs', async () => {
  const { wxArt, conditionArt, sunArt, glyph, ICON_DEFS } = await import('../public/lib/icons.mjs');
  const { conditionKind } = await import('../public/lib/format.mjs');
  assert.equal(conditionKind('THUNDERSTORM'), 'storm');
  assert.equal(conditionKind('', '陣雨'), 'rain');
  assert.equal(conditionKind('LIGHT_RAIN', '', false), 'drizzle-night');
  assert.equal(conditionKind('PARTLY_CLOUDY', '', true), 'part-day');
  assert.equal(conditionKind('CLEAR', '', false), 'clear-night');
  for (const k of ['clear-day', 'clear-night', 'part-day', 'part-night', 'cloud', 'drizzle-day', 'drizzle-night', 'rain', 'storm', 'snow', 'fog', 'wind']) {
    const svg = wxArt(k);
    assert.match(svg, /^<svg class="wx-art-i" viewBox="0 0 64 64"/, k);
    // Every cut-out a picture uses is defined once for the page.
    for (const [, id] of svg.matchAll(/url\(#([\w-]+)\)/g)) assert.ok(ICON_DEFS.includes(`id="${id}"`), `${k}: ${id}`);
    // Flat drawings (Jay 2026-11-03: the glossy ones read as emoji): no shine, no shadow, colours from the CSS.
    assert.ok(!/Gradient|filter|#[0-9a-f]{3,6}/i.test(svg), `${k} is flat`);
  }
  assert.ok(!/Gradient|filter=|feDropShadow/.test(ICON_DEFS), 'no gradients or shadows for the page');
  assert.match(sunArt('sunrise'), /M32 56v-9/, 'sunrise: the arrow points up');
  assert.match(sunArt('sunset'), /M32 47v9/, 'sunset: the arrow points down');
  assert.match(conditionArt('THUNDERSTORM', ''), /wxi-bolt/);
  assert.match(glyph('umbrella'), /stroke="currentColor"/);
  assert.match(glyph('nope'), /<svg/, 'an unknown name still draws something');
});

test("a weekday pin (school) is off on a national holiday: no 到學校 hours or rain watch there; an every-day pin stays", async () => {
  const { cleanPin, pinActiveAt, placeAt, planNotices, useHolidays } = await import('../public/lib/pins.mjs');
  const { twHoliday } = await import('#kit/holidays.mjs');
  const school = cleanPin({ id: 'pschool', name: '學校', lat: 24.8, lon: 121.0, days: [1, 2, 3, 4, 5], from: '07:00', to: '17:00', t: 1 });
  const gym = cleanPin({ id: 'pgym', name: '健身房', lat: 24.81, lon: 121.01, days: [0, 1, 2, 3, 4, 5, 6], from: '07:00', to: '17:00', t: 1 });
  const fri = Date.parse('2026-10-09T10:00:00+08:00'); // 國慶日補假
  const mon = Date.parse('2026-10-12T10:00:00+08:00');
  useHolidays(date => Boolean(twHoliday(date)));
  assert.equal(pinActiveAt(school, fri), false);
  assert.equal(pinActiveAt(school, mon), true);
  assert.equal(pinActiveAt(gym, fri), true);
  assert.equal(placeAt([school], fri), null);
  const rain = planNotices({ pins: [school], now: Date.parse('2026-10-09T05:00:00+08:00'), days: 1, briefOn: false, here: { lat: 25, lon: 121.5 } }).filter(x => x.kind === 'rain');
  assert.ok(rain.every(x => !x.tag.includes('pschool')));
  useHolidays(null);
  assert.equal(pinActiveAt(school, fri), true);
});

test('a phone that would ask for its place again is left on the last one, 定位 on the page to ask', () => {
  const html = pageHtml(null, { key: 'here', place: { county: '臺北市', town: '信義區' }, note: '上次的位置', askable: true }, { now: Date.now() });
  assert.match(html, /上次的位置/);
  assert.match(html, /data-locate/);
  assert.doesNotMatch(pageHtml(null, { key: 'here', place: { county: '臺北市', town: '信義區' } }, { now: Date.now() }), /data-locate/);
});

test('an old forecast says so at the top: its now faded, 更新中 or 無法更新 under it', () => {
  const now = Date.parse(forecast.now?.time || '2026-10-08T12:00:00+08:00') || Date.now();
  const page = { key: 'here', place: { county: '臺北市', town: '信義區' } };
  const fresh = pageHtml({ ...forecast, at: now - 5 * 60_000 }, page, { now });
  assert.doesNotMatch(fresh, /wx-stale/);
  const old = pageHtml({ ...forecast, at: now - 2 * 3_600_000 }, page, { now });
  assert.match(old, /ot-hero [^"]*wx-old/);
  assert.match(old, /2 小時前的資料/);
  assert.match(pageHtml({ ...forecast, at: now - 2 * 3_600_000 }, { ...page, error: 'x' }, { now }), /無法更新/);
});

test('the advice in English: the proxy sentences turn over, the unreadable drop', async () => {
  const { adviceEn } = await import('../public/lib/advice-en.mjs');
  assert.equal(adviceEn('15時 60% 會下雨'), 'Rain 60% at 15:00');
  assert.equal(adviceEn('10–14時 UV 7 高'), 'UV 7 high, 10–14h');
  assert.equal(adviceEn('早上 40%，傍晚乾爽'), 'AM 40%, PM dry');
  assert.equal(adviceEn('週六較好，28°'), 'Sat is better, 28°');
  assert.equal(adviceEn('今晚 27°，開除濕'), 'Tonight 27°, dehumidifier on');
  assert.equal(adviceEn('Bring one, 15:00 60%'), 'Bring one, 15:00 60%');
  assert.equal(adviceEn('一句沒見過的話'), null);
});

test('the rain watch follows a pin that runs past midnight: its evening and its next morning, inside 07–21', () => {
  const night = cleanPin({ id: 'pnight', name: '夜班', lat: 24.8, lon: 120.97, days: [1, 2, 3, 4, 5], from: '18:00', to: '09:00' });
  const here = { lat: 22.6, lon: 120.3 };
  // Wednesday 2026-10-07: 07–09 is Tuesday's shift ending, 18–21 is this evening's start.
  const rain = planNotices({ pins: [night], now: tpe('2026-10-07T00:30:00'), days: 1, briefOn: false, here }).filter(x => x.kind === 'rain');
  const mine = rain.filter(x => x.tag.includes(':pnight')).map(x => [x.at, x.until]);
  assert.deepEqual(mine, [[tpe('2026-10-07T07:00:00'), tpe('2026-10-07T09:00:00')], [tpe('2026-10-07T18:00:00'), tpe('2026-10-07T21:00:00')]]);
  const away = rain.filter(x => x.tag.endsWith(':here')).map(x => [x.at, x.until]);
  assert.deepEqual(away, [[tpe('2026-10-07T09:00:00'), tpe('2026-10-07T18:00:00')]]);
});

test('typhoon notices: one row a place, its name short, the day and hour of each', () => {
  const g = offGroups([
    { text: '尖石鄉玉峰國民小學:今天下午04:00起停止上班、停止上課', off: 'all' },
    { text: '尖石鄉玉峰國民小學:明天停止上班、停止上課', off: 'all' },
    { text: '五峰鄉桃山國民小學:明天停止上課', off: 'class' },
    { text: '綠島鄉:今天下午停止上班、停止上課', off: 'all' },
    { text: '明天停止上班、停止上課', off: 'all' }
  ]);
  assert.deepEqual(g.map(x => x.place), ['尖石鄉 玉峰國小', '五峰鄉 桃山國小', '綠島鄉', '']);
  assert.deepEqual(g[0].notes.map(n => [n.day, n.hour]), [['today', '16:00'], ['tomorrow', '']]);
  assert.equal(g[1].off, 'class');
  assert.equal(g[2].notes[0].when, '今天下午');
});

test('typhoon: once the county has decided, its row alone', () => {
  const f = { at: NOW, tz: 'Asia/Taipei', place: { county: '新竹縣' }, dayOff: { name: '薔琵', date: dateOf(NOW + 24 * H, 'Asia/Taipei'), official: { at: NOW, lines: [{ text: '明天停止上班、停止上課', off: 'all' }, { text: '尖石鄉玉峰國民小學:今天下午04:00起停止上班、停止上課', off: 'all' }] } } };
  const html = dayOffSec(f, NOW);
  assert.match(html, /新竹縣/);
  assert.doesNotMatch(html, /玉峰/);
});

test('a weekday school pin is off on a typhoon 停課 day there', async () => {
  const { keepDayOff } = await import('#kit/dayoff.mjs');
  const { useHolidays, pinActiveAt } = await import('../public/lib/pins.mjs');
  const { dayOffOn } = await import('#kit/dayoff.mjs');
  useHolidays((date, pin) => Boolean(pin && dayOffOn(date, { county: pin.county, town: pin.town }, /校/.test(pin.name) ? 'class' : 'work')));
  const pin = { id: 'pschool', name: '學校', lat: 24.8, lon: 121, county: '新竹縣', town: '竹東鎮', days: [1, 2, 3, 4, 5], from: '07:00', to: '17:00' };
  const fri10 = Date.parse('2026-10-23T10:00:00+08:00');
  assert.equal(pinActiveAt(pin, fri10), true);
  keepDayOff({ county: '新竹縣', town: '竹東鎮' }, { '2026-10-23': { work: { off: true, from: null }, class: { off: true, from: null } } });
  assert.equal(pinActiveAt(pin, fri10), false);
  useHolidays(() => false);
});

test('typhoon notices: when each was announced, yesterday said so, unknown left out', () => {
  const now = Date.parse('2026-10-23T13:00:00+08:00');
  const f = { at: now, tz: 'Asia/Taipei', place: { county: '新竹縣' }, dayOff: { name: '薔琵', date: '2026-10-27', chance: 12, why: {}, local: { lines: [{ text: '今天停止上班、停止上課', off: 'all', at: Date.parse('2026-10-22T19:11:00+08:00') }, { text: '綠島鄉:今天停止上班、停止上課', off: 'all', at: null }] } } };
  const html = dayOffSec(f, now);
  assert.match(html, /週二停班停課機率/);
  assert.match(html, /昨天 19:11 公布/);
  assert.doesNotMatch(html, /綠島鄉[^<]*<\/span><small[^>]*>[^<]*公布/);
});

test('typhoon: a chance next to nothing (the storm gone by then) is not shown', () => {
  const now = Date.parse('2026-10-23T13:00:00+08:00');
  const f = { at: now, tz: 'Asia/Taipei', place: { county: '新竹縣' }, dayOff: { name: '薔琵', date: '2026-10-27', chance: 1, why: {} } };
  assert.equal(dayOffSec(f, now), '');
  const told = dayOffSec({ ...f, dayOff: { ...f.dayOff, local: { lines: [{ text: '今天停止上班、停止上課', off: 'all', at: null }] } } }, now);
  assert.doesNotMatch(told, /機率/);
  assert.match(told, /新竹縣/);
});

test('today\'s sheet late in the evening still has its graph (Jay 2026-11-01)', () => {
  const late = tpe('2026-10-02T21:10:00');
  const f = { ...forecast, hours: hours.filter(h => h.t >= tpe('2026-10-02T21:00:00')) };
  // Nothing kept: the three hours left run on into tomorrow morning, to 06:00.
  const run = sheetHours(f, '2026-10-02', late);
  assert.equal(run.length, 3 + 7);
  assert.equal(clock(run[run.length - 1].t), '06:00');
  const html = daySheet(f, '2026-10-02', { now: late });
  assert.match(html, /ch-daytemp/);
  assert.doesNotMatch(html, /沒有逐時預報/);
  assert.match(html, />明天</, 'midnight says so');
  // The day's earlier hours kept: the whole day, the past faded, now marked.
  const morning = { ...forecast, hours: hours.map(h => ({ ...h, t: h.t - 19 * H })) };
  const kept = keepPast(morning, f, late);
  assert.equal(kept.past.length, 21, '00:00–20:00');
  assert.equal(sheetHours(kept, '2026-10-02', late).length, 24);
  const full = daySheet(kept, '2026-10-02', { now: late });
  assert.match(full, /ch-past/);
  assert.match(full, /ch-strong"[^>]*>現在</);
  assert.doesNotMatch(full, />明天</);
  // Another day's sheet never takes today's kept hours, nor the next morning.
  assert.equal(sheetHours(kept, '2026-10-03', late).length, 24);
  // Yesterday's kept hours are dropped the next day.
  assert.equal(keepPast(kept, { ...f, hours: f.hours.filter(h => h.t >= tpe('2026-10-03T08:00:00')) }, tpe('2026-10-03T08:10:00')).past.length, 8, 'only 10/3 00:00–07:00');
});

test("a dry day: the rain reading is one line saying when rain comes next, never an empty track; after dark the sun's is tomorrow's peak (Jay 2026-11-03)", async () => {
  const { placesHtml } = await import('../public/lib/pages.mjs');
  const page = { key: 'here', pin: null, place: { county: '臺北市', town: '信義區' } };
  const reading = (f, metric) => pageHtml(f, page, { now: NOW }).split(`data-metric="${metric}"`)[1].split('</button>')[0];
  const dry = { ...forecast, hours: forecast.hours.map(h => ({ ...h, pop: 10 })), days: forecast.days.map(d => ({ ...d, pop: 10 })) };
  assert.match(pageHtml(dry, page, { now: NOW }), /class="ot-g k-rain is-words /);
  // Never a claim past three days (Jay 2026-11-03: a ten-day dry spell is a guess).
  assert.match(reading(dry, 'rain'), /class="ot-g-v">三天內不太會下雨</);
  assert.doesNotMatch(pageHtml(dry, page, { now: NOW }), /10 天都不太會下雨/);
  // Rain the day after tomorrow, past the hours there are: that day named, with its chance.
  const later = { ...dry, hours: dry.hours.filter(h => h.t < NOW + 26 * H), days: dry.days.map((d, i) => (i === 2 ? { ...d, pop: 60 } : d)) };
  assert.match(reading(later, 'rain'), new RegExp(`${dayLabel(later.days[2].date, NOW)}可能下雨<small>60%</small>`));
  // The same with every hour there: the hours end early on that day, its afternoon's rain still counts.
  assert.match(reading({ ...dry, days: later.days }, 'rain'), new RegExp(`${dayLabel(later.days[2].date, NOW)}可能下雨<small>60%</small>`));
  // Rain further out isn't named on the reading (the ten days show its chance).
  const far = { ...later, days: dry.days.map((d, i) => (i === 5 ? { ...d, pop: 60 } : d)) };
  assert.match(reading(far, 'rain'), /class="ot-g-v">三天內不太會下雨</);
  // Rain within the day: its chance now, and when it comes.
  assert.match(reading(forecast, 'rain'), /class="ot-g-v">\d+<small>%<[^]*ot-g-sub">[^<]*\d+時[^<]*\d+%/);
  assert.doesNotMatch(pageHtml(forecast, page, { now: NOW }), /k-rain is-words/);
  // In the evening the sun's reading is tomorrow's peak, never a 0 on an empty track.
  assert.match(reading(forecast, 'uv'), /明天\s\d+時最高/);
  assert.doesNotMatch(reading(forecast, 'uv'), /class="ot-g-v">0</);
  // 地點: a place with rain coming says when and how likely; a dry one only its sky.
  const row = f => placesHtml([{ key: 'here', title: '家', color: 'blue', glyph: '', f, temp: 25 }], { brief: '06:30', now: NOW }).match(/wx-prow[^]*?<small>([^]*?)<\/small>/)[1];
  assert.doesNotMatch(row(dry), /%/);
  assert.match(row(forecast), /\d+時.*\d+%/);
});

test('測試工具: no switch draws the forecast as kept; each switch only a copy', async () => {
  const { testForecast } = await import('../public/lib/testing.mjs');
  const { forecast, NOW } = await import('./fixture.mjs');
  const { dayOffSec } = await import('../public/lib/cards.mjs');
  const { rainSoon } = await import('../public/lib/soon.mjs');
  delete globalThis.ORBIT_TEST;
  assert.equal(testForecast(forecast, {}, NOW), forecast, 'no switch: the same object');
  const before = JSON.stringify(forecast);
  try {
    globalThis.ORBIT_TEST = { flags: { typhoon: 'official', radar: 'soon', airBad: true, extreme: 'heat' } };
    const g = testForecast(forecast, {}, NOW);
    assert.match(dayOffSec(g, NOW), /停班停課|Closed/);
    assert.equal(rainSoon(g, NOW)?.kind, 'start');
    assert.equal(g.air.aqi, 168);
    assert.ok(g.advice.some(a => a.kind === 'heat') && g.advice.some(a => a.kind === 'mask'));
    assert.equal(JSON.stringify(forecast), before, 'the kept forecast untouched');
  } finally {
    delete globalThis.ORBIT_TEST;
  }
});

test('an exact spot by address or landmark: the family place search, near the phone to ~1 km, one session', async () => {
  // (Jay 11-20: a place could only be a township's point or where the phone stood.)
  const urls = [];
  const fetchFn = async url => (urls.push(url), new Response(JSON.stringify({ items: [{ id: 'a1', name: '竹北高中', sub: '新竹縣竹北市', lat: 24.83, lon: 121.01 }, { id: 'b2', name: '光復路二段101號', sub: '新竹市東區' }, { id: '', name: 'x' }, { id: 'c3' }] })));
  const got = await searchSpots('竹北高中', { lat: 24.83891, lon: 121.00712 }, 'sess1234', 'T', fetchFn);
  assert.deepEqual(got.map(s => s.id), ['a1', 'b2']);
  const u = new URL(urls[0]);
  assert.equal(u.pathname.endsWith('/transit/search'), true);
  assert.equal(u.searchParams.get('q'), '竹北高中');
  assert.equal(u.searchParams.get('lat'), '24.84');
  assert.equal(u.searchParams.get('lon'), '121.01');
  assert.equal(u.searchParams.get('s'), 'sess1234');
  assert.equal(u.searchParams.get('qt'), 'T');
  assert.equal(new URL((await searchSpots('光復路', null, 's', 'T', fetchFn), urls[1])).searchParams.has('lat'), false, 'no position: none sent');
  await spotAt('b2', 'sess1234', 'T', async url => (urls.push(url), new Response('{"lat":24.79,"lon":120.99}')));
  const p = new URL(urls[2]);
  assert.equal(p.pathname.endsWith('/transit/place'), true);
  assert.equal(p.searchParams.get('id'), 'b2');
  assert.equal(p.searchParams.get('s'), 'sess1234');
  assert.deepEqual(await searchSpots('x', null, 's', 'T', async () => new Response('{"code":"CAP_REACHED"}')), []);
});

test('目前位置 or 我的行程: whether you\'re in the radar square of where 我的行程 has you now (Jay 11-20: 「the same rain radar tile」, not 1 km)', () => {
  const home = { id: 'ph', lat: 24.8270, lon: 121.0123, home: true, days: [] };
  // School ~3 km off, weekdays 07:00–17:00; a Monday at 10:00 and at 20:00 (Taiwan).
  const school = { id: 'ps', lat: 24.8520, lon: 121.0123, days: [1, 2, 3, 4, 5], from: '07:00', to: '17:00' };
  const pins = [home, school];
  const mon10 = Date.parse('2026-11-23T10:00:00+08:00');
  const mon20 = Date.parse('2026-11-23T20:00:00+08:00');
  const atSchool = { lat: 24.8521, lon: 121.0124 };
  const atHome = { lat: 24.8271, lon: 121.0122 };
  assert.equal(offPlan(atSchool, pins, mon10), false, 'at school in school hours: 我的行程');
  assert.equal(offPlan(atHome, pins, mon10), true, 'home in school hours: 目前位置');
  assert.equal(offPlan(atHome, pins, mon20), false, 'home in the evening: 我的行程');
  // Home sits in its square; the square beside is the radar's next reading, however near.
  const next = { lat: home.lat + 0.0125, lon: home.lon };
  assert.equal(offPlan(next, pins, mon20), true, 'the next square north: 目前位置');
  assert.equal(sameSquare(home, next), false);
  assert.equal(offPlan(null, pins, mon20), false, 'no position yet: 我的行程');
  assert.equal(offPlan(atHome, [school], mon20), true, 'no place has you then: 目前位置');
});

test('an exact spot says its county and township under its name (Jay 11-20: 台北101購物中心 said only 臺北市)', () => {
  const place = { county: '臺北市', town: '信義區' };
  assert.equal(placeName({ look: true, name: '台北101購物中心', place }).sub, '臺北市 信義區');
  assert.equal(placeName({ pin: { name: '家', spot: '成功九街90號', days: [] }, place: { county: '新竹縣', town: '竹北市' } }).sub, '新竹縣 竹北市');
  // A township looked up keeps its county alone: the title is the township.
  assert.equal(placeName({ look: true, name: '', place }).sub, '臺北市');
});
