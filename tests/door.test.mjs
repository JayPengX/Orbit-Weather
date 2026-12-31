// What an AI app is told (../ask.mjs): the app's own forecast, 我的行程 and day off, in words.
import test from 'node:test';
import assert from 'node:assert/strict';
import { forecast as FC, NOW } from './fixture.mjs';

Date.now = () => NOW;
const towns = [['臺北市', '信義區', 25.03, 121.57], ['新竹縣', '竹北市', 24.83, 121.01], ['新竹縣', '尖石鄉', 24.7, 121.2], ['臺南市', '善化區', 23.1, 120.3], ['臺南市', '安平區', 23, 120.16]];
let radar = null;
let off = {};
let down = false;
const asked = [];
globalThis.fetch = async url => {
  const u = new URL(url);
  asked.push(u.pathname + u.search);
  const send = v => new Response(JSON.stringify(v));
  if (u.pathname.endsWith('/weather/places')) return send(towns);
  if (down) return new Response('{}', { status: 502 });
  if (u.pathname.endsWith('/weather/dayoff')) return send({ at: NOW, place: { county: '臺北市' }, days: off });
  if (u.pathname.endsWith('/transit/search')) return send({ items: u.searchParams.get('q') === '示範公園' ? [{ id: 'x', name: '示範公園', sub: '臺北市信義區' }] : [] });
  if (u.pathname.endsWith('/transit/place')) return send({ lat: 25.03, lon: 121.57 });
  const cold = Number(u.searchParams.get('lat')) < 24.9;
  return send({ ...FC, ...(cold ? { hours: FC.hours.map(h => ({ ...h, temp: 10 })), place: { county: '新竹縣', town: '竹北市' } } : {}), ...(radar ? { radar } : {}) });
};
const { default: ask } = await import('../ask.mjs');

test('a place by its township, its county in either language, an address, or nothing found', async () => {
  assert.equal((await ask.forecast({ place: '台北市信義區' })).for, '臺北市信義區');
  assert.equal((await ask.forecast({ place: '竹北' })).for, '新竹縣竹北市');
  asked.length = 0;
  assert.equal((await ask.forecast({ place: 'Tainan' })).for, '臺南市');
  assert.ok(asked.some(a => a.includes('lat=23.0000&lon=120.1600')), 'the county’s seat, not its first township');
  assert.equal((await ask.forecast({ place: '示範公園' })).address, '臺北市信義區');
  await assert.rejects(ask.forecast({ place: '不存在' }), e => e.say && /No place in Taiwan/.test(e.message));
});

test('the forecast: now, the rain the radar sees, warnings, hours and ten days', async () => {
  radar = { at: NOW - 10 * 60_000, step: 5, rate: [0, 0, 0, 0, 0, 0, 5, 5, 5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
  const f = await ask.forecast({ place: '信義區' });
  assert.match(f.rainNext2h, /中雨.*鞋子/);
  radar = { ...radar, rate: radar.rate.map(() => 0) };
  assert.match((await ask.forecast({ place: '信義區' })).rainNext2h, /沒有雨/);
  radar = null;
  assert.equal(f.days.length, 10);
  assert.equal(f.hours.length, 24);
  assert.deepEqual([f.alerts[0].title, f.now.temp], ['大雨特報', 27.7]);
  assert.match(f.now.wind, / 2 級|級/);
});

test('one day in full; a day outside the forecast is said', async () => {
  const d = await ask.forecast({ place: '信義區', date: '2026-10-04' });
  assert.equal(d.day.weekday, '週日');
  assert.equal(d.hours.length, 24);
  assert.equal(d.day.sunrise, '05:46');
  await assert.rejects(ask.forecast({ place: '信義區', date: '2027-10-04' }), /outside it/);
});

test('我的行程: each hour from where the places’ hours have the person', async () => {
  const pins = [{ name: '家', lat: 25.03, lon: 121.57, home: true }, { name: '示範高中', lat: 24.83, lon: 121.01, days: [1, 2, 3, 4, 5], from: '07:30', to: '17:00' }];
  const p = await ask.plan({ pins, date: '2026-10-05' });
  assert.deepEqual(p.route.map(r => [r.at, r.from]), [['家', '00:00'], ['示範高中', '07:30'], ['家', '17:00']]);
  assert.deepEqual([p.route[1].low, p.route[1].high], [10, 10]);
  await assert.rejects(ask.plan({ pins: [] }), e => e.say && /我的行程/.test(e.message));
});

test('停班停課: the government’s words; none announced; none read is never “as usual”', async () => {
  assert.match((await ask.dayoff({ place: '信義區' })).note, /as usual/);
  off = { '2026-10-03': { work: { off: true, from: null }, class: { off: true, from: '12:00' }, text: '明天停止上班、停止上課。' } };
  const d = await ask.dayoff({ place: '信義區' });
  assert.deepEqual([d.days[0].work, d.days[0].school], ['停班', '停課（12:00 起）']);
  off = {};
  down = true;
  await assert.rejects(ask.dayoff({ place: '信義區' }), e => e.say === true);
  down = false;
});
