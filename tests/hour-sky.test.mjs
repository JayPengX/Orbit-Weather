// A day's sheet: the hero's moving layer follows the hour under a finger
// (Jay 2026-12-28: rain kept falling behind a dry 08:00 陰, 降雨 10%, 0 mm).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { forecast } from './fixture.mjs';
import { daySheet, hourSky, fxTo, hourRead } from '../public/lib/cards.mjs';

const rainyDay = { ...forecast, days: forecast.days.map((d, i) => (i === 1 ? { ...d, day: { condition: { code: 'LIGHT_RAIN', text: '小雨' }, pop: 70 } } : d)) };
const layer = html => /<div class="wx-fx ([^"]*)" data-sky="([^"]*)"/.exec(html);

test('the moving layer names its own sky, so one hour can be laid over the day', () => {
  const html = daySheet(rainyDay, rainyDay.days[1].date, { now: Date.parse('2026-10-02T19:46:00+08:00') });
  const [, cls, sky] = layer(html);
  assert.equal(cls, 'sky-rain sky-day');
  assert.equal(sky, cls);
  assert.equal((html.match(/class="wx-fx /g) || []).length, 1, 'one layer at first');
});

test('an hour’s sky is the word it reads: rain only for a rainy hour, never a chance alone', () => {
  const dry = { t: 0, condition: { code: 'CLOUDY', text: '陰' }, pop: 10, mm: 0, day: true };
  assert.equal(hourSky(dry), 'sky-cloud sky-day');
  assert.match(hourRead(dry, 'Asia/Taipei'), /陰/);
  // (A 40% chance with a dry sky is still no rain falling.)
  assert.equal(hourSky({ ...dry, pop: 40 }), 'sky-cloud sky-day');
  assert.equal(hourSky({ ...dry, condition: { code: 'LIGHT_RAIN', text: '小雨' }, pop: 70, mm: 1.2 }), 'sky-rain sky-day');
  assert.equal(hourSky({ ...dry, condition: { code: 'THUNDERSTORM', text: '雷陣雨' } }), 'sky-storm sky-day');
  assert.equal(hourSky({ ...dry, condition: { code: 'CLEAR', text: '晴' }, day: false }), 'sky-clear sky-night');
  assert.equal(hourSky({ ...dry, condition: { code: 'PARTLY_CLOUDY', text: '多雲' } }), 'sky-part sky-day');
});

// Just enough of a page for fxTo: a card holding layers, a template that reads one.
function page(firstSky) {
  const made = sky => {
    const el = {
      dataset: { sky },
      cls: new Set(['wx-fx', ...sky.split(' ')]),
      classList: { add: c => el.cls.add(c), remove: c => el.cls.delete(c), contains: c => el.cls.has(c) },
      after: n => card.kids.splice(card.kids.indexOf(el) + 1, 0, n),
      remove: () => card.kids.splice(card.kids.indexOf(el), 1)
    };
    return el;
  };
  const card = { kids: [made(firstSky)], querySelectorAll: () => [...card.kids], prepend: n => card.kids.unshift(n) };
  const doc = {
    createElement: () => {
      const t = { content: {} };
      Object.defineProperty(t, 'innerHTML', { set: html => (t.content.firstElementChild = made(layer(html)[2])) });
      return t;
    }
  };
  return { card, doc };
}

test('scrubbing to a dry hour fades the rain out for that hour’s sky, and back on release', async () => {
  const { card, doc } = page('sky-rain sky-day');
  fxTo(card, hourSky({ condition: { code: 'CLOUDY', text: '陰' }, day: true }), doc);
  assert.deepEqual(card.kids.map(k => [k.dataset.sky, k.classList.contains('is-out')]), [['sky-rain sky-day', true], ['sky-cloud sky-day', false]]);
  // Another dry hour of the same sky changes nothing (no restart while the finger moves).
  fxTo(card, 'sky-cloud sky-day', doc);
  assert.equal(card.kids.length, 2);
  await new Promise(r => setTimeout(r, 500));
  assert.deepEqual(card.kids.map(k => k.dataset.sky), ['sky-cloud sky-day'], 'the rain is gone');
  assert.ok(!card.kids[0].classList.contains('is-in'), 'the new sky has faded in');
  fxTo(card, 'sky-rain sky-day', doc);
  await new Promise(r => setTimeout(r, 500));
  assert.deepEqual(card.kids.map(k => k.dataset.sky), ['sky-rain sky-day'], 'the day’s rain again on release');
});

test('the sheet’s scrub moves the sky with the hour and puts the day’s back on release', () => {
  const app = readFileSync(new URL('../public/app.mjs', import.meta.url), 'utf8');
  const scrub = app.slice(app.indexOf('function armScrub'), app.indexOf('// ---- Taps'));
  assert.match(scrub, /fxTo\(card, hourSky\(hours\[i\]\)\)/);
  assert.match(scrub, /fxTo\(card, daySky\)/);
});

test('the layer is drawn by its own sky, fades between skies, and holds still with reduced motion', () => {
  const css = readFileSync(new URL('../public/weather.css', import.meta.url), 'utf8');
  assert.ok(!/\.sky-[\w.-]*\s+\.wx-fx/.test(css), 'no rule reads the card’s sky for the layer');
  assert.match(css, /\.wx-fx\.sky-rain i/);
  assert.match(css, /\.wx-fx\.is-out\s*\{\s*opacity: 0;/);
  const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
  assert.match(reduced.slice(0, 300), /\.wx-fx\s*\{\s*transition: none;/);
});
