// 第 6A 階段：比賽日與比分大螢幕的選場規則。使用示範資料，「現在」固定為台北 2027-01-02 13:00。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { GAME_STATUS_TEXT, SCORE_NOTICE, STALE_HINT, isGameDay, safeLiveUrl, scoreboardModel, stepGame, taipeiClock } from '../src/data/games.js';
import { taipeiToday } from '../src/data/taskView.js';

const demo = () => JSON.parse(readFileSync(new URL('./fixtures/stage6-demo.json', import.meta.url), 'utf8'));
const NOW = new Date('2027-01-02T05:00:00Z'); // 台北 13:00
const ids = (model) => model.items.map((item) => item.id);
const currentId = (model) => (model.current === -1 ? null : model.items[model.current].id);
const without = (...remove) => demo().games.filter((game) => !remove.includes(game.id));

function deepFreeze(value) {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

test('台北時鐘：到分鐘，午夜是 00 不是 24，日期與 taipeiToday 一致', () => {
  assert.deepEqual(taipeiClock(new Date('2027-01-02T15:59:59Z')), { date: '2027-01-02', time: '23:59' });
  assert.deepEqual(taipeiClock(new Date('2027-01-02T16:00:00Z')), { date: '2027-01-03', time: '00:00' });
  assert.deepEqual(taipeiClock(new Date('2026-12-31T16:30:00Z')), { date: '2027-01-01', time: '00:30' });
  for (let hour = 0; hour < 48; hour += 1) {
    const now = new Date(Date.UTC(2026, 11, 31, hour, 17));
    assert.equal(taipeiClock(now).date, taipeiToday(now));
  }
});

test('比賽日：台北今天在 gameDays 才算，午夜換日跟著變', () => {
  const data = demo();
  assert.equal(isGameDay(data, '2027-01-02'), true);
  assert.equal(isGameDay(data, '2027-01-03'), false);
  assert.equal(isGameDay(data, taipeiToday(new Date('2027-01-02T15:59:59Z'))), true);
  assert.equal(isGameDay(data, taipeiToday(new Date('2027-01-02T16:00:00Z'))), false);
  assert.equal(isGameDay({ gameDays: [] }, '2027-01-02'), false);
});

test('場次依台北開賽時間排序（跨年），同時間依資料順序；預設顯示進行中', () => {
  const model = scoreboardModel(demo().games, NOW);
  assert.deepEqual(ids(model), ['game-f', 'game-a', 'game-d', 'game-c', 'game-e', 'game-b', 'game-g']);
  assert.equal(model.reason, 'live');
  assert.equal(currentId(model), 'game-c');
  assert.equal(model.notice, SCORE_NOTICE);
  assert.equal(SCORE_NOTICE, '手動更新／非即時');
  assert.deepEqual(model.now, { date: '2027-01-02', time: '13:00' });
});

test('同時多場進行中：較早開賽的優先；同時間依資料順序', () => {
  const swapped = demo().games;
  const [c, e] = [swapped.findIndex((g) => g.id === 'game-c'), swapped.findIndex((g) => g.id === 'game-e')];
  [swapped[c], swapped[e]] = [swapped[e], swapped[c]];
  assert.equal(currentId(scoreboardModel(swapped, NOW)), 'game-e', '資料順序在前的優先');
  const earlier = demo().games;
  earlier.find((g) => g.id === 'game-e').time = '11:00';
  assert.equal(currentId(scoreboardModel(earlier, NOW)), 'game-e', '較早開賽的優先');
});

test('沒有進行中：最近一場尚未到時的預定場；時間已過的預定場不當下一場', () => {
  const model = scoreboardModel(without('game-c', 'game-e'), NOW);
  assert.equal(model.reason, 'upcoming');
  assert.equal(currentId(model), 'game-b');
  const stale = model.items.find((item) => item.id === 'game-d');
  assert.equal(stale.stale, true);
  assert.equal(stale.hint, STALE_HINT);
  assert.equal(stale.status, 'scheduled', '不會自動改狀態');
  assert.equal(model.items.find((item) => item.id === 'game-b').stale, false);
});

test('沒有進行中、也沒有尚未到時的場次：最近一場已結束；過時場次仍可切換查看', () => {
  const model = scoreboardModel(without('game-c', 'game-e', 'game-b', 'game-g'), NOW);
  assert.equal(model.reason, 'finished');
  assert.equal(currentId(model), 'game-a');
  assert.deepEqual(ids(model), ['game-f', 'game-a', 'game-d']);
  assert.equal(model.items[2].hint, STALE_HINT);
});

test('只剩時間已過的預定場：顯示最近的一場並提示，全部都能切換查看', () => {
  const d = demo().games.find((g) => g.id === 'game-d');
  const games = [{ ...d, id: 'game-h', date: '2027-01-01', time: '09:00' }, d];
  const model = scoreboardModel(games, NOW);
  assert.equal(model.reason, 'stale');
  assert.equal(currentId(model), 'game-d');
  assert.equal(model.items.every((item) => item.stale && item.hint === STALE_HINT), true);
  const seen = [model.current];
  for (let step = 0; step < model.items.length - 1; step += 1) seen.push(stepGame(model, seen.at(-1), 1));
  assert.deepEqual(seen.map((index) => model.items[index].id).sort(), ['game-d', 'game-h']);
});

test('沒有場次：空狀態，仍標示「手動更新／非即時」', () => {
  const model = scoreboardModel([], NOW);
  assert.deepEqual([model.reason, model.current, model.items], ['empty', -1, []]);
  assert.equal(model.notice, '手動更新／非即時');
  assert.equal(stepGame(model, 0, 1), -1);
});

test('開賽那一分鐘仍算尚未到時，下一分鐘起算時間已過', () => {
  const games = demo().games.filter((g) => g.id === 'game-b'); // 2027-01-02 14:30
  assert.equal(scoreboardModel(games, new Date('2027-01-02T06:30:59Z')).reason, 'upcoming');
  const after = scoreboardModel(games, new Date('2027-01-02T06:31:00Z'));
  assert.equal(after.reason, 'stale');
  assert.equal(after.items[0].stale, true);
});

test('台北午夜：隔天 00:00 的場次在 23:59 與 00:00 都算尚未到時，00:01 起才算過時', () => {
  const games = [{ ...demo().games[1], id: 'game-m', date: '2027-01-03', time: '00:00' }];
  assert.equal(scoreboardModel(games, new Date('2027-01-02T15:59:59Z')).reason, 'upcoming');
  assert.equal(scoreboardModel(games, new Date('2027-01-02T16:00:00Z')).reason, 'upcoming');
  assert.equal(scoreboardModel(games, new Date('2027-01-02T16:01:00Z')).reason, 'stale');
});

test('每場的顯示欄位：狀態文字、節次（不限四節）、連結只留合法 HTTPS', () => {
  const byId = Object.fromEntries(scoreboardModel(demo().games, NOW).items.map((item) => [item.id, item]));
  assert.deepEqual(GAME_STATUS_TEXT, { scheduled: '未開始', live: '進行中', finished: '已結束' });
  assert.deepEqual([byId['game-c'].statusText, byId['game-c'].quarterText], ['進行中', '第 1 節']);
  assert.equal(byId['game-f'].quarterText, '第 5 節');
  assert.deepEqual([byId['game-b'].statusText, byId['game-b'].quarterText], ['未開始', '']);
  assert.equal(byId['game-e'].liveUrl, 'https://example.com/demo/e');
  assert.equal(byId['game-c'].liveUrl, '');
  assert.deepEqual([byId['game-e'].homeScore, byId['game-e'].awayScore], [30, 27]);
});

test('HTTPS 檢查：只接受合法 HTTPS，與資料檢查同一規則', () => {
  assert.equal(safeLiveUrl('https://example.com/live'), 'https://example.com/live');
  assert.equal(safeLiveUrl('HTTPS://EXAMPLE.COM/live'), 'HTTPS://EXAMPLE.COM/live');
  for (const bad of ['', 'http://example.com', 'javascript:alert(1)', 'https://user:pw@example.com', ' https://example.com', 'https://exa mple.com', '//example.com', 'ftp://example.com', null, undefined, 42]) {
    assert.equal(safeLiveUrl(bad), '', String(bad));
  }
  const games = demo().games.map((game) => ({ ...game, liveUrl: 'http://example.com/not-https' }));
  assert.equal(scoreboardModel(games, NOW).items.every((item) => item.liveUrl === ''), true);
});

test('切換場次頭尾相接；不合法的位置從第一場開始', () => {
  const model = scoreboardModel(demo().games, NOW);
  assert.equal(stepGame(model, 6, 1), 0);
  assert.equal(stepGame(model, 0, -1), 6);
  assert.equal(stepGame(model, 3, 2), 5);
  assert.equal(stepGame(model, -1, 1), 1);
});

test('不修改輸入、不改場次狀態，也不發出任何網路請求', () => {
  const games = deepFreeze(demo().games);
  const snapshot = JSON.stringify(games);
  const calls = [];
  const saved = { fetch: globalThis.fetch, XMLHttpRequest: globalThis.XMLHttpRequest };
  globalThis.fetch = (...args) => { calls.push(['fetch', ...args]); throw new Error('不應該連網'); };
  globalThis.XMLHttpRequest = function XMLHttpRequest() { calls.push(['xhr']); };
  try {
    assert.doesNotThrow(() => {
      for (const hour of [0, 5, 6, 12, 23]) scoreboardModel(games, new Date(Date.UTC(2027, 0, 2, hour)));
      isGameDay({ gameDays: ['2027-01-02'] }, '2027-01-02');
    });
  } finally {
    globalThis.fetch = saved.fetch;
    globalThis.XMLHttpRequest = saved.XMLHttpRequest;
  }
  assert.deepEqual(calls, []);
  assert.equal(JSON.stringify(games), snapshot);
  for (const file of ['games.js', 'ops.js', 'quiz.js']) {
    const source = readFileSync(new URL(`../src/data/${file}`, import.meta.url), 'utf8');
    assert.equal(/\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|import\s*\(/.test(source), false, `${file} 不含網路請求`);
  }
});
