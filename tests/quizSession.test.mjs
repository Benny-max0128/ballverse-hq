// 第 6C 階段：記憶小考流程（抽題 → 作答一次 → 記錄 → 再抽 → 重設），使用示範題庫，不碰正式資料。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { QUIZ_STORAGE_KEY } from '../src/data/quiz.js';
import { accuracyText, createQuizSession } from '../src/data/quizSession.js';

const demo = () => JSON.parse(readFileSync(new URL('./fixtures/stage6-demo.json', import.meta.url), 'utf8'));

/** 記憶體版的 localStorage；fail 為 true 時寫入與刪除都丟例外（隱私模式、空間不足）。 */
function memoryStorage({ fail = false } = {}) {
  const map = new Map();
  return {
    map,
    fail,
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem(key, value) {
      if (this.fail) throw new Error('QuotaExceededError');
      map.set(key, String(value));
    },
    removeItem(key) {
      if (this.fail) throw new Error('SecurityError');
      map.delete(key);
    },
  };
}

/** 可重現的亂數（mulberry32）。 */
function seeded(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('抽 200 次：題目都來自 company.json 的題庫，而且從不連續抽到同一題（多組亂數）', () => {
  const data = demo();
  const source = new Map(data.departments.flatMap((d) => d.quiz.map((q) => [q.id, { ...q, deptName: d.name }])));
  for (const seed of [1, 7, 42, 2027]) {
    const session = createQuizSession(data, { storage: memoryStorage(), random: seeded(seed) });
    let last = null;
    const seen = new Set();
    for (let i = 0; i < 200; i += 1) {
      const q = session.draw();
      const origin = source.get(q.id);
      assert.ok(origin, q.id);
      assert.deepEqual([q.q, q.options, q.answer, q.deptName], [origin.q, origin.options, origin.answer, origin.deptName]);
      assert.notEqual(q.id, last, `第 ${i + 1} 次連續抽到 ${q.id}`);
      last = q.id;
      seen.add(q.id);
      // 有時答對、有時答錯，權重會跟著變
      session.answer(i % 3 ? q.answer : (q.answer + 1) % q.options.length);
    }
    assert.equal(seen.size, 15, '15 題都抽得到');
  }
});

test('結束後再打開，也不會和上一題相同', () => {
  const session = createQuizSession(demo(), { storage: memoryStorage(), random: seeded(3) });
  for (let i = 0; i < 60; i += 1) {
    const first = session.draw().id;
    session.end();
    assert.equal(session.question, null);
    assert.notEqual(session.draw().id, first);
  }
});

test('作答：立即判定、附正確答案；每題只算第一次；不合法的選項不記錄', () => {
  const storage = memoryStorage();
  const session = createQuizSession(demo(), { storage, random: () => 0 });
  assert.equal(session.answer(0), null, '還沒抽題');
  const q = session.draw();
  assert.equal(q.id, 'data-quiz-001');
  for (const bad of [-1, 3, 1.5, '1', null, undefined, NaN]) assert.equal(session.answer(bad), null, String(bad));
  assert.deepEqual(session.accuracy, { right: 0, total: 0, rate: null });
  const wrong = session.answer(0);
  assert.deepEqual(wrong, { choice: 0, correct: false, answer: 1, answerText: '選項二' });
  assert.equal(session.answer(1), null, '同一題第二次不算');
  assert.deepEqual([session.accuracy.right, session.accuracy.total], [0, 1]);
  assert.deepEqual(JSON.parse(storage.map.get(QUIZ_STORAGE_KEY)), { version: 1, byId: { 'data-quiz-001': { right: 0, wrong: 1 } } });
  const next = session.draw();
  assert.equal(session.result, null, '抽新題時清掉上一題的結果');
  assert.equal(session.answer(next.answer).correct, true);
  assert.equal(session.statsText, '答對 1／共 2（50%）');
});

test('沒作答就結束：不計入統計', () => {
  const storage = memoryStorage();
  const session = createQuizSession(demo(), { storage });
  session.draw();
  session.end();
  assert.equal(session.hasRecords, false);
  assert.equal(storage.map.size, 0);
});

test('統計保存在裝置上，重新開啟頁面後還在；重設後清空', () => {
  const storage = memoryStorage();
  const first = createQuizSession(demo(), { storage, random: seeded(11) });
  for (let i = 0; i < 10; i += 1) {
    const q = first.draw();
    first.answer(i < 7 ? q.answer : (q.answer + 1) % q.options.length);
  }
  assert.equal(first.statsText, '答對 7／共 10（70%）');
  const second = createQuizSession(demo(), { storage });
  assert.equal(second.statsText, '答對 7／共 10（70%）');
  assert.equal(second.hasRecords, true);
  second.reset();
  assert.equal(second.statsText, '還沒有作答紀錄');
  assert.equal(second.hasRecords, false);
  assert.equal(storage.map.has(QUIZ_STORAGE_KEY), false);
  assert.equal(createQuizSession(demo(), { storage }).statsText, '還沒有作答紀錄');
});

test('兩個分頁：以裝置上最新的統計為準，不互相蓋掉；另一頁重設後也跟著歸零', () => {
  const storage = memoryStorage();
  const a = createQuizSession(demo(), { storage, random: seeded(1) });
  const b = createQuizSession(demo(), { storage, random: seeded(2) });
  const answerRight = (session) => session.answer(session.draw().answer);
  answerRight(a);
  answerRight(b);
  answerRight(a);
  assert.equal(a.statsText, '答對 3／共 3（100%）');
  b.reset();
  answerRight(a);
  assert.equal(a.statsText, '答對 1／共 1（100%）');
});

test('存不了（隱私模式、空間不足）：這次開啟的頁面照樣統計，並標示沒有存進裝置；恢復後會再存', () => {
  const storage = memoryStorage({ fail: true });
  const session = createQuizSession(demo(), { storage, random: seeded(5) });
  session.answer(session.draw().answer);
  assert.equal(session.persisted, false);
  session.answer(session.draw().answer);
  assert.equal(session.statsText, '答對 2／共 2（100%）', '留在記憶體裡');
  storage.fail = false;
  session.answer(session.draw().answer);
  assert.equal(session.persisted, true);
  assert.equal(createQuizSession(demo(), { storage }).statsText, '答對 3／共 3（100%）');

  const none = createQuizSession(demo(), { storage: null });
  none.answer(none.draw().answer);
  assert.equal(none.persisted, false);
  assert.equal(none.statsText, '答對 1／共 1（100%）');
  none.reset();
  assert.equal(none.statsText, '還沒有作答紀錄');
});

test('裝置上的統計壞掉：回到空白統計，不中斷', () => {
  const storage = memoryStorage();
  storage.map.set(QUIZ_STORAGE_KEY, '{壞掉');
  const session = createQuizSession(demo(), { storage });
  assert.equal(session.statsText, '還沒有作答紀錄');
  session.answer(session.draw().answer);
  assert.equal(session.statsText, '答對 1／共 1（100%）');
});

test('題庫是空的：抽題回傳 null、不丟例外；只有一題時可以重複抽', () => {
  const none = createQuizSession({ departments: [] }, { storage: memoryStorage() });
  assert.equal(none.draw(), null);
  assert.equal(none.answer(0), null);
  assert.equal(none.pool.length, 0);
  const data = demo();
  data.departments = [{ ...data.departments[0], quiz: [data.departments[0].quiz[0]] }];
  const one = createQuizSession(data, { storage: memoryStorage() });
  assert.equal(one.draw().id, one.draw().id);
});

test('答對率文字：沒有全對不寫 100%，有答對過不寫 0%', () => {
  assert.equal(accuracyText({ right: 0, total: 0 }), '還沒有作答紀錄');
  assert.equal(accuracyText({ right: 0, total: 5 }), '答對 0／共 5（0%）');
  assert.equal(accuracyText({ right: 2, total: 3 }), '答對 2／共 3（67%）');
  assert.equal(accuracyText({ right: 299, total: 300 }), '答對 299／共 300（99%）');
  assert.equal(accuracyText({ right: 1, total: 300 }), '答對 1／共 300（1%）');
  assert.equal(accuracyText({ right: 300, total: 300 }), '答對 300／共 300（100%）');
});

test('不修改傳入的公司資料', () => {
  const data = demo();
  const before = JSON.stringify(data);
  const session = createQuizSession(data, { storage: memoryStorage() });
  for (let i = 0; i < 20; i += 1) session.answer(session.draw().options.length - 1);
  session.reset();
  assert.equal(JSON.stringify(data), before);
});
