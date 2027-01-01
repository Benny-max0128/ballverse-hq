// 第 6B 階段：營運畫面用的文字模型（純邏輯）；第 6C 階段加入比賽日提示。
// 燈號、白板排序與今日一件事的規則都在 ops.js（6A）；這裡只把結果整理成畫面、文字版與 3D 牌子要顯示的內容。
// 全部來自 company.json，不寫死任何公司內容；不修改傳入的資料。
import { isGameDay } from './games.js';
import { SIGNALS, THRESHOLDS, boardRows, companySignals, daysText, todayOne } from './ops.js';
import { TASK_GROUPS, taipeiToday } from './taskView.js';

/** 任務狀態的中文（沿用四格面板的用詞）。 */
export const STATUS_TEXT = Object.fromEntries(TASK_GROUPS.map((group) => [group.status, group.label]));

/** 2026-12-31 → 12/31 */
export function shortDate(date) {
  const [, month, day] = date.split('-');
  return `${Number(month)}/${Number(day)}`;
}

/** 燈號的圖形與文字（不只靠顏色）。 */
export function signalBadge(level) {
  const signal = SIGNALS[level];
  return { level, icon: signal.icon, word: signal.text };
}

/** 一列任務的顯示內容。 */
export function taskLine(row) {
  return {
    id: row.id,
    deptId: row.deptId,
    deptName: row.deptName,
    title: row.title,
    status: row.status,
    statusText: STATUS_TEXT[row.status] ?? row.status,
    updated: row.updated,
    where: row.where,
    days: row.days,
    daysText: daysText(row.days),
    ...signalBadge(row.level),
  };
}

/** 部門燈號的原因（一句話）。 */
export function reasonText(signal) {
  if (signal.openCount === 0) return '沒有未完成任務';
  const count = signal.causes.length;
  if (signal.level === 'red') return `${count} 項任務超過 ${THRESHOLDS.redAfter} 天未更新`;
  if (signal.level === 'yellow') return `${count} 項任務超過 ${THRESHOLDS.yellowAfter} 天未更新`;
  return `未完成任務都在 ${THRESHOLDS.yellowAfter} 天內有更新`;
}

/**
 * 門口卡片：燈號、原因與造成燈號的任務（天數多的在前；畫面依高度決定顯示幾項）。
 * @param {ReturnType<typeof import('./ops.js').departmentSignal>} signal
 */
export function doorModel(signal) {
  return {
    deptId: signal.deptId,
    deptName: signal.deptName,
    ...signalBadge(signal.level),
    days: signal.days,
    daysText: signal.days === null ? '沒有未完成任務' : daysText(signal.days),
    headline: signal.label,
    openCount: signal.openCount,
    reason: reasonText(signal),
    tasks: signal.causes.map(taskLine),
    /** 其他未完成、但不是造成燈號的任務數（燈號較輕）。 */
    others: signal.openCount - signal.causes.length,
  };
}

/** 燈號由重到輕的顯示順序。 */
export const LEVEL_ORDER = ['red', 'yellow', 'green'];

/** 進公司摘要：今天（台灣日期）與五部門紅／黃／綠的部門數。 */
export function summaryModel(signals) {
  const date = shortDate(signals.today);
  const chips = LEVEL_ORDER.map((level) => ({ ...signalBadge(level), count: signals.counts[level] }));
  return {
    today: signals.today,
    date,
    counts: { ...signals.counts },
    chips,
    /** 數字是部門數（白板上的數字是任務數），所以標明「部門燈號」。 */
    title: `今日營運 ${date}｜部門燈號`,
    /** 給螢幕閱讀器與文字版的一句話。 */
    text: `今日營運 ${date}（台灣）：部門燈號 ${chips.map((chip) => `${chip.icon} ${chip.word} ${chip.count}`).join('、')}`,
    hint: '走近部門門口看原因，老闆室看總覽白板',
  };
}

/** 總覽白板：所有未完成任務（排序在 ops.js），以及各燈號的任務數。 */
export function boardModel(data, today) {
  const rows = boardRows(data, today).map(taskLine);
  const counts = { red: 0, yellow: 0, green: 0 };
  for (const row of rows) counts[row.level] += 1;
  return {
    today,
    date: shortDate(today),
    rows,
    total: rows.length,
    counts,
    empty: rows.length === 0,
    maxDaysText: rows.length ? rows[0].daysText : '',
    sortNote: '依未更新天數由多到少；天數相同依部門、任務在資料檔的順序',
  };
}

const WHY = {
  red: `先處理「${SIGNALS.red.text}」的任務，其中更新日期最舊的一項`,
  yellow: `沒有「${SIGNALS.red.text}」的任務，先處理「${SIGNALS.yellow.text}」中更新日期最舊的一項`,
  green: `所有未完成任務都在 ${THRESHOLDS.yellowAfter} 天內有更新，先處理更新日期最舊的一項`,
};

/** 今日一件事：依 ops.js 的規則選出一項（不隨機），附上「為什麼是它」；沒有待辦時是完成狀態。 */
export function todayModel(data, today) {
  const pick = todayOne(data, today);
  if (!pick) {
    return { today, date: shortDate(today), empty: true, message: '目前沒有未完成任務，全部都完成了！' };
  }
  const ties = boardRows(data, today).filter((row) => row.level === pick.level && row.updated === pick.updated).length - 1;
  return {
    today,
    date: shortDate(today),
    empty: false,
    ...taskLine(pick),
    why: WHY[pick.level],
    tie: ties > 0 ? `另有 ${ties} 項同一天更新，依部門、任務在資料檔的順序取第一項` : '',
  };
}

/** 比賽日的提示文字（白板、文字版與 3D 橫幅共用）。 */
export const GAME_DAY_TEXT = '今天有比賽';

/**
 * 比賽日：台灣今天在 gameDays 裡才有提示（球場亮燈、白板與文字版各一行）。
 * 不在裡面時只是沒有提示，不寫「今天沒有比賽」——gameDays 還沒填也是空的，不能當成確定沒有比賽。
 */
export function gameDayModel(data, today) {
  const on = isGameDay(data, today);
  return { on, today, date: shortDate(today), text: on ? GAME_DAY_TEXT : '' };
}

/**
 * 一次算好全部營運畫面要用的內容（同一天、同一份資料結果固定）。
 * @returns {{ today: string, signals: object, summary: object, doors: Map<string, object>, board: object, today1: object, gameDay: object }}
 */
export function opsModel(data, today) {
  const signals = companySignals(data, today);
  return {
    today,
    signals,
    summary: summaryModel(signals),
    doors: new Map(signals.departments.map((signal) => [signal.deptId, doorModel(signal)])),
    board: boardModel(data, today),
    today1: todayModel(data, today),
    gameDay: gameDayModel(data, today),
  };
}

const taipeiClock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Taipei', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });

/** 台灣今天從午夜起已經過了幾毫秒；用時區資料計算，不寫死時差。 */
export function msIntoTaipeiDay(now = new Date()) {
  const parts = Object.fromEntries(taipeiClock.formatToParts(now).map((part) => [part.type, Number(part.value)]));
  return ((parts.hour * 60 + parts.minute) * 60 + parts.second) * 1000 + (now.getTime() % 1000 + 1000) % 1000;
}

/** 距離台灣下一個日曆日（午夜）還有幾毫秒。 */
export function msUntilNextTaipeiDay(now = new Date()) {
  return Math.max(0, 86400000 - msIntoTaipeiDay(now));
}

/**
 * 營運內容的狀態：同一天只算一次；台灣跨日、回到前景、開面板時呼叫 refresh 重算。
 * 跨日用「一個」計時器排在下一個台灣午夜（不輪詢）；畫面在背景時計時器可能延後，回前景會再重算。
 * @param {object} data company.json
 * @param {{ today?: () => string, now?: () => Date, setTimer?: typeof setTimeout, clearTimer?: typeof clearTimeout }} [options]
 */
export function createOpsState(data, { today = () => taipeiToday(), now = () => new Date(), setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  let model = opsModel(data, today());
  const listeners = new Set();
  let timer = 0;
  let refreshes = 0;

  function refresh() {
    refreshes += 1;
    const date = today();
    if (date === model.today) return false;
    model = opsModel(data, date);
    for (const listener of listeners) listener(model);
    return true;
  }

  function arm() {
    clearTimer(timer);
    // 午夜後多等 1 秒，避免時鐘誤差讓日期還沒換過去
    timer = setTimer(() => {
      refresh();
      arm();
    }, msUntilNextTaipeiDay(now()) + 1000);
  }

  return {
    get model() {
      return model;
    },
    get refreshes() {
      return refreshes;
    },
    refresh,
    /** 開始排程台灣午夜的重算。 */
    start() {
      arm();
    },
    stop() {
      clearTimer(timer);
      timer = 0;
    },
    /** 內容（日期）改變時通知；回傳取消函式。 */
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
