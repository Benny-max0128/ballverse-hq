// 第 6B 階段：文字版的「今日營運」：部門燈號與原因、今日一件事、總覽白板（和 3D 畫面同一份內容）。
// 第 6C 階段：今天是比賽日時，最上面多一行「今天有比賽」。
// 3D 無法使用時也會顯示；台灣跨日、回到前景、開啟文字版時由呼叫端重畫。文字一律用 textContent。
import { badge, gameDayNote } from './opsUi.js';

function el(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}

const metaText = (row) => `${row.deptName}｜${row.statusText}｜更新 ${row.updated}（${row.daysText}）`;

function taskItem(row) {
  const item = el('li', 'ops-text-task');
  item.dataset.level = row.level;
  item.append(el('p', 'ops-text-task-title', badge(row, 'ops-badge ops-text-badge'), ` ${row.title}`), el('p', 'ops-text-meta', metaText(row)));
  if (row.where.trim()) item.append(el('p', 'ops-text-meta', `位置：${row.where}`));
  return item;
}

function departmentItem(door) {
  const item = el('li', 'ops-text-dept');
  item.dataset.level = door.level;
  item.append(el('p', 'ops-text-dept-head', el('b', '', door.deptName), ' ', badge(door, 'ops-badge ops-text-badge'), `｜${door.daysText}`));
  if (door.openCount > 0) {
    item.append(el('p', 'ops-text-meta', `原因：${door.reason}`));
    const causes = el('ul', 'ops-text-causes');
    for (const task of door.tasks) causes.append(el('li', '', `${task.title}（${task.statusText}・${task.daysText}）`));
    item.append(causes);
    if (door.others > 0) item.append(el('p', 'ops-text-meta', `另有 ${door.others} 項未完成任務（燈號較輕）`));
  }
  return item;
}

export function createOpsText() {
  const root = el('section', 'card ops-text');
  root.setAttribute('aria-labelledby', 'ops-text-title');
  let renderedFor = null;

  return {
    root,
    /** 目前畫的是哪一份內容（測試用）。 */
    get renderedFor() {
      return renderedFor;
    },
    /** @param {ReturnType<typeof import('../data/opsView.js').opsModel>} model */
    render(model) {
      if (renderedFor === model) return;
      renderedFor = model;
      const title = el('h2', 'ops-text-title', `今日營運（台灣 ${model.today}）`);
      title.id = 'ops-text-title';
      const { summary, doors, board, today1 } = model;

      const departments = el('ul', 'ops-text-depts');
      for (const door of doors.values()) departments.append(departmentItem(door));

      const todayNodes = today1.empty
        ? [el('p', 'ops-text-empty', today1.message)]
        : [
            el('ul', 'ops-text-list', taskItem(today1)),
            el('p', 'ops-text-meta', `為什麼是它：${today1.why}`),
            ...(today1.tie ? [el('p', 'ops-text-meta', today1.tie)] : []),
          ];

      const boardNodes = board.empty
        ? [el('p', 'ops-text-empty', '目前沒有未完成任務 ✓')]
        : [el('p', 'ops-text-meta', board.sortNote), el('ol', 'ops-text-list ops-text-board', ...board.rows.map(taskItem))];

      root.replaceChildren(
        title,
        ...(model.gameDay.on ? [gameDayNote(model.gameDay, 'ops-gameday')] : []),
        el('p', 'ops-text-summary', summary.text.replace(/^今日營運 [^：]+：/, '')),
        el('h3', '', '部門燈號'),
        departments,
        el('h3', '', '今日一件事'),
        ...todayNodes,
        el('h3', '', `總覽白板（未完成 ${board.total} 項）`),
        ...boardNodes,
      );
    },
  };
}
