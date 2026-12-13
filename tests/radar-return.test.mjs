// Back in the app, the radar is asked again and drawn (Jay 2026-12-14: "radar is accurate, it just
// doesn't update when I came back": a copy under 15 minutes old was kept, its radar with it, and a
// new answer with the same forecast but a newer radar wasn't drawn).
import test from 'node:test';
import assert from 'node:assert/strict';
import { isFresh, forecastSig, RADAR_MS, FRESH_MS, RECHECK_MS } from '../public/lib/api.mjs';

const NOW = Date.parse('2026-12-14T06:50:00+08:00');
const radar = at => ({ at, step: 5, rate: [0, 0.6, 1.1] });

test('a copy with the radar is asked again once the radar is minutes old; one without keeps 15', () => {
  const got = NOW - RADAR_MS;
  assert.equal(isFresh({ at: got, f: { at: got, radar: radar(got) } }, NOW), false, 'asked again');
  assert.equal(isFresh({ at: got, f: { at: got } }, NOW), true, 'no radar: the forecast is still fresh');
  assert.equal(isFresh({ at: NOW - 60_000, f: { at: NOW - 60_000, radar: radar(NOW - 60_000) } }, NOW), true);
  assert.ok(RADAR_MS > RECHECK_MS && RADAR_MS < FRESH_MS);
});

test('the same forecast with a newer radar is drawn again', () => {
  const f = { at: NOW - 10 * 60_000, radar: radar(NOW - 10 * 60_000) };
  assert.notEqual(forecastSig(f), forecastSig({ ...f, radar: radar(NOW) }));
  assert.equal(forecastSig(f), forecastSig({ ...f }));
});
