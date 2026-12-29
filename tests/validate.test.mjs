import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { isCalendarDate, validateCompany } from '../src/data/validateCompany.js';
import { makeCompany } from './fixtures/makeCompany.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));

test('正式 company.json 通過檢查', async () => {
  const data = JSON.parse(await readFile(path.join(root, 'public/company.json'), 'utf8'));
  assert.deepEqual(validateCompany(data), []);
});

const validCases = {
  完整資料: () => {},
  所有部門都沒有任務: (d) => d.departments.forEach((x) => (x.tasks = [])),
  沒有比賽日與比賽: (d) => {
    d.gameDays = [];
    d.games = [];
  },
  閏年二月二十九日: (d) => (d.departments[0].tasks[0].updated = '2028-02-29'),
  '延長賽與 HTTPS 連結': (d) =>
    Object.assign(d.games[0], { status: 'live', quarter: 6, liveUrl: 'https://example.com/live' }),
};

for (const [name, change] of Object.entries(validCases)) {
  test(`合法：${name}`, () => {
    const data = makeCompany();
    change(data);
    assert.deepEqual(validateCompany(data), []);
  });
}

// [名稱, 修改方式, 預期出錯的欄位位置, 預期部門 ID]
const invalidCases = [
  ['版本錯誤', (d) => (d.schemaVersion = 2), 'schemaVersion'],
  ['缺少公司欄位', (d) => delete d.company.manager, 'company.manager'],
  ['缺少 games', (d) => delete d.games, 'games'],
  ['缺少部門', (d) => d.departments.pop(), 'departments'],
  ['部門 ID 不在清單', (d) => (d.departments[0].id = 'boss'), 'departments[0].id', 'boss'],
  ['部門 ID 重複', (d) => (d.departments[1].id = 'data'), 'departments[1].id', 'data'],
  ['部門不是物件', (d) => (d.departments[0] = null), 'departments[0]'],
  ['色碼錯誤', (d) => (d.departments[2].color = 'red'), 'departments[2].color', 'design'],
  ['空白文字', (d) => (d.departments[0].leader = '  '), 'departments[0].leader', 'data'],
  ['tasks 不是陣列', (d) => (d.departments[0].tasks = {}), 'departments[0].tasks', 'data'],
  ['日期不存在', (d) => (d.departments[3].tasks[0].updated = '2026-02-30'), 'departments[3].tasks[0].updated', 'video'],
  ['日期格式錯誤', (d) => (d.departments[3].tasks[0].updated = '2026/12/29'), 'departments[3].tasks[0].updated', 'video'],
  ['任務狀態錯誤', (d) => (d.departments[4].tasks[0].status = 'finished'), 'departments[4].tasks[0].status', 'social'],
  ['任務 ID 跨部門重複', (d) => (d.departments[1].tasks[0].id = 'data-task-001'), 'departments[1].tasks[0].id', 'schedule'],
  ['測驗 ID 跨部門重複', (d) => (d.departments[1].quiz[0].id = 'data-quiz-001'), 'departments[1].quiz[0].id', 'schedule'],
  ['答案索引超出範圍', (d) => (d.departments[0].quiz[1].answer = 3), 'departments[0].quiz[1].answer', 'data'],
  ['答案索引為負數', (d) => (d.departments[0].quiz[1].answer = -1), 'departments[0].quiz[1].answer', 'data'],
  ['答案索引不是整數', (d) => (d.departments[0].quiz[1].answer = 0.5), 'departments[0].quiz[1].answer', 'data'],
  ['答案索引是文字', (d) => (d.departments[0].quiz[1].answer = '0'), 'departments[0].quiz[1].answer', 'data'],
  ['選項太少', (d) => (d.departments[0].quiz[0].options = ['一']), 'departments[0].quiz[0].options', 'data'],
  ['題數不足', (d) => d.departments[0].quiz.pop(), 'departments[0].quiz', 'data'],
  ['比賽日日期錯誤', (d) => (d.gameDays = ['2026-13-01']), 'gameDays[0]'],
  ['比賽 ID 重複', (d) => d.games.push({ ...d.games[0] }), 'games[1].id'],
  ['比賽時間錯誤', (d) => (d.games[0].time = '24:00'), 'games[0].time'],
  ['比分為負數', (d) => (d.games[0].homeScore = -1), 'games[0].homeScore'],
  ['進行中但節次為 0', (d) => (d.games[0].status = 'live'), 'games[0].quarter'],
  ['比賽狀態錯誤', (d) => (d.games[0].status = 'done'), 'games[0].status'],
  ['連結不是 HTTPS', (d) => (d.games[0].liveUrl = 'http://example.com'), 'games[0].liveUrl'],
  ['連結為 javascript:', (d) => (d.games[0].liveUrl = 'javascript:alert(1)'), 'games[0].liveUrl'],
  ['契約外的欄位', (d) => (d.departments[0].note = '備註'), 'departments[0].note', 'data'],
  ['敏感欄位', (d) => (d.company.phone = '無'), 'company.phone'],
  ['內容含 Email', (d) => (d.departments[0].job = '聯絡 demo@example.com'), 'departments[0].job', 'data'],
  ['內容含手機號碼', (d) => (d.departments[0].tasks[0].title = '致電 0900-000-000'), 'departments[0].tasks[0].title', 'data'],
];

for (const [name, change, expectedPath, departmentId = null] of invalidCases) {
  test(`不合法：${name}`, () => {
    const data = makeCompany();
    change(data);
    const errors = validateCompany(data);
    assert.ok(
      errors.some((error) => error.path === expectedPath && error.departmentId === departmentId),
      `預期 ${expectedPath} 出錯，實際為 ${JSON.stringify(errors)}`,
    );
  });
}

test('最外層不是物件時回報錯誤而不是當掉', () => {
  for (const data of [null, [], 'text', 1]) assert.equal(validateCompany(data).length, 1);
});

test('日期檢查涵蓋平年二月與非文字', () => {
  assert.equal(isCalendarDate('2027-02-28'), true);
  assert.equal(isCalendarDate('2027-02-29'), false);
  assert.equal(isCalendarDate(20261229), false);
});

test('檢查指令：合法資料退出碼為 0，錯誤資料為 1 並指出欄位', async () => {
  const folder = await mkdtemp(path.join(tmpdir(), 'ballverse-'));
  const run = async (content) => {
    const file = path.join(folder, 'company.json');
    await writeFile(file, content);
    return spawnSync(process.execPath, [path.join(root, 'scripts/validate.mjs'), file], {
      encoding: 'utf8',
    });
  };
  try {
    assert.equal((await run(JSON.stringify(makeCompany()))).status, 0);

    const invalid = makeCompany();
    invalid.departments[0].tasks[0].updated = '2026-02-30';
    const failed = await run(JSON.stringify(invalid));
    assert.equal(failed.status, 1);
    assert.match(failed.stderr, /\[部門 data\] departments\[0\]\.tasks\[0\]\.updated/);

    const broken = await run('{ 壞掉的 JSON');
    assert.equal(broken.status, 1);
    assert.match(broken.stderr, /JSON 格式錯誤/);
  } finally {
    await rm(folder, { recursive: true });
  }
});
