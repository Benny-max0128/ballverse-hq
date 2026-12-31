// 第 6A 階段：記憶小考的抽題、判斷與本機統計。使用示範資料與假的 localStorage。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  MAX_WEIGHT, QUIZ_STATS_VERSION, QUIZ_STORAGE_KEY, checkAnswer, emptyStats, loadQuizStats, pickQuestion,
  questionWeight, quizAccuracy, quizPool, recordAnswer, resetQuizStats, saveQuizStats,
} from '../src/data/quiz.js';

const demo = () => JSON.parse(readFileSync(new URL('./fixtures/stage6-demo.json', import.meta.url), 'utf8'));

/** 固定種子的亂數，讓抽題結果可以重現。 */
function seeded(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function memoryStorage(entries = {}) {
  const map = new Map(Object.entries(entries));
  return {
    map,
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)); },
    removeItem: (key) => { map.delete(key); },
  };
}

const brokenStorage = {
  getItem() { throw new Error('SecurityError'); },
  setItem() { throw new Error('QuotaExceededError'); },
  removeItem() { throw new Error('SecurityError'); },
};

function deepFreeze(value) {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

test('題庫：五部門依資料順序攤平，選項另外複製', () => {
  const data = demo();
  const pool = quizPool(data);
  assert.equal(pool.length, 15);
  assert.deepEqual(pool.slice(0, 4).map((q) => q.id), ['data-quiz-001', 'data-quiz-002', 'data-quiz-003', 'schedule-quiz-001']);
  assert.equal(pool[0].deptId, 'data');
  pool[0].options.push('多出來的選項');
  assert.equal(data.departments[0].quiz[0].options.length, 3);
});

test('抽 10 次（題庫夠多）不會連續抽到同一題；種子不同也一樣', () => {
  const pool = quizPool(demo());
  for (const random of [seeded(1), seeded(42), seeded(2027), () => 0, () => 0.999999]) {
    let last = null;
    for (let round = 0; round < 10; round += 1) {
      const question = pickQuestion(pool, emptyStats(), last, random);
      assert.notEqual(question.id, last);
      last = question.id;
    }
  }
  // 大量抽題也不連抽
  const random = seeded(7);
  let last = null;
  for (let round = 0; round < 5000; round += 1) {
    const question = pickQuestion(pool, emptyStats(), last, random);
    assert.notEqual(question.id, last);
    last = question.id;
  }
});

test('題庫空的回傳 null；只有一題時每次都是那一題；兩題時輪流', () => {
  assert.equal(pickQuestion([], emptyStats(), null), null);
  const pool = quizPool(demo());
  const single = [pool[0]];
  assert.equal(pickQuestion(single, emptyStats(), pool[0].id).id, pool[0].id);
  const pair = pool.slice(0, 2);
  let last = pair[0].id;
  for (let round = 0; round < 6; round += 1) {
    const question = pickQuestion(pair, emptyStats(), last, seeded(round));
    assert.notEqual(question.id, last);
    last = question.id;
  }
});

test('錯題加權：1＋（答錯－答對），最多 3 倍；答對追上答錯後回到 1', () => {
  const stats = { version: 1, byId: { a: { right: 0, wrong: 1 }, b: { right: 0, wrong: 9 }, c: { right: 2, wrong: 2 }, d: { right: 5, wrong: 0 } } };
  assert.equal(MAX_WEIGHT, 3);
  assert.equal(questionWeight(stats, 'a'), 2);
  assert.equal(questionWeight(stats, 'b'), 3);
  assert.equal(questionWeight(stats, 'c'), 1);
  assert.equal(questionWeight(stats, 'd'), 1);
  assert.equal(questionWeight(stats, '沒答過'), 1);
  assert.equal(questionWeight(stats, 'toString'), 1, '不會讀到物件原型上的屬性');
});

test('錯題確實比較容易抽中，但不超過 3 倍', () => {
  const pool = quizPool(demo()).slice(0, 3);
  const count = (stats) => {
    const random = seeded(99);
    const hits = Object.fromEntries(pool.map((q) => [q.id, 0]));
    for (let round = 0; round < 30000; round += 1) hits[pickQuestion(pool, stats, null, random).id] += 1;
    return pool.map((q) => hits[q.id] / 30000);
  };
  const heavy = count({ version: 1, byId: { [pool[0].id]: { right: 0, wrong: 50 } } });
  assert.ok(Math.abs(heavy[0] - 3 / 5) < 0.02, `錯很多次的題目約 60%：${heavy[0]}`);
  assert.ok(Math.abs(heavy[1] - 1 / 5) < 0.02 && Math.abs(heavy[2] - 1 / 5) < 0.02);
  const even = count(emptyStats());
  for (const share of even) assert.ok(Math.abs(share - 1 / 3) < 0.02, `沒有作答紀錄時平均：${share}`);
});

test('判斷作答：答對、答錯都附上正確答案；不合法的選擇不算答對', () => {
  const question = quizPool(demo())[0];
  const right = checkAnswer(question, question.answer);
  assert.deepEqual(right, { valid: true, correct: true, answer: question.answer, answerText: question.options[question.answer] });
  const wrongChoice = (question.answer + 1) % question.options.length;
  assert.equal(checkAnswer(question, wrongChoice).correct, false);
  assert.equal(checkAnswer(question, wrongChoice).answerText, question.options[question.answer]);
  for (const bad of [-1, 3, 1.5, '1', null, undefined]) {
    assert.deepEqual([checkAnswer(question, bad).valid, checkAnswer(question, bad).correct], [false, false], String(bad));
  }
});

test('統計：以題目 ID 累計，不修改原本的統計；答對率只算目前題庫', () => {
  const pool = quizPool(demo());
  const start = deepFreeze(emptyStats());
  const once = recordAnswer(start, pool[0].id, true);
  const twice = recordAnswer(once, pool[0].id, false);
  const third = recordAnswer(twice, pool[1].id, true);
  assert.deepEqual(start, { version: QUIZ_STATS_VERSION, byId: {} });
  assert.deepEqual(once.byId[pool[0].id], { right: 1, wrong: 0 });
  assert.deepEqual(third.byId, { [pool[0].id]: { right: 1, wrong: 1 }, [pool[1].id]: { right: 1, wrong: 0 } });
  assert.deepEqual(quizAccuracy(third, pool), { right: 2, total: 3, rate: 2 / 3 });
  const withOld = recordAnswer(third, '已移除的舊題', false);
  assert.deepEqual(quizAccuracy(withOld, pool), { right: 2, total: 3, rate: 2 / 3 });
  assert.deepEqual(quizAccuracy(emptyStats(), pool), { right: 0, total: 0, rate: null });
});

test('儲存：鍵名、版本與存取往返', () => {
  assert.equal(QUIZ_STORAGE_KEY, 'ballverse.quiz');
  const storage = memoryStorage();
  const stats = recordAnswer(emptyStats(), 'data-quiz-001', false);
  assert.equal(saveQuizStats(storage, stats), true);
  assert.deepEqual(JSON.parse(storage.map.get('ballverse.quiz')), { version: 1, byId: { 'data-quiz-001': { right: 0, wrong: 1 } } });
  assert.deepEqual(loadQuizStats(storage), stats);
  assert.equal(resetQuizStats(storage), true);
  assert.equal(storage.map.has('ballverse.quiz'), false);
  assert.deepEqual(loadQuizStats(storage), emptyStats());
});

test('儲存不可用：讀取回到空白、寫入與重設回傳 false，都不丟例外', () => {
  for (const storage of [undefined, null, brokenStorage]) {
    assert.deepEqual(loadQuizStats(storage), emptyStats());
    assert.equal(saveQuizStats(storage, emptyStats()), false);
    assert.equal(resetQuizStats(storage), false);
  }
});

test('儲存的資料壞掉：JSON 錯、版本不同、格式不對都回到空白；個別壞紀錄只略過那一筆', () => {
  const load = (raw) => loadQuizStats(memoryStorage({ 'ballverse.quiz': raw }));
  for (const raw of ['{壞掉', 'null', '[]', '"字串"', '{"version":2,"byId":{}}', '{"version":1}', '{"version":1,"byId":[]}']) {
    assert.deepEqual(load(raw), emptyStats(), raw);
  }
  const mixed = load(JSON.stringify({
    version: 1,
    byId: { ok: { right: 2, wrong: 1 }, negative: { right: -1, wrong: 0 }, float: { right: 1.5, wrong: 0 }, text: { right: '1', wrong: 0 }, missing: { right: 1 }, nil: null },
  }));
  assert.deepEqual(mixed, { version: 1, byId: { ok: { right: 2, wrong: 1 } } });
  const polluted = load('{"version":1,"byId":{"__proto__":{"right":1,"wrong":1},"x":{"right":0,"wrong":1}}}');
  assert.deepEqual(Object.keys(polluted.byId), ['x']);
  assert.equal(Object.getPrototypeOf(polluted.byId), Object.prototype);
  assert.equal({}.right, undefined, '沒有污染物件原型');
});

test('抽題與判斷不修改題庫和統計', () => {
  const pool = deepFreeze(quizPool(demo()));
  const stats = deepFreeze({ version: 1, byId: { [pool[0].id]: { right: 0, wrong: 2 } } });
  const snapshot = JSON.stringify([pool, stats]);
  assert.doesNotThrow(() => {
    for (let round = 0; round < 50; round += 1) pickQuestion(pool, stats, pool[round % 15].id, seeded(round));
    checkAnswer(pool[0], 1);
    quizAccuracy(stats, pool);
    recordAnswer(stats, pool[0].id, true);
  });
  assert.equal(JSON.stringify([pool, stats]), snapshot);
});
