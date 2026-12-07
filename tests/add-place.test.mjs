import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Jay 2026-12-07: "People with fresh account don't seem to have option to add 行程 or place?
// (You know you probably do it by searching but too not obvious)".
const pages = readFileSync(new URL('../public/lib/pages.mjs', import.meta.url), 'utf8');
const app = readFileSync(new URL('../public/app.mjs', import.meta.url), 'utf8');

test('地點 has 加入地點 at the list’s end, saying what a place is for while there is none', () => {
  assert.match(pages, /class="q-ritem chevron wx-place-row wx-add" type="button" data-act="find"/);
  assert.match(pages, /\$\{pins \? '' : `<small>\$\{W\('家、學校或公司，設好時間就有「我的行程」'/);
  assert.match(pages, /\$\{rows\.map\(row\)\.join\(''\)\}\$\{add\}<\/div>/);
});

test('a place just added offers 設定時間 (its times make 我的行程)', () => {
  assert.match(app, /action: \{ label: W\('設定時間', 'Set times'\), onTap: \(\) => pinSheet\(/);
});
