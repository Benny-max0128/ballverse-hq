// 第 6A 階段：比賽日與數據部比分大螢幕的資料整理（純邏輯，尚未接上畫面）。
// 比分全部來自 company.json，一律標示「手動更新／非即時」；這個模組不做任何網路請求，
// 也不會自動改場次狀態。時間一律用台北時間，比較到分鐘。

import { isHttpsUrl } from './validateCompany.js';

export const SCORE_NOTICE = '手動更新／非即時';
export const STALE_HINT = '時間已過、資料可能未更新';
export const GAME_STATUS_TEXT = { scheduled: '未開始', live: '進行中', finished: '已結束' };

const clockFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Taipei',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** 台灣現在的日期與時間（到分鐘）：{ date: 'YYYY-MM-DD', time: 'HH:mm' }。 */
export function taipeiClock(now = new Date()) {
  const parts = Object.fromEntries(clockFormat.formatToParts(now).map((part) => [part.type, part.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

/** 台灣今天（YYYY-MM-DD）是否在 gameDays 裡。 */
export function isGameDay(data, today) {
  return data.gameDays.includes(today);
}

/** liveUrl 只接受合法的 HTTPS 連結（與資料檢查同一條規則），其他一律當作沒有連結。 */
export function safeLiveUrl(value) {
  return typeof value === 'string' && value !== '' && isHttpsUrl(value) ? value : '';
}

/** 符合條件、開賽時間最晚的一場；同時間取資料檔裡較前面的。 */
function latestIndex(items, match) {
  let best = -1;
  items.forEach((item, index) => {
    if (match(item) && (best === -1 || item.kickoff > items[best].kickoff)) best = index;
  });
  return best;
}

/** 進行中 → 最近一場尚未到時的預定場 → 最近一場已結束 → 只剩時間已過的預定場時取最近的一場 → 空。 */
function choose(items) {
  if (!items.length) return { index: -1, reason: 'empty' };
  const live = items.findIndex((item) => item.status === 'live');
  if (live !== -1) return { index: live, reason: 'live' };
  const upcoming = items.findIndex((item) => item.status === 'scheduled' && !item.stale);
  if (upcoming !== -1) return { index: upcoming, reason: 'upcoming' };
  const finished = latestIndex(items, (item) => item.status === 'finished');
  if (finished !== -1) return { index: finished, reason: 'finished' };
  const stale = latestIndex(items, (item) => item.stale);
  return stale !== -1 ? { index: stale, reason: 'stale' } : { index: -1, reason: 'empty' };
}

/**
 * 比分大螢幕的資料：
 * - items：全部場次，依台北開賽時間排序，同時間依資料檔順序；
 * - current：預設顯示 items 的哪一場，-1 代表沒有場次；
 * - reason：live／upcoming／finished／stale／empty。
 * 時間已過但仍是 scheduled 的場次標 stale 並附提示，照樣可以切換查看，但不會當成下一場，
 * 也不會改它的狀態。開賽那一分鐘仍算尚未到時，下一分鐘起算時間已過。
 */
export function scoreboardModel(games, now = new Date()) {
  const clock = taipeiClock(now);
  const nowKey = `${clock.date} ${clock.time}`;
  const items = games
    .map((game, dataIndex) => {
      const kickoff = `${game.date} ${game.time}`;
      const stale = game.status === 'scheduled' && kickoff < nowKey;
      return {
        id: game.id,
        date: game.date,
        time: game.time,
        homeTeam: game.homeTeam,
        awayTeam: game.awayTeam,
        homeScore: game.homeScore,
        awayScore: game.awayScore,
        quarter: game.quarter,
        quarterText: game.quarter >= 1 ? `第 ${game.quarter} 節` : '',
        status: game.status,
        statusText: GAME_STATUS_TEXT[game.status] ?? '',
        liveUrl: safeLiveUrl(game.liveUrl),
        stale,
        hint: stale ? STALE_HINT : '',
        kickoff,
        dataIndex,
      };
    })
    .sort((a, b) => (a.kickoff < b.kickoff ? -1 : a.kickoff > b.kickoff ? 1 : 0) || a.dataIndex - b.dataIndex);
  const { index, reason } = choose(items);
  return { notice: SCORE_NOTICE, now: clock, items, current: index, reason };
}

/** 切換場次（‹ ›）：頭尾相接；沒有場次時回傳 -1。 */
export function stepGame(model, index, delta) {
  const count = model.items.length;
  if (!count) return -1;
  const from = Number.isInteger(index) && index >= 0 && index < count ? index : 0;
  return (((from + delta) % count) + count) % count;
}
