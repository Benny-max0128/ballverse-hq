import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { PANEL_TABS, TASK_GROUPS, ageText, daysSince, groupTasks, panelModel, taipeiToday } from '../src/data/taskView.js';

const company = JSON.parse(readFileSync(new URL('../public/company.json', import.meta.url), 'utf8'));

test('台灣日期：UTC 16:00 起已是台灣隔天，不用 UTC 或累計 24 小時', () => {
  assert.equal(taipeiToday(new Date('2026-12-29T15:59:59Z')), '2026-12-29');
  assert.equal(taipeiToday(new Date('2026-12-29T16:00:00Z')), '2026-12-30');
  assert.equal(taipeiToday(new Date('2026-12-31T16:00:00Z')), '2027-01-01');
  assert.equal(taipeiToday(new Date('2028-02-28T16:00:00Z')), '2028-02-29', '閏日');
});

test('距更新天數：以日曆日計算，跨月、跨年、閏日正確', () => {
  assert.equal(daysSince('2026-12-30', '2026-12-30'), 0);
  assert.equal(daysSince('2026-12-29', '2026-12-30'), 1);
  assert.equal(daysSince('2026-12-31', '2027-01-01'), 1);
  assert.equal(daysSince('2026-12-16', '2026-12-30'), 14);
  assert.equal(daysSince('2028-02-28', '2028-03-01'), 2);
  assert.equal(daysSince('2026-12-31', '2026-12-30'), -1);
});

test('天數文字：今天、N 天前、未來日期有清楚提示', () => {
  assert.equal(ageText(0), '今天更新');
  assert.equal(ageText(1), '1 天前更新');
  assert.equal(ageText(15), '15 天前更新');
  assert.match(ageText(-2), /晚於今天/);
});

test('任務分組：順序固定為進行中、待辦、已完成；沒有的組是空陣列；組內保持 JSON 順序', () => {
  const tasks = [
    { id: 'a', title: 'A', status: 'done', updated: '2026-12-01', where: '' },
    { id: 'b', title: 'B', status: 'todo', updated: '2026-12-20', where: 'x' },
    { id: 'c', title: 'C', status: 'todo', updated: '2026-12-10', where: '' },
  ];
  const groups = groupTasks(tasks, '2026-12-30');
  assert.deepEqual(groups.map((g) => g.status), ['doing', 'todo', 'done']);
  assert.deepEqual(groups.map((g) => g.items.length), [0, 2, 1]);
  assert.deepEqual(groups[1].items.map((i) => [i.id, i.days]), [['b', 10], ['c', 20]]);
  assert.equal(groups[0].empty, TASK_GROUPS[0].empty);
});

test('五個部門的四格內容與 company.json 完全相符（不寫死、不遺漏）', () => {
  const today = '2026-12-30';
  assert.equal(company.departments.length, 5);
  for (const dept of company.departments) {
    const model = panelModel(dept, today);
    assert.equal(model.work.job, dept.job, `${dept.id} 我的工作 job`);
    assert.deepEqual(model.work.where, dept.where, `${dept.id} 我的工作 where`);
    assert.deepEqual(model.canDo, dept.canDo, `${dept.id} 我能做什麼`);
    assert.deepEqual(model.improve, dept.improve, `${dept.id} 可以更好的地方`);
    assert.equal(model.taskCount, dept.tasks.length);
    const flat = model.tasks.flatMap((g) => g.items);
    assert.equal(flat.length, dept.tasks.length, `${dept.id} 任務數量（分組後不多不少）`);
    for (const task of dept.tasks) {
      const item = flat.find((i) => i.id === task.id);
      assert.ok(item, `${dept.id} 任務 ${task.id} 出現在面板`);
      assert.equal(item.title, task.title);
      assert.equal(item.updated, task.updated);
      assert.equal(item.where, task.where);
      assert.equal(item.days, daysSince(task.updated, today));
      assert.equal(model.tasks.find((g) => g.items.includes(item)).status, task.status);
    }
  }
});

test('分頁固定四個，名稱符合 CLAUDE.md', () => {
  assert.deepEqual(PANEL_TABS.map((t) => t.label), ['我的工作', '現在的任務', '我能做什麼', '可以更好的地方']);
});

test('沒有任務、沒有位置的部門也能整理（空狀態由介面顯示）', () => {
  const model = panelModel({ job: 'j', where: [], tasks: [], canDo: [], improve: [] }, '2026-12-30');
  assert.equal(model.taskCount, 0);
  assert.ok(model.tasks.every((g) => g.items.length === 0));
});
