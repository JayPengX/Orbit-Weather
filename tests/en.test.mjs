// The page in English (the reader's language, the kit's detectLang): run in
// a process of its own with a phone set to English, since the language is
// read once as the modules load.
import test from 'node:test';
import assert from 'node:assert/strict';

// Just enough of a browser for the kit to load: anything asked of the
// document answers something harmless.
const any = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k === 'then' ? undefined : k === 'length' ? 0 : k === Symbol.iterator ? function* () {} : any()), apply: () => any(), construct: () => any() });
globalThis.document = any();
globalThis.localStorage = { getItem: k => (k === 'orbit.lang' ? 'en' : null), setItem() {}, removeItem() {} };

const { en } = await import('#kit/lang.mjs');
const { nowHtml: skyPage } = await import('../public/lib/pages.mjs');
// 天氣: one page (the old 今天 and 預報 in one, Native).
const pageHtml = (f, page, opts) => skyPage(f, page, opts);
const { routeForecast } = await import('../public/lib/plan.mjs');
const { cleanPin } = await import('../public/lib/pins.mjs');
const { forecast, tpe, H } = await import('./fixture.mjs');

const home = cleanPin({ id: 'phome', name: '家', lat: 25.03, lon: 121.56, days: [], home: true });
const sch = cleanPin({ id: 'pschool', name: '學校', lat: 24.8, lon: 120.97, days: [1, 2, 3, 4, 5], from: '07:00', to: '17:00' });
const at10 = tpe('2026-10-05T10:00:00');
const shift = (base, wetAt) => ({ ...forecast, at: at10 - 60_000, hours: forecast.hours.map((h, i) => ({ ...h, t: tpe('2026-10-05T00:00:00') + i * H, temp: base + (i % 24 > 9 && i % 24 < 16 ? 6 : 0), pop: i === wetAt ? 70 : 10 })), days: forecast.days.map((d, i) => ({ ...d, date: `2026-10-${String(5 + i).padStart(2, '0')}` })) });

test('in English', () => assert.equal(en, true));

test('notices for wherever the phone is, in English: a district is "in", a place of the reader\'s own is "at"', async () => {
  // (The Worker puts the district's English name where {place} stands: "Rain soon at Xinyi" read wrong, 11-18.)
  const { planNotices } = await import('../public/lib/pins.mjs');
  const here = planNotices({ pins: [], here: { lat: 25.03, lon: 121.56 }, now: at10, days: 1 });
  assert.deepEqual([...new Set(here.map(i => i.title))].sort(), ['Rain soon in {place}', '{place} today']);
  const own = planNotices({ pins: [{ ...home, name: 'Home' }], now: at10, days: 1 });
  assert.deepEqual([...new Set(own.map(i => i.title))].sort(), ['Home today', 'Rain soon at Home']);
});

test("my route in English: its own sentence and tiles shown, a Chinese pin name and all (they're the reader's own words)", () => {
  const fc = { phome: shift(22, 30), pschool: shift(25, 15) };
  const f = routeForecast([home, sch], k => fc[k] || null, at10);
  assert.match(f.headline, /^In 學校; 17:00 to 家/);
  const html = pageHtml(f, { key: 'plan', plan: true, pin: sch, place: { town: '東區' } }, { now: at10 });
  assert.match(html, /<ol class="ot-day"[^>]*aria-label="Now 學校 [^"]*, 17:00 家 /, 'the route\'s stops, not hidden for their Chinese names');
  assert.match(html, /k-move[^]*?17:00 to 家/, 'the move to 家 kept');
  assert.match(html, /k-umbrella[^]*?Bring one, 15:00 70%/);
});

test("the proxy's advice in English; what can't be read is left out, never half Chinese", () => {
  const f = { ...forecast, advice: [
    { kind: 'umbrella', level: 'none', text: '帶傘：不太會下雨' },
    { kind: 'sleep', level: 'cold', text: '睡覺：今晚 -2°，蓋厚被' },
    { kind: 'temp', level: 'yes', text: '降溫：明早 -1°，低 6°' },
    { kind: 'sleep', level: 'none', text: '睡覺：今晚 20°，打開窗戶' },
    { kind: 'run', level: 'good', text: '跑步：明天 6–8時 18°' }
  ] };
  const html = pageHtml(f, { key: 'here', place: { town: '信義區' } }, { now: tpe('2026-10-02T08:00:00') });
  assert.match(html, /Unlikely today/);
  assert.match(html, /Tonight -2°, thick blanket/);
  assert.match(html, /Tomorrow morning -1°, 6° colder/);
  assert.match(html, /Tmrw 6–8h 18°/);
  assert.doesNotMatch(html, /打開窗戶|今晚/, 'an unknown phrase drops its tile');
  // The proxy's own sentence (Chinese) isn't shown in English; its numbers are.
  const page = pageHtml(forecast, { key: 'here', place: { town: '信義區' } }, { now: tpe('2026-10-02T19:46:00') });
  assert.doesNotMatch(page, /ot-say|wx-say/);
  assert.match(page, /<p class="ot-facts">[^]*<span>Feels 27°<\/span>/);
});

test('an old copy says "Not updated" and "3 h old", short enough to sit beside Today', async () => {
  const { staleText } = await import('../public/lib/format.mjs');
  assert.equal(staleText(0, 3 * 3_600_000), '3 h old');
});

test('the 10-day graphs label their days Today, then the weekdays (Today and Tomorrow cut to three letters read Tod, Tom)', async () => {
  const { daysCols } = await import('../public/lib/cards.mjs');
  const { NOW } = await import('./fixture.mjs');
  const labels = daysCols(forecast, NOW).map(c => c.label);
  assert.equal(labels[0], 'Today');
  assert.ok(!labels.some(l => /^(Tod|Tom)$/.test(l)), labels.join(' '));
  assert.match(labels[1], /^(Sun|Mon|Tue|Wed|Thu|Fri|Sat)$/);
});
