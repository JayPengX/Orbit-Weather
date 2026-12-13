// The top line's word is the forecast's, never the radar's (Jay 2026-12-14: "radar is not
// reliable"; a day of the radar's word over Google's, put back). The radar has its own card.
import test from 'node:test';
import assert from 'node:assert/strict';
import { nowHtml } from '../public/lib/pages.mjs';
import { NOW, forecast } from './fixture.mjs';

const page = { key: 'here', pin: null, place: { county: '新竹縣', town: '竹北市' } };
const sky = f => nowHtml(f, page, { now: NOW }).match(/<p class="ot-cond">([^<]*)</)[1];
const dry = Array(24).fill(0);
const at = (rate, condition) => ({ ...forecast, at: NOW - 60_000, now: { ...forecast.now, condition, cloud: 95 }, radar: { at: NOW - 60_000, step: 5, rate } });

test("the top line keeps the forecast's word whatever the radar sees", () => {
  assert.equal(sky(at([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.6, 1.1, ...dry], { code: 'LIGHT_RAIN', text: '小雨' })), '小雨', 'dry by the radar: still 小雨');
  assert.equal(sky(at([3, 3, 2, ...dry], { code: 'CLOUDY', text: '陰' })), '陰', 'rain by the radar: still 陰');
});
