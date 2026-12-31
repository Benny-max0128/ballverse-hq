// 第 6A 階段：燈號、總覽白板、今日一件事的規則測試。使用 tests/fixtures/stage6-demo.json（示範資料，「今天」＝2027-01-02）。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { SIGNALS, THRESHOLDS, boardRows, companySignals, departmentSignal, levelFor, signalLabel, taskSignal, todayOne } from '../src/data/ops.js';
import { daysSince, taipeiToday } from '../src/data/taskView.js';
import { validateCompany } from '../src/data/validateCompany.js';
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

/** 只有一個部門有一項任務的示範公司。 */
function companyWith(task) {
  const data = makeCompany();
  data.departments.forEach((department) => { department.tasks = []; });
  data.departments[0].tasks = [{ id: 'demo-task', title: '示範任務', status: 'todo', updated: '2026-12-01', where: '', ...task }];
  return data;
}

test('示範資料符合現有資料契約（驗證 0 錯誤）', () => {
  assert.deepEqual(validateCompany(demo()), []);
});

test('門檻：第 0、7 天綠，第 8、14 天黃，第 15 天起紅', () => {
  assert.deepEqual(THRESHOLDS, { yellowAfter: 7, redAfter: 14 });
  const cases = [['2027-01-02', 0, 'green'], ['2026-12-26', 7, 'green'], ['2026-12-25', 8, 'yellow'], ['2026-12-19', 14, 'yellow'], ['2026-12-18', 15, 'red']];
  for (const [updated, days, level] of cases) {
    assert.deepEqual(taskSignal({ status: 'todo', updated }, TODAY), { level, days }, updated);
    assert.deepEqual(taskSignal({ status: 'doing', updated }, TODAY), { level, days }, updated);
  }
  assert.equal(levelFor(-3), 'green', '更新日期在今天之後不算久未更新');
});

test('跨年與閏年：天數用台北日曆天計算', () => {
  assert.equal(daysSince('2026-12-18', '2027-01-02'), 15);
  assert.equal(taskSignal({ status: 'todo', updated: '2026-12-31' }, '2027-01-01').days, 1);
  assert.equal(daysSince('2028-02-28', '2028-03-01'), 2);
  assert.equal(taskSignal({ status: 'todo', updated: '2028-02-15' }, '2028-03-01').level, 'red');
});

test('台北午夜：UTC 15:59:59 仍是前一天，16:00 起換日，燈號跟著變', () => {
  const data = companyWith({ updated: '2026-12-25' });
  const before = taipeiToday(new Date('2027-01-01T15:59:59Z'));
  const after = taipeiToday(new Date('2027-01-01T16:00:00Z'));
  assert.equal(before, '2027-01-01');
  assert.equal(after, '2027-01-02');
  assert.equal(departmentSignal(data.departments[0], before).level, 'green');
  assert.equal(departmentSignal(data.departments[0], after).level, 'yellow');
});

test('done 一律忽略；沒有任務或只有已完成任務都是綠燈', () => {
  assert.equal(taskSignal({ status: 'done', updated: '2020-01-01' }, TODAY), null);
  const data = demo();
  const design = departmentSignal(data.departments[2], TODAY, 2);
  const video = departmentSignal(data.departments[3], TODAY, 3);
  for (const signal of [design, video]) {
    assert.equal(signal.level, 'green');
    assert.equal(signal.days, null);
    assert.deepEqual(signal.causes, []);
    assert.equal(signal.openCount, 0);
    assert.equal(signal.label, '● 正常｜沒有未完成任務');
  }
  assert.equal(departmentSignal(data.departments[0], TODAY).causes.some((row) => row.id === 'data-task-003'), false);
});

test('部門燈號取最嚴重的一項，並附上造成燈號的任務（天數多的在前）', () => {
  const { departments, counts, openTasks } = companySignals(demo(), TODAY);
  const summary = departments.map((d) => [d.deptId, d.level, d.days, d.causes.map((row) => row.id)]);
  assert.deepEqual(summary, [
    ['data', 'red', 15, ['data-task-001']],
    ['schedule', 'yellow', 14, ['schedule-task-001', 'schedule-task-003']],
    ['design', 'green', null, []],
    ['video', 'green', null, []],
    ['social', 'red', 23, ['social-task-002', 'social-task-001']],
  ]);
  assert.deepEqual(counts, { red: 2, yellow: 1, green: 2 });
  assert.equal(openTasks, 7);
});

test('燈號文字：圖形＋文字＋天數，紅燈稱「久未更新」', () => {
  assert.deepEqual(Object.values(SIGNALS).map((s) => `${s.icon}${s.text}`), ['●正常', '▲注意', '■久未更新']);
  assert.equal(signalLabel('red', 16), '■ 久未更新｜16 天未更新');
  assert.equal(signalLabel('yellow', 9), '▲ 注意｜9 天未更新');
  assert.equal(signalLabel('green', 0), '● 正常｜今天更新');
  assert.equal(signalLabel('green', -2), '● 正常｜更新日期在今天之後');
  assert.equal(signalLabel('green', null), '● 正常｜沒有未完成任務');
  const labels = companySignals(demo(), TODAY).departments.map((d) => d.label);
  assert.deepEqual(labels, ['■ 久未更新｜15 天未更新', '▲ 注意｜14 天未更新', '● 正常｜沒有未完成任務', '● 正常｜沒有未完成任務', '■ 久未更新｜23 天未更新']);
  assert.equal(labels.join('').includes('逾期'), false);
});

test('總覽白板：未完成任務依天數由大到小，同分依部門順序、再依任務順序', () => {
  const rows = boardRows(demo(), TODAY);
  assert.deepEqual(rows.map((row) => [row.id, row.days]), [
    ['social-task-002', 23], ['data-task-001', 15], ['social-task-001', 15],
    ['schedule-task-001', 14], ['schedule-task-003', 8], ['schedule-task-002', 7], ['data-task-002', 0],
  ]);
  assert.equal(rows.some((row) => row.status === 'done'), false);
  assert.deepEqual(Object.keys(rows[0]).sort(), ['days', 'deptId', 'deptIndex', 'deptName', 'id', 'level', 'status', 'taskIndex', 'title', 'updated', 'where']);
  // 同部門、同天數：依任務順序
  const data = makeCompany();
  data.departments[1].tasks = ['b', 'a', 'c'].map((key) => ({ id: `tie-${key}`, title: key, status: 'todo', updated: '2026-12-20', where: '' }));
  assert.deepEqual(boardRows(data, TODAY).filter((row) => row.deptId === 'schedule').map((row) => row.id), ['tie-b', 'tie-a', 'tie-c']);
});

test('今日一件事：紅 → 黃 → 綠，同級選最舊；再同依部門、任務順序；沒有待辦回傳 null', () => {
  assert.equal(todayOne(demo(), TODAY).id, 'social-task-002');
  const tie = demo();
  tie.departments[4].tasks[1].updated = '2026-12-18';
  assert.equal(todayOne(tie, TODAY).id, 'data-task-001', '同級同日：部門順序在前的優先');
  tie.departments[0].tasks = [];
  assert.equal(todayOne(tie, TODAY).id, 'social-task-001', '同部門同日：任務順序在前的優先');
  const yellowOnly = demo();
  yellowOnly.departments[0].tasks = [];
  yellowOnly.departments[4].tasks = [];
  assert.equal(todayOne(yellowOnly, TODAY).id, 'schedule-task-001');
  const greenOnly = companyWith({ updated: '2027-01-01' });
  assert.equal(todayOne(greenOnly, TODAY).level, 'green');
  const none = makeCompany();
  none.departments.forEach((department) => { department.tasks = [{ id: `${department.id}-done`, title: '示範', status: 'done', updated: '2026-01-01', where: '' }]; });
  assert.equal(todayOne(none, TODAY), null);
  assert.deepEqual(boardRows(none, TODAY), []);
  assert.deepEqual(companySignals(none, TODAY).counts, { red: 0, yellow: 0, green: 5 });
});

test('同一天同資料結果固定；資料有更新就重新計算', () => {
  const first = [boardRows(demo(), TODAY), todayOne(demo(), TODAY), companySignals(demo(), TODAY)];
  const second = [boardRows(demo(), TODAY), todayOne(demo(), TODAY), companySignals(demo(), TODAY)];
  assert.deepEqual(first, second);
  const updated = demo();
  updated.departments[4].tasks[1].updated = TODAY; // 社群部 23 天的任務今天有進度
  assert.equal(todayOne(updated, TODAY).id, 'data-task-001');
  assert.equal(boardRows(updated, TODAY)[0].id, 'data-task-001');
});

test('所有函式都不修改輸入資料', () => {
  const data = deepFreeze(demo());
  const snapshot = JSON.stringify(data);
  assert.doesNotThrow(() => {
    companySignals(data, TODAY);
    boardRows(data, TODAY);
    todayOne(data, TODAY);
    data.departments.forEach((department, index) => departmentSignal(department, TODAY, index));
  });
  assert.equal(JSON.stringify(data), snapshot);
  const source = demo();
  const rows = boardRows(source, TODAY);
  rows[0].title = '被改掉';
  assert.notEqual(boardRows(source, TODAY)[0].title, '被改掉', '回傳的是新物件，不是原始任務');
});

test('正式資料可以直接計算（不寫死正式內容）', () => {
  const company = readJson('../public/company.json');
  const today = taipeiToday();
  const open = company.departments.flatMap((d) => d.tasks).filter((t) => t.status !== 'done').length;
  const rows = boardRows(company, today);
  assert.equal(rows.length, open);
  const signals = companySignals(company, today);
  assert.equal(signals.counts.red + signals.counts.yellow + signals.counts.green, company.departments.length);
  const one = todayOne(company, today);
  assert.equal(one === null, open === 0);
});
