// A place once set to 跟著課表 (Orbit Class's hours in 我的行程, cut 2026-11-24 with the
// thin cross-app features): kept as the school, on weekdays by its own hours.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanPin, pinActiveAt, pinRole, scheduleText } from '../public/lib/pins.mjs';

test('a place once 跟著課表 is the school on weekdays, by its own hours', () => {
  const bare = cleanPin({ id: 'pschool', name: '竹北高中', lat: 24.8, lon: 121, days: [], from: '07:30', to: '16:30', cls: true });
  assert.deepEqual(bare.days, [1, 2, 3, 4, 5], 'no days of its own: the weekdays');
  assert.equal(pinRole(bare), 'school');
  // Tuesday 2026-11-10, 10:00 and 18:00 Taiwan.
  assert.equal(pinActiveAt(bare, Date.parse('2026-11-10T10:00:00+08:00')), true);
  assert.equal(pinActiveAt(bare, Date.parse('2026-11-10T18:00:00+08:00')), false);
  assert.match(scheduleText(bare), /週一至週五|Mon–Fri/);
  const own = cleanPin({ ...bare, days: [1, 3] });
  assert.deepEqual(own.days, [1, 3], 'its own days kept');
  assert.deepEqual(cleanPin({ ...bare, cls: undefined, days: [] }).days, [], 'a place never 跟著課表 is left as it was');
});
