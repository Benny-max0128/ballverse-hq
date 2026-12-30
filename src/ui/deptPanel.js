// 部門四格面板（唯讀分頁）：我的工作、現在的任務、我能做什麼、可以更好的地方。
// 文字一律用 textContent 寫入；內容由 data/taskView.js 從 company.json 整理而來。
import { EMPTY_TEXT, PANEL_TABS } from '../data/taskView.js';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function list(items, empty) {
  if (items.length === 0) return el('p', 'panel-empty', empty);
  const ul = el('ul', 'panel-list');
  for (const item of items) ul.append(el('li', '', item));
  return ul;
}

function renderWork(model) {
  const box = el('div', 'panel-section');
  box.append(el('p', 'panel-job', model.work.job), el('h3', 'panel-subhead', '位置'), list(model.work.where, EMPTY_TEXT.where));
  return box;
}

function renderTasks(model) {
  const box = el('div', 'panel-section');
  box.append(el('p', 'panel-today', `今天：${model.today}（台灣日期）`));
  if (model.taskCount === 0) {
    box.append(el('p', 'panel-empty', EMPTY_TEXT.tasks));
    return box;
  }
  for (const group of model.tasks) {
    const head = el('h3', `panel-subhead task-group task-group-${group.status}`);
    const icon = el('span', '', group.icon);
    icon.setAttribute('aria-hidden', 'true');
    head.append(icon, ` ${group.label}（${group.items.length}）`);
    box.append(head);
    if (group.items.length === 0) {
      box.append(el('p', 'panel-empty', group.empty));
      continue;
    }
    const ul = el('ul', 'panel-tasks');
    for (const item of group.items) {
      const li = el('li', 'panel-task');
      li.append(el('p', 'panel-task-title', item.title));
      const meta = el('p', 'panel-task-meta');
      const time = el('time', '', item.updated);
      time.dateTime = item.updated;
      meta.append('更新日期：', time, `（${item.age}）`);
      li.append(meta);
      li.append(el('p', 'panel-task-meta panel-task-where', `位置：${item.where.trim() ? item.where : EMPTY_TEXT.where}`));
      ul.append(li);
    }
    box.append(ul);
  }
  return box;
}

const renderers = {
  work: renderWork,
  tasks: renderTasks,
  can: (model) => list(model.canDo, EMPTY_TEXT.canDo),
  improve: (model) => list(model.improve, EMPTY_TEXT.improve),
};

/** @param {{ onChange?: () => void }} [options] 內容或可見狀態改變時通知外面（版面要重算）。 */
export function createDeptPanel({ onChange } = {}) {
  const root = el('div', 'dept-panel');
  root.hidden = true;
  const tabList = el('div', 'panel-tabs');
  tabList.setAttribute('role', 'tablist');
  tabList.setAttribute('aria-label', '部門資料');
  const body = el('div', 'panel-body');
  body.setAttribute('role', 'tabpanel');
  body.tabIndex = 0;
  root.append(tabList, body);

  let model = null;
  let selected = PANEL_TABS[0].id;
  const tabs = new Map();
  for (const tab of PANEL_TABS) {
    const button = el('button', 'panel-tab', tab.label);
    button.type = 'button';
    button.id = `panel-tab-${tab.id}`;
    button.setAttribute('role', 'tab');
    button.addEventListener('click', () => select(tab.id));
    tabs.set(tab.id, button);
    tabList.append(button);
  }

  function select(id, { focus = false } = {}) {
    if (!model || !tabs.has(id)) return;
    selected = id;
    for (const [tabId, button] of tabs) {
      const on = tabId === id;
      button.setAttribute('aria-selected', String(on));
      button.tabIndex = on ? 0 : -1;
      button.classList.toggle('is-selected', on);
    }
    body.setAttribute('aria-labelledby', `panel-tab-${id}`);
    body.replaceChildren(renderers[id](model));
    body.scrollTop = 0;
    if (focus) tabs.get(id).focus({ preventScroll: true });
    onChange?.();
  }

  // 方向鍵／Home／End 切換分頁（左右兩側循環）
  tabList.addEventListener('keydown', (event) => {
    const ids = PANEL_TABS.map((tab) => tab.id);
    const at = ids.indexOf(selected);
    let next = null;
    if (event.key === 'ArrowRight') next = ids[(at + 1) % ids.length];
    else if (event.key === 'ArrowLeft') next = ids[(at - 1 + ids.length) % ids.length];
    else if (event.key === 'Home') next = ids[0];
    else if (event.key === 'End') next = ids[ids.length - 1];
    if (next) {
      event.preventDefault();
      select(next, { focus: true });
    }
  });

  return {
    root,
    body,
    tabs,
    get visible() {
      return !root.hidden;
    },
    get selected() {
      return selected;
    },
    show(value) {
      model = value;
      root.hidden = false;
      select(PANEL_TABS[0].id);
    },
    select,
    hide() {
      const was = !root.hidden;
      root.hidden = true;
      model = null;
      body.replaceChildren();
      if (was) onChange?.();
    },
  };
}
