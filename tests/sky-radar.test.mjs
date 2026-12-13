// The top line's word goes with the radar while it's fresh (Jay 2026-12-14, 竹北 05:45: 小雨 on
// top, the radar's card below saying the rain starts at 06:50; "decide by what you think is the
// best"). The radar sees what's over the place, to ~1.5 km; Google's word is a model of the area.
import test from 'node:test';
import assert from 'node:assert/strict';
import { nowHtml } from '../public/lib/pages.mjs';
import { NOW, forecast } from './fixture.mjs';

const page = { key: 'here', pin: null, place: { county: '新竹縣', town: '竹北市' } };
const sky = f => nowHtml(f, page, { now: NOW }).match(/<p class="ot-cond">([^<]*)</)[1];
const dry = Array(24).fill(0);
const at = (rate, ago = 60_000, condition = { code: 'LIGHT_RAIN', text: '小雨' }, cloud = 95) => ({
  ...forecast,
  at: NOW - 60_000,
  now: { ...forecast.now, condition, cloud },
  radar: { at: NOW - ago, step: 5, rate }
});

test('the top line: dry over the place by the radar says 陰 or 多雲, not Google’s 小雨', () => {
  // 05:45 that morning: nothing over 竹北 now, a drizzle coming in about an hour.
  assert.equal(sky(at([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.6, 1.1, 0, ...dry])), '陰');
  assert.equal(sky(at(dry, 60_000, { code: 'LIGHT_RAIN', text: '小雨' }, 40)), '多雲');
});

test('the top line: rain over the place by the radar says how hard, whatever Google said', () => {
  assert.equal(sky(at([3, 3, 2, 0, ...dry], 60_000, { code: 'CLOUDY', text: '陰' })), '小雨');
  assert.equal(sky(at([0.6, 0.4, 0, ...dry], 60_000, { code: 'RAIN', text: '雨' })), '毛毛雨');
});

test('the top line keeps Google’s word: no radar, a radar too old to be now, a thunderstorm', () => {
  assert.equal(sky({ ...at(dry), radar: null }), '小雨');
  assert.equal(sky(at(dry, 3 * 3_600_000)), '小雨');
  assert.equal(sky(at(dry, 60_000, { code: 'THUNDERSTORM', text: '雷雨' })), '雷雨');
  assert.equal(sky(at(dry, 60_000, { code: 'CLEAR', text: '晴' })), '晴');
});
