import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { introModel } from '../src/data/companyView.js';
import { SAFE_CLOSE_MS, createTypewriter, primaryAction } from '../src/interaction/dialogue.js';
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
  assert.match(ageText(-2), /今天之後/);
  assert.ok(!/-\d/.test(ageText(-2)), '不顯示負天數');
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

test('公司介紹：逐欄等於 company.json（公司名、使命、老闆、總管、五部門與部門長，依資料順序）', () => {
  const model = introModel(company);
  assert.equal(model.name, company.company.name);
  assert.equal(model.mission, company.company.mission);
  assert.equal(model.owner, company.company.owner);
  assert.equal(model.manager, company.company.manager);
  assert.equal(model.departments.length, 5);
  company.departments.forEach((dept, i) => {
    assert.deepEqual(model.departments[i], { id: dept.id, name: dept.name, leader: dept.leader });
  });
  assert.deepEqual(Object.keys(model).sort(), ['departments', 'manager', 'mission', 'name', 'owner']);
});

test('公司介紹：換一份資料（fixture）就跟著變，沒有寫死任何內容', () => {
  const fixture = {
    company: { name: 'X 公司', owner: '甲', mission: '測試使命', manager: '乙' },
    departments: [{ id: 'data', name: 'Q', leader: 'L1', job: '', where: [], tasks: [], canDo: [], improve: [] }],
  };
  const model = introModel(fixture);
  assert.deepEqual(model, { name: 'X 公司', mission: '測試使命', owner: '甲', manager: '乙', departments: [{ id: 'data', name: 'Q', leader: 'L1' }] });
});

test('任務 where 為空字串或空白時，資料仍在，介面用空狀態文字（待定照實）', () => {
  const tasks = [
    { id: 'a', title: 'A', status: 'todo', updated: '2026-12-29', where: '' },
    { id: 'b', title: 'B', status: 'doing', updated: '2026-12-29', where: '   ' },
    { id: 'c', title: 'C', status: 'todo', updated: '2026-12-29', where: '待定' },
  ];
  const items = groupTasks(tasks, '2026-12-30').flatMap((g) => g.items);
  assert.equal(items.find((i) => i.id === 'a').where, '');
  assert.equal(items.find((i) => i.id === 'b').where.trim(), '');
  assert.equal(items.find((i) => i.id === 'c').where, '待定');
});

test('未來日期：不出現負天數；跨午夜重新取今天，天數跟著變', () => {
  const tasks = [{ id: 'f', title: 'F', status: 'todo', updated: '2026-12-31', where: '' }];
  const item = panelModel({ job: '', where: [], tasks, canDo: [], improve: [] }, '2026-12-30').tasks[1].items[0];
  assert.ok(item.days < 0 && !/-\d/.test(item.age) && /今天之後/.test(item.age));
  const t1 = taipeiToday(new Date('2026-12-30T15:59:00Z'));
  const t2 = taipeiToday(new Date('2026-12-30T16:01:00Z'));
  assert.notEqual(t1, t2);
  const dept = { job: '', where: [], tasks: [{ id: 'x', title: 'X', status: 'todo', updated: '2026-12-29', where: '' }], canDo: [], improve: [] };
  assert.equal(panelModel(dept, t1).tasks[1].items[0].days, 1);
  assert.equal(panelModel(dept, t2).tasks[1].items[0].days, 2);
});

test('主按鈕：打字中＝略過；按下當下是「略過」或剛說完不到安全時間＝不關閉；之後才結束聊天', () => {
  assert.equal(primaryAction({ done: false }), 'skip');
  assert.equal(primaryAction({ done: true, pressedWhileTyping: true, sinceDone: 5000 }), 'keep', '按下時是略過，之後才變結束聊天');
  assert.equal(primaryAction({ done: true, sinceDone: 0 }), 'keep', '自然完成的瞬間');
  assert.equal(primaryAction({ done: true, sinceDone: SAFE_CLOSE_MS - 1 }), 'keep');
  assert.equal(primaryAction({ done: true, sinceDone: SAFE_CLOSE_MS }), 'close');
  assert.equal(primaryAction({ done: true }), 'close', '沒有記錄時間＝已說完很久');
});

test('打字結束的各種時機：正常打完、手動略過、接近自然完成、減少動態沒有延時', () => {
  const text = '一二三四五六七八九十';
  const natural = createTypewriter(text);
  natural.update(0.2);
  assert.ok(!natural.done);
  natural.update(0.2); // 10 字、30 字/秒 → 約 0.34 秒說完
  assert.ok(natural.done, '正常打字說完');
  const skipped = createTypewriter(text);
  skipped.update(0.1);
  skipped.skip();
  assert.ok(skipped.done && skipped.text === text, '手動略過直接全文');
  const edge = createTypewriter(text);
  edge.update(9 / 30 + 0.001);
  assert.ok(!edge.done, '差一個字說完');
  edge.update(1 / 30);
  assert.ok(edge.done, '最後一個字出現的瞬間');
  const reduced = createTypewriter(text, { reducedMotion: true });
  assert.ok(reduced.done && reduced.text === text, '減少動態：一開始就是全文，沒有打字延時');
});
