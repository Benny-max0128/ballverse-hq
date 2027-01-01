// 第 6C 階段：比分大螢幕的顯示內容與目前選的場次（純邏輯，不碰 DOM 與 3D，也不做任何網路請求）。
// 選場規則在 games.js（6A）：進行中 → 最近一場還沒到時的預定場 → 最近結束 → 只剩時間已過的預定場 → 空。
// 牆上的 3D 螢幕、面板與文字版都用同一份 scoreView，所以一定同步；所有比分都標「手動更新／非即時」。
import { scoreboardModel, stepGame, taipeiClock } from './games.js';
import { msIntoTaipeiDay, msUntilNextTaipeiDay, shortDate } from './opsView.js';

export const SCORE_EMPTY = '目前沒有場次資料';
/** 還沒開始的場次沒有比分：不寫 0 : 0，以免被當成真的比分。 */
export const VERSUS = 'VS';

/** 場次日期：和今天同一年只寫月/日，不同年加上年份（跨年時不會看錯）。 */
export function gameDate(date, today) {
  return date.slice(0, 4) === today.slice(0, 4) ? shortDate(date) : `${Number(date.slice(0, 4))}/${shortDate(date)}`;
}

/** 一場比賽的顯示文字。 @param {ReturnType<typeof scoreboardModel>['items'][number]} item */
export function gameView(item, today) {
  const started = item.status !== 'scheduled';
  const quarterText = started ? item.quarterText : '';
  const when = `${gameDate(item.date, today)} ${item.time}`;
  return {
    id: item.id,
    home: item.homeTeam,
    away: item.awayTeam,
    started,
    homeScore: started ? String(item.homeScore) : '',
    awayScore: started ? String(item.awayScore) : '',
    scoreText: started ? `${item.homeScore} : ${item.awayScore}` : VERSUS,
    status: item.status,
    statusText: item.statusText,
    quarterText,
    when,
    detail: [quarterText, item.statusText, when].filter(Boolean).join('｜'),
    hint: item.hint,
    /** 只有合法的 HTTPS 連結才有值（games.js 的 safeLiveUrl）；由使用者自己點開，不抓取內容。 */
    liveUrl: item.liveUrl,
    host: item.liveUrl ? new URL(item.liveUrl).host : '',
  };
}

/** 大螢幕的全部顯示內容；index 為目前顯示第幾場（沒有場次時為 -1）。 */
export function scoreView(model, index = model.current) {
  const games = model.items.map((item) => gameView(item, model.now.date));
  const empty = games.length === 0;
  const at = empty ? -1 : Math.max(0, Math.min(games.length - 1, index));
  return {
    notice: model.notice,
    empty,
    emptyText: SCORE_EMPTY,
    total: games.length,
    index: at,
    /** 依規則優先顯示的是哪一場（切換後可能和 index 不同）與原因。 */
    priority: model.current,
    reason: model.reason,
    position: empty ? '' : `${at + 1}／${games.length} 場`,
    game: empty ? null : games[at],
    games,
  };
}

/** 時間過了開賽那一分鐘之後，多等 1 秒再重算（避免時鐘誤差）。 */
const MARGIN_MS = 1000;

/**
 * 目前大螢幕顯示哪一場。切換後停在那一場，直到依規則優先的場次換了（跨日、開賽時間已過）才回到優先場次。
 * 內容只會在兩種時刻因為時間改變：今天的預定場過了開賽那一分鐘、或台灣跨日；用「一個」計時器排在那時重算，不輪詢。
 * 沒有預定場就不排計時器。回到前景、打開面板時呼叫端會再呼叫 refresh。
 * @param {{ games: object[] }} data company.json
 * @param {{ now?: () => Date, setTimer?: typeof setTimeout, clearTimer?: typeof clearTimeout }} [options]
 */
export function createScoreState(data, { now = () => new Date(), setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  let model = scoreboardModel(data.games, now());
  let index = model.current;
  let view = scoreView(model, index);
  const listeners = new Set();
  let started = false;
  let timer = 0;

  const idAt = (from, at) => from.items[at]?.id ?? null;

  /** 換上新的內容；和現在完全一樣就不通知。 */
  function show(nextView) {
    const same = JSON.stringify(nextView) === JSON.stringify(view);
    view = nextView;
    if (same) return false;
    for (const listener of listeners) listener(view);
    return true;
  }

  /** 下一次內容會因為時間改變還有幾毫秒；不會再變時為 null。 */
  function msUntilChange() {
    const next = model.items.find((item) => item.status === 'scheduled' && !item.stale);
    if (!next) return null;
    const at = now();
    if (next.date > taipeiClock(at).date) return msUntilNextTaipeiDay(at) + MARGIN_MS;
    const [hour, minute] = next.time.split(':').map(Number);
    return Math.max(0, (hour * 60 + minute + 1) * 60000 - msIntoTaipeiDay(at)) + MARGIN_MS;
  }

  function arm() {
    clearTimer(timer);
    timer = 0;
    if (!started) return;
    const ms = msUntilChange();
    if (ms !== null) timer = setTimer(refresh, ms);
  }

  /** 依現在的台灣時間重算；內容有變才回傳 true 並通知。 */
  function refresh() {
    const next = scoreboardModel(data.games, now());
    const moved = idAt(next, next.current) !== idAt(model, model.current);
    const shown = idAt(model, index);
    model = next;
    index = moved ? model.current : model.items.findIndex((item) => item.id === shown);
    const changed = show(scoreView(model, index));
    arm();
    return changed;
  }

  return {
    get view() {
      return view;
    },
    /** 下一次排定的重算（測試用）；沒有排程時為 0。 */
    get timer() {
      return timer;
    },
    refresh,
    /** 切換場次（‹ 為 -1、› 為 1），頭尾相接；沒有場次或只有一場時不變。 */
    step(delta) {
      index = stepGame(model, index, delta);
      return show(scoreView(model, index));
    },
    start() {
      started = true;
      arm();
    },
    stop() {
      started = false;
      clearTimer(timer);
      timer = 0;
    },
    /** 顯示內容改變時通知；回傳取消函式。 */
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
