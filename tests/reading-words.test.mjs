// A reading whose value is words (06:50 起 · 正在下 · 三天內不太會下雨) is set
// at the name's size, not in the big numerals of 20% or 168 (Jay 2026-12-14:
// the radar's "06:50 起" in the rain reading, "bad size").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { nowHtml } from '../public/lib/pages.mjs';
import { NOW, forecast } from './fixture.mjs';

let chromium = null;
try {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
} catch {}
const css = readFileSync(new URL('../public/weather.css', import.meta.url), 'utf8');
const page = { key: 'here', pin: null, place: { county: '臺北市', town: '信義區' } };
// The radar's shower 20 minutes off, or raining now (the 測試工具's radar switch's steps).
const radar = rate => ({ ...forecast, at: NOW - 60_000, radar: { at: NOW - 60_000, step: 5, rate } });
const soon = radar([0, 0, 0, 0, 1, 3, 6, 12, 4, ...Array(15).fill(0)]);
const now = radar([3, 4, 6, 8, 5, 2, ...Array(18).fill(0)]);
const dry = { ...forecast, hours: forecast.hours.map(h => ({ ...h, pop: 10 })), days: forecast.days.map(d => ({ ...d, pop: 10 })) };

test('a reading in words is the size of its name; numbers stay big', async t => {
  if (!chromium || !existsSync(chromium.executablePath())) return t.skip('no Chromium here');
  const browser = await chromium.launch();
  try {
    const tab = await browser.newPage({ viewport: { width: 390, height: 800 } });
    const sizes = async f => {
      await tab.setContent(`<style>:root{--q-font:system-ui}${css}</style><main style="padding:0 16px">${nowHtml(f, page, { now: NOW })}</main>`);
      return tab.evaluate(() =>
        Object.fromEntries([...document.querySelectorAll('.ot-g')].map(g => [g.className.match(/k-(\w+)/)[1], { v: g.querySelector('.ot-g-v').firstChild.textContent, size: getComputedStyle(g.querySelector('.ot-g-v')).fontSize, name: getComputedStyle(g.querySelector('.ot-g-name')).fontSize }]))
      );
    };
    for (const [f, words] of [[soon, /起$/], [now, /^正在下$/], [dry, /不太會下雨|可能下雨/]]) {
      const s = await sizes(f);
      assert.match(s.rain.v, words);
      assert.equal(s.rain.size, s.rain.name, `${s.rain.v}: ${s.rain.size}, its name ${s.rain.name}`);
      assert.notEqual(s.humidity.size, s.humidity.name, 'the humidity’s number stays big');
    }
  } finally {
    await browser.close();
  }
});
