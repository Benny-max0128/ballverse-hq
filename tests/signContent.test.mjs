import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { getRoomSignContent } from '../src/scene/signContent.js';
import { BOSS_ROOM_ID, ROOMS } from '../src/scene/layout.js';
import { makeCompany } from './fixtures/makeCompany.mjs';

test('招牌文字完全取自資料：部門名、部門長與主色', () => {
  const data = makeCompany();
  data.departments[0].name = '改名後的部門';
  data.departments[0].leader = '新部門長';
  const content = getRoomSignContent(data);
  for (const department of data.departments) {
    const sign = content.get(department.id);
    assert.equal(sign.title, department.name);
    assert.equal(sign.subtitle, `部門長：${department.leader}`);
    assert.equal(sign.color, department.color);
  }
  assert.equal(content.get(data.departments[0].id).title, '改名後的部門');
});

test('老闆室招牌使用 company.owner，且每間房都有招牌', () => {
  const data = makeCompany();
  const content = getRoomSignContent(data);
  assert.equal(content.get(BOSS_ROOM_ID).subtitle, `老闆：${data.company.owner}`);
  for (const room of ROOMS) assert.ok(content.has(room.id), room.id);
});

test('正式資料的招牌與 company.json 一致', () => {
  const data = JSON.parse(readFileSync(new URL('../public/company.json', import.meta.url), 'utf8'));
  const content = getRoomSignContent(data);
  for (const department of data.departments) {
    assert.equal(content.get(department.id).title, department.name);
    assert.ok(content.get(department.id).subtitle.endsWith(department.leader));
  }
  assert.ok(content.get(BOSS_ROOM_ID).subtitle.endsWith(data.company.owner));
});
