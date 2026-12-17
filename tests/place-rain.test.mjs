// 地點: a place's next hours of rain is one line, 現在 · the hours · its last hour (pages.mjs's
// .ot-pr). The reading tiles' rule put the hours on a third row of their own under the words.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';

let chromium = null;
try {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
} catch {}
const css = readFileSync(new URL('../public/weather.css', import.meta.url), 'utf8');

test('a place’s rain strip sits on one line between 現在 and its last hour', async t => {
  if (!chromium || !existsSync(chromium.executablePath())) return t.skip('no Chromium here');
  const browser = await chromium.launch();
  try {
    const tab = await browser.newPage({ viewport: { width: 390, height: 400 } });
    const hours = Array.from({ length: 12 }, (_, i) => `<i style="--k:${i < 4 ? 0.6 : 0.2}"></i>`).join('');
    await tab.setContent(`<style>:root{--q-font:system-ui}${css}</style><div style="width:240px"><span class="ot-pr"><span class="ot-gr">${hours}<b></b></span><small>現在</small><small>2時</small></span></div>`);
    const got = await tab.evaluate(() => {
      const mid = el => { const r = el.getBoundingClientRect(); return { y: (r.top + r.bottom) / 2, l: r.left, r: r.right }; };
      const [now, last] = [...document.querySelectorAll('.ot-pr small')].map(mid);
      return { bar: mid(document.querySelector('.ot-pr .ot-gr')), now, last };
    });
    assert.ok(Math.abs(got.bar.y - got.now.y) < 4, `the hours on 現在's line (${got.bar.y} vs ${got.now.y})`);
    assert.ok(got.now.r <= got.bar.l && got.bar.r <= got.last.l, '現在, the hours, then the last hour');
  } finally {
    await browser.close();
  }
});
