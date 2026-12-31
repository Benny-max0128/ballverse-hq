// 第 6B 階段的營運介面（DOM）：進公司摘要、部門門口卡片、老闆室道具按鈕、總覽白板與今日一件事面板。
// 文字一律用 textContent 寫入，不解析 HTML；內容全部由 data/opsView.js 從 company.json 整理而來。
// 摘要與門口卡片只顯示資訊（不接收點擊、不搶焦點）；摘要只有 ✕ 可以點。

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== '') node.textContent = text;
  return node;
}

export const OPS_TEXT = {
  board: { button: '看白板', label: '看總覽白板', title: '總覽白板' },
  today: { button: '今日一件事', label: '看今日一件事', title: '今日一件事' },
  hint: (button) => `按空白鍵或點「${button}」`,
  close: '關閉',
  closePanel: '關閉面板',
  closeSummary: '關閉今日營運摘要',
  boardEmpty: '目前沒有未完成任務 ✓',
  why: '為什麼是它',
  rest: (count) => `其餘 ${count} 項未完成任務在老闆室白板`,
  restAll: (count) => `${count} 項未完成任務列在老闆室白板`,
};

/** 門口卡片讓開球球時：卡片和球球之間至少留多少（CSS px）、最窄與最矮到多少（再小就不縮，寧可少列任務）。 */
const FIT = { gap: 8, minWidth: 192, minHeight: 72 };
/** 面板內容的鍵盤捲動：方向鍵一次捲動的距離（px）；PageUp／PageDown 捲一頁少這個距離。 */
const KEY_SCROLL = { line: 40 };

/** 燈號標籤：圖形＋文字（圖形不唸出來，文字就是意思）。 */
export function badge(model, className = 'ops-badge') {
  const node = el('span', className);
  node.dataset.level = model.level;
  const icon = el('span', 'ops-icon', model.icon);
  icon.setAttribute('aria-hidden', 'true');
  node.append(icon, model.word);
  return node;
}

function chips(items) {
  const list = el('ul', 'ops-chips');
  for (const item of items) {
    const chip = el('li', 'ops-chip');
    chip.dataset.level = item.level;
    const icon = el('span', 'ops-icon', item.icon);
    icon.setAttribute('aria-hidden', 'true');
    chip.append(icon, `${item.word} `, el('b', 'ops-chip-count', String(item.count)));
    list.append(chip);
  }
  return list;
}

const LEVEL_WORDS = [
  ['red', '■', '久未更新'],
  ['yellow', '▲', '注意'],
  ['green', '●', '正常'],
];

/** 任務的「部門｜狀態｜更新日期」（狀態與日期不在中間斷行；部門名稱可能很長，可以換行）。 */
function meta(row) {
  const node = el('p', 'ops-row-meta');
  node.append(row.deptName, '｜', el('span', 'ops-nowrap', row.statusText), '｜', el('span', 'ops-nowrap', `更新 ${row.updated}`));
  return node;
}

function taskRow(row) {
  const item = el('li', 'ops-row');
  item.dataset.level = row.level;
  const head = el('p', 'ops-row-head');
  head.append(badge(row), el('span', 'ops-row-days', row.daysText));
  item.append(head, el('p', 'ops-row-title', row.title), meta(row));
  if (row.where.trim()) item.append(el('p', 'ops-row-where', `位置：${row.where}`));
  return item;
}

/**
 * @param {{ shell: HTMLElement, hudRoot: HTMLElement, touch: boolean,
 *   onOpen: (kind: 'board' | 'today') => void, onClose: () => void, onSummaryClose: () => void }} options
 */
export function createOpsUi({ shell, hudRoot, touch, onOpen, onClose, onSummaryClose }) {
  // ---------- 進公司摘要 ----------
  const summary = el('section', 'ops-summary');
  summary.hidden = true;
  summary.setAttribute('aria-label', '今日營運摘要');
  const summaryBody = el('div', 'ops-summary-body');
  summaryBody.setAttribute('role', 'status');
  summaryBody.setAttribute('aria-live', 'polite');
  const summaryClose = el('button', 'ops-summary-close', '✕');
  summaryClose.type = 'button';
  summaryClose.setAttribute('aria-label', OPS_TEXT.closeSummary);
  summary.append(summaryBody, summaryClose);
  summaryClose.addEventListener('click', () => onSummaryClose());

  // ---------- 部門門口卡片 ----------
  const door = el('section', 'ops-door');
  door.hidden = true;
  door.setAttribute('role', 'status');
  door.setAttribute('aria-live', 'polite');
  let doorKey = '';
  let doorModel = null;
  let doorMax = 0;

  /** 畫門口卡片：列出前 count 項造成燈號的任務；more 為 false 時不寫「其餘 N 項在白板」（內容沒變就不重畫）。 */
  function renderDoor(count, more = true) {
    const model = doorModel;
    const key = `${model.deptId}:${model.level}:${model.daysText}:${model.openCount}:${count}:${more}:${model.tasks.map((task) => `${task.id}/${task.days}`).join(',')}`;
    if (key === doorKey) return;
    doorKey = key;
    const head = el('p', 'ops-door-head');
    const level = el('span', 'ops-door-level');
    level.append(badge(model), el('span', 'ops-door-days', `｜${model.daysText}`));
    head.append(el('span', 'ops-door-name', model.deptName), level);
    const nodes = [head];
    if (model.openCount > 0) {
      nodes.push(el('p', 'ops-door-reason', `原因：${model.reason}`));
      if (count > 0) {
        const list = el('ul', 'ops-door-tasks');
        for (const task of model.tasks.slice(0, count)) {
          const item = el('li', 'ops-door-task');
          item.append(el('span', 'ops-door-task-meta', `${task.statusText}・${task.daysText}｜`), el('span', 'ops-door-task-title', task.title));
          list.append(item);
        }
        nodes.push(list);
      }
      const rest = model.openCount - count;
      if (rest > 0 && more) nodes.push(el('p', 'ops-door-more', count > 0 ? OPS_TEXT.rest(rest) : OPS_TEXT.restAll(rest)));
    }
    door.replaceChildren(...nodes);
    door.setAttribute('aria-label', `${model.deptName}：${model.headline}`);
  }

  // 摘要與門口卡片放在遊戲介面裡、提示訊息之前：提示訊息（進門、走不到）永遠疊在上面
  const toast = hudRoot.querySelector('.hud-toast');
  hudRoot.insertBefore(summary, toast);
  hudRoot.insertBefore(door, toast);

  // ---------- 老闆室道具按鈕（和聊天鍵同一個位置、同樣大小） ----------
  const prompt = el('div', 'ops-prompt');
  prompt.hidden = true;
  const hint = el('p', 'ops-hint');
  hint.hidden = touch;
  const button = el('button', 'hud-button ops-button');
  button.type = 'button';
  prompt.append(hint, button);
  let promptKind = null;
  button.addEventListener('click', () => {
    if (promptKind) onOpen(promptKind);
  });

  // ---------- 白板與今日一件事面板 ----------
  const dialog = el('section', 'ops-dialog');
  dialog.hidden = true;
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'false');
  dialog.tabIndex = -1;
  const header = el('div', 'ops-header');
  const title = el('h2', 'ops-title');
  title.id = 'ops-title';
  const subtitle = el('p', 'ops-subtitle');
  const close = el('button', 'ops-close', '✕');
  close.type = 'button';
  close.setAttribute('aria-label', OPS_TEXT.closePanel);
  header.append(title, subtitle, close);
  dialog.setAttribute('aria-labelledby', title.id);
  const body = el('div', 'ops-body');
  body.tabIndex = 0;
  body.setAttribute('aria-label', '面板內容');
  const footer = el('div', 'ops-footer');
  const primary = el('button', 'ops-primary', OPS_TEXT.close);
  primary.type = 'button';
  footer.append(primary);
  dialog.append(header, body, footer);
  close.addEventListener('click', () => onClose());
  primary.addEventListener('click', () => onClose());
  // 鍵盤捲動內容：焦點在面板本身（剛打開時）或內容上，方向鍵、PageUp／PageDown、空白鍵、Home／End 直接捲動內容。
  // 瀏覽器原生的鍵盤捲動只捲焦點所在的元素，剛打開時捲不到內容；原生的平滑捲動在部分環境也會沒有反應。
  // 焦點在 ✕、關閉按鈕上時不處理，空白鍵照常按下按鈕。
  dialog.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.target !== dialog && !(event.target instanceof Node && body.contains(event.target))) return;
    const page = Math.max(KEY_SCROLL.line, body.clientHeight - KEY_SCROLL.line);
    const steps = {
      ArrowDown: KEY_SCROLL.line,
      ArrowUp: -KEY_SCROLL.line,
      PageDown: page,
      PageUp: -page,
      Space: event.shiftKey ? -page : page,
    };
    let top;
    if (event.code in steps) top = body.scrollTop + steps[event.code];
    else if (event.code === 'Home') top = 0;
    else if (event.code === 'End') top = body.scrollHeight;
    else return;
    event.preventDefault();
    body.scrollTop = top;
  });
  let dialogKind = null;

  shell.append(prompt, dialog);

  function renderBoard(model) {
    const board = model.board;
    title.textContent = OPS_TEXT.board.title;
    subtitle.textContent = `${board.date}（台灣）｜未完成 ${board.total} 項`;
    const counts = LEVEL_WORDS.map(([level, icon, word]) => ({ level, icon, word, count: board.counts[level] }));
    const nodes = [chips(counts)];
    if (board.empty) nodes.push(el('p', 'ops-empty', OPS_TEXT.boardEmpty));
    else {
      nodes.push(el('p', 'ops-note', board.sortNote));
      const list = el('ol', 'ops-list');
      for (const row of board.rows) list.append(taskRow(row));
      nodes.push(list);
    }
    body.replaceChildren(...nodes);
  }

  function renderToday(model) {
    const today = model.today1;
    title.textContent = OPS_TEXT.today.title;
    subtitle.textContent = `${today.date}（台灣）`;
    if (today.empty) {
      body.replaceChildren(el('p', 'ops-empty ops-today-empty', today.message));
      return;
    }
    const card = el('div', 'ops-today');
    card.dataset.level = today.level;
    const head = el('p', 'ops-row-head');
    head.append(badge(today), el('span', 'ops-row-days', today.daysText));
    card.append(head, el('p', 'ops-today-title', today.title), meta(today));
    if (today.where.trim()) card.append(el('p', 'ops-row-where', `位置：${today.where}`));
    const nodes = [card, el('h3', 'ops-subhead', OPS_TEXT.why), el('p', 'ops-why', today.why)];
    if (today.tie) nodes.push(el('p', 'ops-tie', today.tie));
    body.replaceChildren(...nodes);
  }

  function renderDialog(model) {
    if (dialogKind === 'board') renderBoard(model);
    else if (dialogKind === 'today') renderToday(model);
  }

  return {
    summary,
    summaryClose,
    door,
    prompt,
    button,
    dialog,
    body,
    closeButton: close,
    primary,

    /** 進公司摘要（今天日期＋紅黃綠部門數＋一句提示）。 */
    showSummary(model) {
      summary.hidden = false;
      const head = el('p', 'ops-summary-title', model.title);
      summaryBody.replaceChildren(head, chips(model.chips), el('p', 'ops-summary-hint', model.hint));
      summaryBody.setAttribute('aria-label', model.text);
    },
    hideSummary() {
      summary.hidden = true;
    },
    get summaryVisible() {
      return !summary.hidden;
    },

    /**
     * 門口卡片：部門名稱、燈號（圖形＋文字＋天數）、原因與造成燈號的任務。
     * @param {ReturnType<typeof import('../data/opsView.js').doorModel>} model
     * @param {number} limit 最多列出幾項任務（矮螢幕少一點）
     */
    showDoor(model, limit) {
      doorModel = model;
      doorMax = Math.min(limit, model.tasks.length);
      door.hidden = false;
      door.dataset.level = model.level;
      renderDoor(doorMax);
    },
    /**
     * 讓門口卡片不蓋到球球：直式卡片在搖桿上方（球球下面），頂端不超過球球範圍的下緣；
     * 橫式卡片在左上角，寬度不超過球球範圍的左緣、下緣不超過搖桿。
     * 放不下時依序試，第一個放得下的就用：任務少列到剩一項（數量照實寫在「其餘 N 項」）→ 拿掉「其餘 N 項」（部門名稱完整優先）
     * → 部門名稱縮成一行（過長以「…」結尾）、和燈號排同一行，並放回「其餘 N 項」→ 再拿掉「其餘 N 項」→ 拿掉最後一項任務；
     * 部門、燈號、天數、原因一定留著（完整部門名稱在螢幕閱讀器標籤、3D 門牌、白板與文字版）。
     * @param {{ x1: number, y1: number, x2: number, y2: number } | null} avoid 球球可能出現的畫面範圍（client px）
     * @param {number | null} floor 卡片下緣不能超過的位置（搖桿上緣；沒有搖桿為 null）
     */
    fitDoor(avoid, floor = null) {
      if (door.hidden || !doorModel) return;
      door.style.maxHeight = '';
      door.style.width = '';
      door.classList.remove('is-compact');
      renderDoor(doorMax, true);
      if (!avoid && floor === null) return;
      const r = door.getBoundingClientRect();
      if (matchMedia('(orientation: landscape)').matches) {
        if (avoid && r.right > avoid.x1 - FIT.gap && r.top < avoid.y2 && r.bottom > avoid.y1) {
          door.style.width = `${Math.max(FIT.minWidth, Math.floor(avoid.x1 - FIT.gap - r.left))}px`;
        }
        if (floor !== null) door.style.maxHeight = `${Math.max(FIT.minHeight, Math.floor(floor - FIT.gap - r.top))}px`;
      } else if (avoid && r.top < avoid.y2 + FIT.gap && r.left < avoid.x2 && r.right > avoid.x1) {
        door.style.maxHeight = `${Math.max(FIT.minHeight, Math.floor(r.bottom - avoid.y2 - FIT.gap))}px`;
      }
      const fits = () => door.scrollHeight <= door.clientHeight + 1;
      if (fits()) return;
      const one = Math.min(1, doorMax);
      /** @type {[number, boolean, boolean][]} [任務數, 其餘 N 項, 名稱縮成一行] */
      const steps = [];
      for (let n = doorMax - 1; n >= 1; n -= 1) steps.push([n, true, false]);
      steps.push([one, false, false], [one, true, true], [one, false, true], [0, false, true]);
      for (const [n, withMore, compact] of steps) {
        door.classList.toggle('is-compact', compact);
        renderDoor(n, withMore);
        if (fits()) return;
      }
    },
    hideDoor() {
      door.hidden = true;
    },
    get doorVisible() {
      return !door.hidden;
    },
    /** 門口卡片目前的位置（client px；隱藏時為 null）。 */
    get doorRect() {
      if (door.hidden) return null;
      const r = door.getBoundingClientRect();
      return r.width ? r : null;
    },

    /** 道具按鈕；kind 為 null 時隱藏。 */
    setPrompt(kind) {
      promptKind = kind;
      prompt.hidden = !kind;
      if (!kind) return;
      const text = OPS_TEXT[kind];
      button.textContent = text.button;
      button.setAttribute('aria-label', text.label);
      hint.textContent = OPS_TEXT.hint(text.button);
    },
    get promptKind() {
      return promptKind;
    },

    openDialog(kind, model) {
      dialogKind = kind;
      dialog.dataset.kind = kind;
      renderDialog(model);
      dialog.hidden = false;
      body.scrollTop = 0;
      dialog.focus({ preventScroll: true });
    },
    /** 面板開著時資料或日期改變：重畫內容。 */
    updateDialog(model) {
      if (dialogKind) renderDialog(model);
    },
    closeDialog() {
      dialogKind = null;
      dialog.hidden = true;
    },
    get dialogKind() {
      return dialogKind;
    },
    get rect() {
      return dialog.hidden ? null : dialog.getBoundingClientRect();
    },
    dispose() {
      summary.remove();
      door.remove();
      prompt.remove();
      dialog.remove();
    },
  };
}
