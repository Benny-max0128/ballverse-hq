// 第 6C 階段：比分大螢幕的顯示文字、切換與重算時刻。示範資料（台灣 2027-01-02），不碰正式資料。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { SCORE_NOTICE, STALE_HINT, scoreboardModel } from '../src/data/games.js';
import { SCORE_EMPTY, createScoreState, gameDate, scoreView } from '../src/data/scoreView.js';

const demo = () => JSON.parse(readFileSync(new URL('./fixtures/stage6-demo.json', import.meta.url), 'utf8'));
/** 台灣時間 → Date（測試用；台灣是 UTC+8）。 */
const taipei = (text) => new Date(`${text}+08:00`);
const at10 = () => taipei('2027-01-02T10:00:00');

const game = (over = {}) => ({
  id: 'g', date: '2027-01-02', time: '12:00', homeTeam: '示範主隊', awayTeam: '示範客隊',
  homeScore: 0, awayScore: 0, quarter: 0, status: 'scheduled', liveUrl: '', ...over,
});

/** 可控制的時鐘與計時器。 */
function fakeClock(start) {
  let nowMs = start.getTime();
  let id = 0;
  const timers = new Map();
  return {
    now: () => new Date(nowMs),
    setTimer(fn, ms) {
      id += 1;
      timers.set(id, { fn, at: nowMs + ms, ms });
      return id;
    },
    clearTimer: (key) => timers.delete(key),
    timers,
    set(date) {
      nowMs = date.getTime();
    },
    /** 前進到指定時刻，依序執行到期的計時器。 */
    advanceTo(date) {
      const target = date.getTime();
      for (;;) {
        const due = [...timers].filter(([, t]) => t.at <= target).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        timers.delete(due[0]);
        nowMs = due[1].at;
        due[1].fn();
      }
      nowMs = target;
    },
  };
}

test('優先顯示進行中的場次；每一場都有主客隊、比分、節次、狀態、時間與「手動更新／非即時」', () => {
  const view = scoreView(scoreboardModel(demo().games, at10()));
  assert.equal(view.notice, SCORE_NOTICE);
  assert.equal(view.notice, '手動更新／非即時');
  assert.equal(view.reason, 'live');
  assert.equal(view.game.id, 'game-c', '同時間兩場進行中取資料檔較前面的');
  assert.equal(view.position, '4／7 場');
  assert.deepEqual([view.game.homeScore, view.game.awayScore, view.game.scoreText], ['10', '8', '10 : 8']);
  assert.equal(view.game.detail, '第 1 節｜進行中｜1/2 12:10');
  assert.deepEqual(view.games.map((g) => g.id), ['game-f', 'game-a', 'game-d', 'game-c', 'game-e', 'game-b', 'game-g']);
  assert.equal(view.games[0].detail, '第 5 節｜已結束｜2026/12/31 18:00', '不同年寫出年份；延長賽照實顯示');
});

test('未開始的場次不寫 0 : 0，寫 VS，也不寫節次', () => {
  const view = scoreView(scoreboardModel([game({ quarter: 1 })], at10()));
  assert.equal(view.reason, 'upcoming');
  assert.equal(view.game.scoreText, 'VS');
  assert.equal(view.game.homeScore, '');
  assert.equal(view.game.started, false);
  assert.equal(view.game.detail, '未開始｜1/2 12:00');
});

test('時間已過還是預定：保留狀態與可切換，加上提示，不當成下一場', () => {
  const view = scoreView(scoreboardModel(demo().games, taipei('2027-01-02T10:01:00')));
  const late = view.games.find((g) => g.id === 'game-d');
  assert.equal(late.hint, STALE_HINT);
  assert.equal(late.statusText, '未開始');
  assert.equal(late.scoreText, 'VS');
  const only = scoreView(scoreboardModel([game({ time: '09:00' })], at10()));
  assert.equal(only.reason, 'stale');
  assert.equal(only.game.hint, STALE_HINT);
});

test('沒有場次：清楚的空狀態，仍標示「手動更新／非即時」', () => {
  const view = scoreView(scoreboardModel([], at10()));
  assert.deepEqual([view.empty, view.index, view.total, view.game, view.position], [true, -1, 0, null, '']);
  assert.equal(view.emptyText, SCORE_EMPTY);
  assert.equal(view.emptyText, '目前沒有場次資料');
  assert.equal(view.notice, '手動更新／非即時');
});

test('外部連結：只有合法 HTTPS 才有網址與網域；其他一律沒有', () => {
  const view = scoreView(scoreboardModel(demo().games, at10()));
  assert.equal(view.games.find((g) => g.id === 'game-e').liveUrl, 'https://example.com/demo/e');
  assert.equal(view.games.find((g) => g.id === 'game-e').host, 'example.com');
  for (const url of ['', 'http://example.com/', 'javascript:alert(1)', 'https://user:pw@example.com/', 'https://exa mple.com', 'data:text/html,x', '//example.com', null, 5]) {
    const g = scoreView(scoreboardModel([game({ liveUrl: url })], at10())).game;
    assert.deepEqual([g.liveUrl, g.host], ['', ''], String(url));
  }
});

test('日期：同一年只寫月/日，不同年寫年份', () => {
  assert.equal(gameDate('2027-01-02', '2027-12-31'), '1/2');
  assert.equal(gameDate('2026-12-31', '2027-01-02'), '2026/12/31');
  assert.equal(gameDate('2028-01-05', '2027-12-31'), '2028/1/5');
});

test('切換：‹ › 依開賽時間前後切換、頭尾相接，每次通知一次；沒有場次或只有一場時不變', () => {
  const state = createScoreState(demo(), { now: at10 });
  const seen = [];
  state.onChange((view) => seen.push(view.game.id));
  for (let i = 0; i < 7; i += 1) assert.equal(state.step(1), true);
  assert.deepEqual(seen, ['game-e', 'game-b', 'game-g', 'game-f', 'game-a', 'game-d', 'game-c']);
  state.step(-1);
  assert.equal(state.view.game.id, 'game-d');
  assert.equal(state.view.priority, 3, '優先的那一場沒有變');
  const empty = createScoreState({ games: [] }, { now: at10 });
  assert.equal(empty.step(1), false);
  assert.equal(empty.view.empty, true);
  const one = createScoreState({ games: [game()] }, { now: at10 });
  assert.equal(one.step(1), false);
  assert.equal(one.view.index, 0);
});

test('切換後停在那一場：時間經過但優先場次沒變時不跳走', () => {
  const clock = fakeClock(at10());
  const state = createScoreState(demo(), clock);
  state.start();
  state.step(1);
  state.step(1);
  assert.equal(state.view.game.id, 'game-b');
  clock.advanceTo(taipei('2027-01-02T10:05:00'));
  assert.equal(state.view.game.id, 'game-b', '10:00 的場次過了時間，但進行中的場次仍是優先');
  assert.equal(state.view.games.find((g) => g.id === 'game-d').hint, STALE_HINT, '提示有更新');
});

test('優先場次換了就回到優先場次：下一場的時間過了，換成再下一場', () => {
  const games = [game({ id: 'a', time: '12:00' }), game({ id: 'b', time: '15:00' }), game({ id: 'c', date: '2027-01-03', time: '09:00' })];
  const clock = fakeClock(at10());
  const state = createScoreState({ games }, clock);
  state.start();
  assert.equal(state.view.game.id, 'a');
  state.step(-1);
  assert.equal(state.view.game.id, 'c');
  clock.advanceTo(taipei('2027-01-02T12:00:59'));
  assert.equal(state.view.game.id, 'c', '開賽那一分鐘仍算還沒到時');
  clock.advanceTo(taipei('2027-01-02T12:01:02'));
  assert.equal(state.view.game.id, 'b', '12:00 的場次時間已過，下一場是 15:00');
  clock.advanceTo(taipei('2027-01-02T15:01:02'));
  assert.equal(state.view.game.id, 'c');
});

test('計時器：只有一個，排在今天下一個開賽時間過後或台灣午夜；不會再變就不排', () => {
  const clock = fakeClock(at10());
  const games = [game({ id: 'a', time: '10:30' }), game({ id: 'b', date: '2027-01-04', time: '09:00' })];
  const state = createScoreState({ games }, clock);
  assert.equal(clock.timers.size, 0, 'start 之前不排');
  state.start();
  assert.equal(clock.timers.size, 1);
  assert.equal([...clock.timers.values()][0].ms, 31 * 60000 + 1000);
  for (let i = 0; i < 5; i += 1) state.refresh();
  assert.equal(clock.timers.size, 1, '重複重算不會累積計時器');
  clock.advanceTo(taipei('2027-01-02T10:31:02'));
  assert.equal(state.view.game.id, 'b');
  assert.equal(clock.timers.size, 1);
  const midnight = [...clock.timers.values()][0];
  assert.equal(new Date(midnight.at).toISOString(), '2027-01-02T16:00:01.000Z', '下一場在別天：排到台灣午夜');
  clock.advanceTo(taipei('2027-01-04T09:01:02'));
  assert.equal(state.view.reason, 'stale');
  assert.equal(clock.timers.size, 0, '沒有預定場了');
  state.stop();

  const none = fakeClock(at10());
  createScoreState({ games: [] }, none).start();
  createScoreState({ games: [game({ status: 'live', quarter: 1 })] }, none).start();
  assert.equal(none.timers.size, 0, '空場次、沒有預定場都不排計時器');
});

test('stop 之後不再重算；23:59 開賽的場次在午夜後才算時間已過', () => {
  const clock = fakeClock(taipei('2027-01-02T23:58:30'));
  const state = createScoreState({ games: [game({ time: '23:59' })] }, clock);
  state.start();
  clock.advanceTo(taipei('2027-01-02T23:59:59'));
  assert.equal(state.view.reason, 'upcoming');
  clock.advanceTo(taipei('2027-01-03T00:00:02'));
  assert.equal(state.view.reason, 'stale');
  const stopped = createScoreState({ games: [game({ time: '23:59' })] }, clock);
  clock.set(taipei('2027-01-02T23:00:00'));
  stopped.start();
  stopped.stop();
  assert.equal(clock.timers.size, 0);
});

test('回到前景：呼叫 refresh 就換成現在該顯示的內容；沒變時不通知', () => {
  const clock = fakeClock(at10());
  const state = createScoreState({ games: [game({ id: 'a' }), game({ id: 'b', date: '2027-01-05' })] }, clock);
  let calls = 0;
  state.onChange(() => { calls += 1; });
  assert.equal(state.refresh(), false);
  clock.set(taipei('2027-01-04T08:00:00')); // 背景放了兩天，計時器沒有跑
  assert.equal(state.refresh(), true);
  assert.equal(state.view.game.id, 'b');
  assert.equal(calls, 1);
});

test('不修改傳入的場次資料', () => {
  const data = demo();
  const before = JSON.stringify(data);
  const state = createScoreState(data, { now: at10 });
  state.step(1);
  state.refresh();
  assert.equal(JSON.stringify(data), before);
});
