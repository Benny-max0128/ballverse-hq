// 第 6A 階段：任務燈號、總覽白板、今日一件事（純邏輯，尚未接上畫面）。
// 規則依 CLAUDE.md 第 7 節；「今天」與天數沿用 taskView.js 的台北日曆天。
// 所有函式都不修改傳入的資料，回傳的都是新物件。

import { daysSince } from './taskView.js';

/** 燈號：圖形＋文字＋天數，不只靠顏色。紅燈稱「久未更新」，避免被誤會成超過截止日。 */
export const SIGNALS = {
  green: { level: 'green', rank: 0, icon: '●', text: '正常' },
  yellow: { level: 'yellow', rank: 1, icon: '▲', text: '注意' },
  red: { level: 'red', rank: 2, icon: '■', text: '久未更新' },
};

/** 超過 7 天（第 8 天起）為黃，超過 14 天（第 15 天起）為紅。 */
export const THRESHOLDS = { yellowAfter: 7, redAfter: 14 };

/** 只有 todo、doing 算未完成；done 一律忽略。 */
export const isOpenTask = (task) => task.status === 'todo' || task.status === 'doing';

/**
 * 未更新天數 → 燈號名稱。
 * 更新日期在今天之後（負數）不算久未更新，維持綠燈；這種資料問題由面板另外提示。
 */
export function levelFor(days) {
  if (days > THRESHOLDS.redAfter) return 'red';
  if (days > THRESHOLDS.yellowAfter) return 'yellow';
  return 'green';
}

/** 單一任務的燈號；done 回傳 null。 */
export function taskSignal(task, today) {
  if (!isOpenTask(task)) return null;
  const days = daysSince(task.updated, today);
  return { level: levelFor(days), days };
}

/** 未更新天數的文字；不顯示負天數（更新日期在今天之後）。 */
export function daysText(days) {
  if (days < 0) return '更新日期在今天之後';
  if (days === 0) return '今天更新';
  return `${days} 天未更新`;
}

/** 燈號文字，例如「▲ 注意｜9 天未更新」「■ 久未更新｜16 天未更新」「● 正常｜沒有未完成任務」。 */
export function signalLabel(level, days) {
  const signal = SIGNALS[level];
  const detail = days === null || days === undefined ? '沒有未完成任務' : daysText(days);
  return `${signal.icon} ${signal.text}｜${detail}`;
}

/** 一個部門的未完成任務列（保留部門與任務在資料檔裡的位置，供穩定排序）。 */
function openRows(department, deptIndex, today) {
  const rows = [];
  department.tasks.forEach((task, taskIndex) => {
    const signal = taskSignal(task, today);
    if (!signal) return;
    rows.push({
      deptId: department.id,
      deptName: department.name,
      deptIndex,
      taskIndex,
      id: task.id,
      title: task.title,
      status: task.status,
      updated: task.updated,
      where: task.where,
      level: signal.level,
      days: signal.days,
    });
  });
  return rows;
}

function allOpenRows(data, today) {
  return data.departments.flatMap((department, deptIndex) => openRows(department, deptIndex, today));
}

/** 未更新天數由大到小；同分依部門順序、再依任務順序。 */
const byDaysThenOrder = (a, b) => b.days - a.days || a.deptIndex - b.deptIndex || a.taskIndex - b.taskIndex;

/**
 * 部門燈號：取最嚴重的燈號，並附上造成這個燈號的任務（天數多的在前）。
 * 沒有未完成任務時是綠燈，days 為 null。
 */
export function departmentSignal(department, today, deptIndex = 0) {
  const rows = openRows(department, deptIndex, today);
  const base = { deptId: department.id, deptName: department.name, openCount: rows.length };
  if (!rows.length) {
    return { ...base, level: 'green', days: null, causes: [], label: signalLabel('green', null) };
  }
  const worst = rows.reduce((top, row) => (SIGNALS[row.level].rank > SIGNALS[top].rank ? row.level : top), 'green');
  const causes = rows.filter((row) => row.level === worst).sort(byDaysThenOrder);
  return { ...base, level: worst, days: causes[0].days, causes, label: signalLabel(worst, causes[0].days) };
}

/** 全公司：五部門燈號（資料檔順序）、各燈號的部門數、未完成任務總數。 */
export function companySignals(data, today) {
  const departments = data.departments.map((department, index) => departmentSignal(department, today, index));
  const counts = { red: 0, yellow: 0, green: 0 };
  for (const department of departments) counts[department.level] += 1;
  return {
    today,
    departments,
    counts,
    openTasks: departments.reduce((sum, department) => sum + department.openCount, 0),
  };
}

/** 總覽白板：所有未完成任務，未更新天數由大到小；同分依部門順序、任務順序。 */
export function boardRows(data, today) {
  return allOpenRows(data, today).sort(byDaysThenOrder);
}

/** 紅優先、黃其次、綠最後；同級選 updated 最舊；再同就依部門順序、任務順序。 */
const byPriority = (a, b) =>
  SIGNALS[b.level].rank - SIGNALS[a.level].rank ||
  (a.updated < b.updated ? -1 : a.updated > b.updated ? 1 : 0) ||
  a.deptIndex - b.deptIndex ||
  a.taskIndex - b.taskIndex;

/** 今日一件事：依上面的規則選一項未完成任務，不隨機；沒有未完成任務時回傳 null。 */
export function todayOne(data, today) {
  const rows = allOpenRows(data, today);
  if (!rows.length) return null;
  return rows.sort(byPriority)[0];
}
