// 四格面板的資料整理（純邏輯）：全部來自 company.json 的部門資料，不寫死任何公司內容。
// 「今天」與「距更新天數」一律以 Asia/Taipei 的日曆日計算，不用 UTC，也不用累計 24 小時。

export const PANEL_TABS = [
  { id: 'work', label: '我的工作' },
  { id: 'tasks', label: '現在的任務' },
  { id: 'can', label: '我能做什麼' },
  { id: 'improve', label: '可以更好的地方' },
];

/** 任務狀態的顯示順序與文字（狀態值本身由 CLAUDE.md 契約固定為 doing／todo／done）。 */
export const TASK_GROUPS = [
  { status: 'doing', label: '進行中', icon: '◐', empty: '目前沒有進行中的任務' },
  { status: 'todo', label: '待辦', icon: '○', empty: '目前沒有待辦的任務' },
  { status: 'done', label: '已完成', icon: '●', empty: '目前沒有已完成的任務' },
];

export const EMPTY_TEXT = {
  where: '沒有公開的位置',
  tasks: '目前沒有任務',
  canDo: '目前沒有資料',
  improve: '目前沒有資料',
};

const taipeiParts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' });

/** 台灣目前的日曆日期 YYYY-MM-DD。 */
export function taipeiToday(now = new Date()) {
  const parts = Object.fromEntries(taipeiParts.formatToParts(now).map((part) => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

const dayNumber = (date) => {
  const [y, m, d] = date.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / 86400000;
};

/** 從 updated 到 today 經過的日曆天數（今天更新＝0；更新日期在未來為負數）。 */
export function daysSince(updated, today) {
  return dayNumber(today) - dayNumber(updated);
}

export function ageText(days) {
  if (days < 0) return '更新日期在今天之後，請確認資料';
  if (days === 0) return '今天更新';
  return `${days} 天前更新`;
}

/** 任務依 doing／todo／done 分組（組內保持 company.json 的順序），每項附上距更新天數。 */
export function groupTasks(tasks, today) {
  return TASK_GROUPS.map((group) => ({
    ...group,
    items: tasks
      .filter((task) => task.status === group.status)
      .map((task) => {
        const days = daysSince(task.updated, today);
        return { id: task.id, title: task.title, updated: task.updated, where: task.where, days, age: ageText(days) };
      }),
  }));
}

/** 四格面板內容：我的工作（job、where）、現在的任務、我能做什麼（canDo）、可以更好的地方（improve）。 */
export function panelModel(department, today) {
  return {
    today,
    work: { job: department.job, where: department.where },
    tasks: groupTasks(department.tasks, today),
    taskCount: department.tasks.length,
    canDo: department.canDo,
    improve: department.improve,
  };
}
