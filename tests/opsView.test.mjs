// 第 6B 階段：營運畫面的文字模型（門口卡片、進公司摘要、總覽白板、今日一件事）與跨日重算。
// 使用 tests/fixtures/stage6-demo.json（示範資料，「今天」＝2027-01-02）與 makeCompany 產生的示範公司；不碰正式資料。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { daysText, signalLabel } from '../src/data/ops.js';
import {
  GAME_DAY_TEXT,
  LEVEL_ORDER,
  STATUS_TEXT,
  boardModel,
  createOpsState,
  doorModel,
  gameDayModel,
  msIntoTaipeiDay,
  msUntilNextTaipeiDay,
  opsModel,
  reasonText,
  shortDate,
  summaryModel,
  todayModel,
} from '../src/data/opsView.js';
import { departmentSignal } from '../src/data/ops.js';
import { makeCompany } from './fixtures/makeCompany.mjs';

const readJson = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const demo = () => readJson('./fixtures/stage6-demo.json');
const TODAY = '2027-01-02';

function deepFreeze(value) {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

/** 示範公司：每個部門的任務由 tasksByDept 指定（沒有指定的部門沒有任務）。 */
function company(tasksByDept = {}) {
  const data = makeCompany();
  data.departments.forEach((department) => {
    department.tasks = (tasksByDept[department.id] ?? []).map((task, index) => ({
      id: `${department.id}-demo-${index + 1}`,
      title: `示範任務 ${department.id} ${index + 1}`,
      status: 'todo',
      updated: TODAY,
      where: '',
      ...task,
    }));
  });
  return data;
}

test('狀態一律顯示中文：待辦、進行中、已完成', () => {
  assert.deepEqual(STATUS_TEXT, { doing: '進行中', todo: '待辦', done: '已完成' });
});

test('天數文字：不顯示負天數；今天更新；N 天未更新', () => {
  assert.equal(daysText(-3), '更新日期在今天之後');
  assert.equal(daysText(-1), '更新日期在今天之後');
  assert.equal(daysText(0), '今天更新');
  assert.equal(daysText(1), '1 天未更新');
  assert.equal(daysText(15), '15 天未更新');
  for (let days = -400; days <= 400; days += 1) assert.doesNotMatch(daysText(days), /-\d/, `days=${days}`);
  assert.equal(signalLabel('green', -2), '● 正常｜更新日期在今天之後');
  assert.equal(shortDate('2027-01-02'), '1/2');
  assert.equal(shortDate('2026-12-31'), '12/31');
});

test('門口卡片：紅黃綠與沒有任務的部門（示範資料）', () => {
  const model = opsModel(demo(), TODAY);
  const data = model.doors.get('data');
  assert.equal(data.level, 'red');
  assert.equal(data.icon, '■');
  assert.equal(data.word, '久未更新');
  assert.equal(data.daysText, '15 天未更新');
  assert.equal(data.reason, '1 項任務超過 14 天未更新');
  assert.deepEqual(data.tasks.map((task) => [task.id, task.statusText, task.daysText]), [['data-task-001', '待辦', '15 天未更新']]);
  assert.equal(data.others, 1, '今天更新的那一項（綠）不是造成紅燈的任務');

  const schedule = model.doors.get('schedule');
  assert.equal(schedule.level, 'yellow');
  assert.equal(schedule.icon, '▲');
  assert.equal(schedule.reason, '2 項任務超過 7 天未更新');
  assert.deepEqual(schedule.tasks.map((task) => task.daysText), ['14 天未更新', '8 天未更新'], '天數多的在前');
  assert.deepEqual(schedule.tasks.map((task) => task.statusText), ['待辦', '進行中']);

  for (const id of ['design', 'video']) {
    const door = model.doors.get(id);
    assert.equal(door.level, 'green');
    assert.equal(door.days, null);
    assert.equal(door.daysText, '沒有未完成任務');
    assert.equal(door.reason, '沒有未完成任務');
    assert.deepEqual(door.tasks, []);
    assert.equal(door.openCount, 0, `${id}：已完成的任務不算`);
  }

  const social = model.doors.get('social');
  assert.equal(social.level, 'red');
  assert.equal(social.daysText, '23 天未更新');
  assert.deepEqual(social.tasks.map((task) => task.days), [23, 15]);
});

test('門口卡片：綠燈但有未完成任務時，原因是「都在 7 天內有更新」', () => {
  const data = company({ data: [{ updated: '2026-12-27' }, { updated: TODAY, status: 'doing' }] });
  const door = doorModel(departmentSignal(data.departments[0], TODAY, 0));
  assert.equal(door.level, 'green');
  assert.equal(door.daysText, '6 天未更新');
  assert.equal(reasonText(departmentSignal(data.departments[0], TODAY, 0)), '未完成任務都在 7 天內有更新');
  assert.equal(door.tasks.length, 2);
  assert.equal(door.others, 0);
});

test('進公司摘要：今天日期與紅黃綠部門數（由重到輕）', () => {
  const model = opsModel(demo(), TODAY);
  const summary = model.summary;
  assert.equal(summary.title, '今日營運 1/2｜部門燈號');
  assert.deepEqual(summary.counts, { red: 2, yellow: 1, green: 2 });
  assert.deepEqual(summary.chips.map((chip) => [chip.level, chip.icon, chip.word, chip.count]), [
    ['red', '■', '久未更新', 2],
    ['yellow', '▲', '注意', 1],
    ['green', '●', '正常', 2],
  ]);
  assert.equal(summary.text, '今日營運 1/2（台灣）：部門燈號 ■ 久未更新 2、▲ 注意 1、● 正常 2');
  assert.deepEqual(LEVEL_ORDER, ['red', 'yellow', 'green']);
  const allGreen = summaryModel(opsModel(company(), TODAY).signals);
  assert.deepEqual(allGreen.counts, { red: 0, yellow: 0, green: 5 });
});

test('總覽白板：所有未完成任務依天數由多到少，同天數依部門、任務順序（示範資料 7 項）', () => {
  const board = boardModel(demo(), TODAY);
  assert.equal(board.total, 7);
  assert.equal(board.empty, false);
  assert.deepEqual(board.rows.map((row) => row.id), [
    'social-task-002',
    'data-task-001',
    'social-task-001',
    'schedule-task-001',
    'schedule-task-003',
    'schedule-task-002',
    'data-task-002',
  ]);
  assert.deepEqual(board.counts, { red: 3, yellow: 2, green: 2 });
  assert.equal(board.maxDaysText, '23 天未更新');
  assert.ok(board.rows.every((row) => row.status !== 'done'), '已完成不列入');
  assert.ok(board.rows.every((row) => ['待辦', '進行中'].includes(row.statusText)));
  assert.match(board.sortNote, /由多到少/);
});

test('總覽白板：同分穩定排序（部門順序 → 任務順序），未來日期排在最後且不顯示負天數', () => {
  const data = company({
    schedule: [{ updated: '2026-12-20' }, { updated: '2027-01-05' }],
    data: [{ updated: '2026-12-20' }, { updated: '2026-12-20', status: 'doing' }],
  });
  const board = boardModel(data, TODAY);
  assert.deepEqual(board.rows.map((row) => row.id), ['data-demo-1', 'data-demo-2', 'schedule-demo-1', 'schedule-demo-2']);
  const future = board.rows.at(-1);
  assert.equal(future.days, -3);
  assert.equal(future.daysText, '更新日期在今天之後');
  assert.equal(future.level, 'green');
});

test('總覽白板：沒有未完成任務時是清楚的空狀態', () => {
  const board = boardModel(company({ data: [{ status: 'done', updated: '2026-01-01' }] }), TODAY);
  assert.equal(board.empty, true);
  assert.equal(board.total, 0);
  assert.deepEqual(board.counts, { red: 0, yellow: 0, green: 0 });
  assert.equal(board.maxDaysText, '');
});

test('今日一件事：紅優先、同級選最舊；附「為什麼是它」', () => {
  const today = todayModel(demo(), TODAY);
  assert.equal(today.empty, false);
  assert.equal(today.id, 'social-task-002');
  assert.equal(today.level, 'red');
  assert.equal(today.statusText, '進行中');
  assert.equal(today.daysText, '23 天未更新');
  assert.match(today.why, /久未更新/);
  assert.equal(today.tie, '');
});

test('今日一件事：同分（同燈號、同一天更新）依部門、任務順序取第一項，並說明同分', () => {
  const data = company({
    social: [{ updated: '2026-12-10' }],
    data: [{ updated: '2026-12-10', status: 'doing' }, { updated: '2026-12-10' }],
  });
  const today = todayModel(data, TODAY);
  assert.equal(today.id, 'data-demo-1');
  assert.equal(today.tie, '另有 2 項同一天更新，依部門、任務在資料檔的順序取第一項');
});

test('今日一件事：黃、綠的說明；沒有待辦時是完成狀態', () => {
  const yellow = todayModel(company({ design: [{ updated: '2026-12-24' }], data: [{ updated: TODAY }] }), TODAY);
  assert.equal(yellow.level, 'yellow');
  assert.equal(yellow.id, 'design-demo-1');
  assert.match(yellow.why, /沒有「久未更新」/);
  const green = todayModel(company({ video: [{ updated: '2026-12-30' }] }), TODAY);
  assert.equal(green.level, 'green');
  assert.match(green.why, /7 天內/);
  const none = todayModel(company({ data: [{ status: 'done' }] }), TODAY);
  assert.equal(none.empty, true);
  assert.match(none.message, /沒有未完成任務/);
});

test('同一天、同一份資料結果固定；不修改傳入的資料', () => {
  const data = deepFreeze(demo());
  const a = opsModel(data, TODAY);
  const b = opsModel(data, TODAY);
  assert.deepEqual(a.board, b.board);
  assert.deepEqual(a.today1, b.today1);
  assert.deepEqual([...a.doors], [...b.doors]);
  assert.deepEqual(a.summary, b.summary);
});

test('長文字：標題、位置很長時原樣保留（畫面負責換行），不截斷資料', () => {
  const long = '示範長標題'.repeat(40);
  const where = '示範位置/'.repeat(30);
  const data = company({ data: [{ title: long, where, updated: '2026-12-01' }] });
  const model = opsModel(data, TODAY);
  assert.equal(model.doors.get('data').tasks[0].title, long);
  assert.equal(model.board.rows[0].where, where);
  assert.equal(model.today1.title, long);
});

test('距離台灣下一個日曆日的毫秒數（用時區計算，不寫死時差）', () => {
  // 台灣 = UTC+8：UTC 15:59:59.500 是台灣 23:59:59.500
  assert.equal(msUntilNextTaipeiDay(new Date('2026-12-31T15:59:59.500Z')), 500);
  assert.equal(msUntilNextTaipeiDay(new Date('2026-12-31T16:00:00.000Z')), 86400000);
  assert.equal(msUntilNextTaipeiDay(new Date('2027-01-01T04:00:00.000Z')), 12 * 3600000);
  assert.equal(msUntilNextTaipeiDay(new Date('2027-02-28T15:30:00.000Z')), 30 * 60000);
});

test('跨日重算：同一天不重算；日期改變才通知，並排程下一個台灣午夜', () => {
  let date = '2027-01-01';
  let clock = new Date('2027-01-01T15:59:58.000Z'); // 台灣 23:59:58
  const timers = [];
  const state = createOpsState(company({ data: [{ updated: '2026-12-25' }] }), {
    today: () => date,
    now: () => clock,
    setTimer: (fn, ms) => {
      timers.push({ fn, ms });
      return timers.length;
    },
    clearTimer: () => {},
  });
  const seen = [];
  state.onChange((model) => seen.push(model.today));
  assert.equal(state.model.today, '2027-01-01');
  assert.equal(state.model.doors.get('data').days, 7);
  assert.equal(state.model.doors.get('data').level, 'green');
  assert.equal(state.refresh(), false, '同一天不重算');
  assert.deepEqual(seen, []);

  state.start();
  assert.equal(timers.length, 1);
  assert.equal(timers[0].ms, 2000 + 1000, '午夜後多等 1 秒');
  date = '2027-01-02';
  clock = new Date('2027-01-01T16:00:01.000Z');
  timers[0].fn();
  assert.deepEqual(seen, ['2027-01-02']);
  assert.equal(state.model.doors.get('data').days, 8);
  assert.equal(state.model.doors.get('data').level, 'yellow', '跨日後 7 天 → 8 天，由綠變黃');
  assert.equal(timers.length, 2, '重新排下一個午夜');
  assert.equal(timers[1].ms, 86400000 - 1000 + 1000);
  assert.equal(state.refresh(), false);
  assert.ok(state.refreshes >= 3);
});

// ---------- 第 6C 階段：比賽日 ----------
test('比賽日：台灣今天在 gameDays 裡才有提示；不在裡面不寫「沒有比賽」', () => {
  const data = demo();
  assert.deepEqual(data.gameDays, ['2027-01-02']);
  assert.deepEqual(gameDayModel(data, TODAY), { on: true, today: TODAY, date: '1/2', text: '今天有比賽' });
  assert.equal(GAME_DAY_TEXT, '今天有比賽');
  for (const day of ['2027-01-01', '2027-01-03', '2026-01-02']) assert.deepEqual([gameDayModel(data, day).on, gameDayModel(data, day).text], [false, ''], day);
  const none = { ...data, gameDays: [] };
  assert.deepEqual([gameDayModel(none, TODAY).on, gameDayModel(none, TODAY).text], [false, '']);
  assert.equal(opsModel(data, TODAY).gameDay.on, true);
  assert.equal(opsModel(data, '2027-01-03').gameDay.on, false);
});

test('比賽日跨日：台灣午夜後換成新的一天（1/1 沒有 → 1/2 有 → 1/3 沒有），UTC 日期不影響', () => {
  let clock = new Date('2027-01-01T15:59:59.000Z'); // 台灣 1/1 23:59:59
  const timers = [];
  const state = createOpsState(demo(), {
    today: () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei' }).format(clock),
    now: () => clock,
    setTimer: (fn, ms) => timers.push({ fn, ms }),
    clearTimer: () => {},
  });
  const seen = [];
  state.onChange((model) => seen.push([model.today, model.gameDay.on]));
  state.start();
  assert.equal(state.model.gameDay.on, false);
  clock = new Date('2027-01-01T16:00:01.000Z'); // UTC 還是 1/1，台灣已經 1/2
  timers.at(-1).fn();
  clock = new Date('2027-01-02T15:59:00.000Z'); // 台灣 1/2 23:59
  assert.equal(state.refresh(), false, '整個 1/2 都是比賽日');
  assert.equal(state.model.gameDay.on, true);
  clock = new Date('2027-01-02T16:00:01.000Z');
  timers.at(-1).fn();
  assert.deepEqual(seen, [['2027-01-02', true], ['2027-01-03', false]]);
});

test('台灣今天已經過了幾毫秒（和距離午夜互補）', () => {
  assert.equal(msIntoTaipeiDay(new Date('2026-12-31T16:00:00.000Z')), 0);
  assert.equal(msIntoTaipeiDay(new Date('2027-01-02T02:01:02.003Z')), ((10 * 60 + 1) * 60 + 2) * 1000 + 3);
  for (const iso of ['2027-01-02T02:01:02.003Z', '2026-12-31T15:59:59.999Z']) {
    assert.equal(msIntoTaipeiDay(new Date(iso)) + msUntilNextTaipeiDay(new Date(iso)), 86400000);
  }
});
