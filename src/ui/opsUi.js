// 第 6B 階段的營運介面（DOM）：進公司摘要、部門門口卡片、老闆室道具按鈕、總覽白板與今日一件事面板。
// 第 6C 階段：記憶小考（quizUi.js）與比分大螢幕（scoreUi.js）用同一個面板外殼（焦點、捲動、關閉、safe area 都一樣）。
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
  quiz: { button: '抽一題', label: '扭蛋機：抽一題記憶小考' },
  score: { button: '看比分', label: '看比分大螢幕' },
  hint: (button) => `按空白鍵或點「${button}」`,
  close: '關閉',
  closePanel: '關閉面板',
  closeSummary: '關閉今日營運摘要',
  boardEmpty: '目前沒有未完成任務 ✓',
  why: '為什麼是它',
  rest: (count) => `其餘 ${count} 項未完成任務在老闆室白板`,
  restAll: (count) => `${count} 項未完成任務列在老闆室白板`,
};

/** 按住 Enter 不放時瀏覽器會一直觸發按鈕：只算第一下（不會連續作答，也不會關了又開）。 */
export function ignoreHeldEnter(node) {
  node.addEventListener('keydown', (event) => {
    if (event.repeat && event.key === 'Enter' && event.target instanceof Element && event.target.closest('button, a')) event.preventDefault();
  });
}

/** 比賽日提示（白板面板與文字版共用的樣子）：小籃球＋文字。 */
export function gameDayNote(gameDay, className) {
  const note = el('p', className);
  const ball = el('span', 'ops-ball');
  ball.setAttribute('aria-hidden', 'true');
  note.append(ball, el('b', '', gameDay.text), `（${gameDay.date}）`);
  return note;
}

/**
 * 門口卡片讓開球球時：卡片和球球之間至少留多少（CSS px）、最窄與最矮到多少（再小就不縮，寧可少列任務）。
 * dockGap：放在球球下方時，卡片上緣和球球範圍之間留的距離（球球範圍已經含鏡頭不動區，球球平常離這條線還有一段距離）。
 */
const FIT = { gap: 8, dockGap: 4, minWidth: 192, minHeight: 72 };
/** 手機橫式（矮）：和 main.css 裡門口卡片任務只列一行的條件相同。 */
export const SHORT_LANDSCAPE = '(orientation: landscape) and (max-height: 500px)';
/** 手機橫式（矮）的左上角至少要能放幾行字才留在左上角：窄卡片裡部門那一行和原因那一行都可能折成兩行。 */
const TOP_LINES = 4;

/**
 * 手機橫式（矮）的門口卡片放哪裡（純函式）：'top' 左上角（原本的位置）或 'dock' 球球下方、搖桿與「看全景」之間。
 * - 左上角夠高（放得下 TOP_LINES 行）→ 左上角，和修正前完全一樣（不再和下方比較，例如 844×390、932×430）。
 * - 左上角太矮時，完整放得下的那邊優先；兩邊都放得下時，選列得比較完整的那邊（先看部門名稱有沒有被「…」截斷，再看列了幾項任務，
 *   最後看有沒有「其餘 N 項」），一樣就放下方（同一個畫面大小，每個門口的卡片位置一致）。
 * - 兩邊都放不下時放下方（下方的範圍本來就避開了球球、搖桿與「看全景」，頂多少列內容，不會蓋到操作）。
 * @param {{ top: DoorFit, dock: DoorFit | null, roomy: boolean }} fit roomy：左上角的高度放得下 TOP_LINES 行
 * @typedef {{ ok: boolean, nameFull: boolean, tasks: number, more: boolean }} DoorFit
 *   ok：完整放得下（沒有被切掉、沒有橫向溢出、沒有超出該位置）；nameFull：部門名稱沒有被截斷；tasks：列了幾項任務；more：有「其餘 N 項」
 * @returns {'top' | 'dock'}
 */
export function pickDoorSpot({ top, dock, roomy }) {
  if (!dock || roomy) return 'top';
  if (top.ok !== dock.ok) return dock.ok ? 'dock' : 'top';
  if (!dock.ok) return 'dock';
  const shown = (f) => [f.nameFull ? 1 : 0, f.tasks, f.more ? 1 : 0];
  const a = shown(dock);
  const b = shown(top);
  for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) return a[i] > b[i] ? 'dock' : 'top';
  return 'dock';
}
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
 *   onOpen: (kind: 'board' | 'today' | 'quiz' | 'score') => void, onClose: () => void, onSummaryClose: () => void,
 *   panels?: Record<string, { content: HTMLElement, actions?: HTMLElement[], closeText?: string }> }} options
 *   panels：自己管理內容的面板（小考、比分）；標題用 setHeader 設定，白板與今日一件事由這裡畫
 */
export function createOpsUi({ shell, hudRoot, touch, onOpen, onClose, onSummaryClose, panels = {} }) {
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

  /** 門口卡片回到沒有縮的樣子（位置交給 CSS）。 */
  function resetDoor() {
    door.style.maxHeight = '';
    door.style.width = '';
    door.style.left = '';
    door.style.bottom = '';
    door.classList.remove('is-compact', 'is-docked');
    renderDoor(doorMax, true);
  }

  /**
   * 放不下時依序縮（順序見 fitDoor 的說明），第一個放得下的就用。
   * nameFirst（球球下方的位置）：先拿掉最後一項任務，再把部門名稱縮成一行——手機橫式下方很矮，部門名稱比多列一項任務重要。
   */
  function shrinkDoor(nameFirst = false) {
    const fits = () => door.scrollHeight <= door.clientHeight + 1;
    if (fits()) return;
    const one = Math.min(1, doorMax);
    /** @type {[number, boolean, boolean][]} [任務數, 其餘 N 項, 名稱縮成一行] */
    const steps = [];
    for (let n = doorMax - 1; n >= 1; n -= 1) steps.push([n, true, false]);
    steps.push([one, false, false]);
    if (nameFirst && one > 0) steps.push([0, false, false]);
    steps.push([one, true, true], [one, false, true], [0, false, true]);
    for (const [n, withMore, compact] of steps) {
      door.classList.toggle('is-compact', compact);
      renderDoor(n, withMore);
      if (fits()) return;
    }
  }

  /**
   * 卡片的畫面位置（client px），扣掉進場動畫的位移：卡片剛出現的 0.2 秒內有 translateY（見 main.css 的 ops-in），
   * getBoundingClientRect 會把位移算進去、差到 4 px；這裡量動畫結束後的位置（進場動畫只有平移）。
   * 只用在手機橫式（矮）選位置；原本的位置（placeDoorTop）照舊，不影響直式、桌面與左上角夠高的橫式。
   */
  function settledDoorRect() {
    const r = door.getBoundingClientRect();
    const t = getComputedStyle(door).transform;
    if (!t || t === 'none') return r;
    const m = new DOMMatrixReadOnly(t);
    return new DOMRect(r.x - m.m41, r.y - m.m42, r.width, r.height);
  }

  /** 卡片縮好之後的樣子：完整放進 box（client px）了沒有、部門名稱有沒有被截斷、列了幾項任務、有沒有「其餘 N 項」。 */
  function doorFit(box) {
    const r = settledDoorRect();
    const name = door.querySelector('.ops-door-name');
    return {
      ok: door.scrollHeight <= door.clientHeight + 1 && door.scrollWidth <= door.clientWidth + 1
        && r.left >= box.x1 - 1 && r.right <= box.x2 + 1 && r.top >= box.y1 - 1 && r.bottom <= box.y2 + 1,
      nameFull: !name || name.scrollWidth <= name.clientWidth + 1,
      tasks: door.querySelectorAll('.ops-door-task').length,
      more: Boolean(door.querySelector('.ops-door-more')),
    };
  }

  /** 原本的位置：直式在搖桿上方（球球下面），橫式在左上角（見 fitDoor）。 */
  function placeDoorTop(avoid, floor) {
    const r = door.getBoundingClientRect();
    if (matchMedia('(orientation: landscape)').matches) {
      if (avoid && r.right > avoid.x1 - FIT.gap && r.top < avoid.y2 && r.bottom > avoid.y1) {
        door.style.width = `${Math.max(FIT.minWidth, Math.floor(avoid.x1 - FIT.gap - r.left))}px`;
      }
      if (floor !== null) door.style.maxHeight = `${Math.max(FIT.minHeight, Math.floor(floor - FIT.gap - r.top))}px`;
    } else if (avoid && r.top < avoid.y2 + FIT.gap && r.left < avoid.x2 && r.right > avoid.x1) {
      door.style.maxHeight = `${Math.max(FIT.minHeight, Math.floor(r.bottom - avoid.y2 - FIT.gap))}px`;
    }
    shrinkDoor();
  }

  /**
   * 手機橫式（矮）的另一個位置：球球範圍下方、搖桿右邊到「看全景」左邊，下緣和「看全景」對齊；卡片在這一段置中、往上長。
   * dock 為量到的範圍（client px，safe area 已經算在搖桿與「看全景」的位置裡）。
   */
  function placeDoorDock(dock) {
    door.classList.add('is-docked');
    const x1 = dock.x1 + FIT.gap;
    const x2 = dock.x2 - FIT.gap;
    const frame = (door.offsetParent ?? hudRoot).getBoundingClientRect();
    const widest = parseFloat(getComputedStyle(door).maxWidth) || Infinity;
    const width = Math.max(0, Math.min(Math.floor(x2 - x1), widest));
    door.style.width = `${width}px`;
    door.style.left = `${Math.round(x1 + (x2 - x1 - width) / 2 - frame.left)}px`;
    door.style.bottom = `${Math.round(frame.bottom - dock.y2)}px`;
    door.style.maxHeight = `${Math.max(0, Math.floor(dock.y2 - dock.y1 - FIT.dockGap))}px`;
    shrinkDoor(true);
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
  ignoreHeldEnter(button);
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
  ignoreHeldEnter(dialog);
  // 鍵盤捲動內容：焦點在面板本身（剛打開時）或內容上，方向鍵、PageUp／PageDown、空白鍵、Home／End 直接捲動內容。
  // 瀏覽器原生的鍵盤捲動只捲焦點所在的元素，剛打開時捲不到內容；原生的平滑捲動在部分環境也會沒有反應。
  // 焦點在 ✕、關閉按鈕上時不處理，空白鍵照常按下按鈕；內容裡的按鈕（小考選項、切換場次）也一樣保留空白鍵。
  dialog.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.target !== dialog && !(event.target instanceof Node && body.contains(event.target))) return;
    if (event.code === 'Space' && event.target instanceof Element && event.target.closest('button')) return;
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
    const nodes = model.gameDay.on ? [gameDayNote(model.gameDay, 'ops-gameday'), chips(counts)] : [chips(counts)];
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

  /** 換上這種面板的內容與下方按鈕。 */
  function mountDialog(model) {
    const panel = panels[dialogKind];
    primary.textContent = panel?.closeText ?? OPS_TEXT.close;
    footer.replaceChildren(...(panel?.actions ?? []), primary);
    if (panel) body.replaceChildren(panel.content);
    else renderDialog(model);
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
     * 手機橫式（矮）另有第二個位置 dock（球球範圍下方、搖桿與「看全景」之間）：左上角太矮（放不下 TOP_LINES 行）時，
     * 兩邊都試，用 pickDoorSpot 選放得比較完整的那邊（直式、桌面與左上角夠高的橫式都不會用到，和原本一樣）；
     * 放在下方時先拿掉最後一項任務、再縮部門名稱（部門名稱完整優先）。
     * 放不下時依序試，第一個放得下的就用：任務少列到剩一項（數量照實寫在「其餘 N 項」）→ 拿掉「其餘 N 項」（部門名稱完整優先）
     * → 部門名稱縮成一行（過長以「…」結尾）、和燈號排同一行，並放回「其餘 N 項」→ 再拿掉「其餘 N 項」→ 拿掉最後一項任務；
     * 部門、燈號、天數、原因一定留著（完整部門名稱在螢幕閱讀器標籤、3D 門牌、白板與文字版）。
     * @param {{ x1: number, y1: number, x2: number, y2: number } | null} avoid 球球可能出現的畫面範圍（client px）
     * @param {number | null} floor 卡片下緣不能超過的位置（搖桿上緣；沒有搖桿為 null）
     * @param {{ x1: number, y1: number, x2: number, y2: number } | null} dock 手機橫式（矮）的第二個位置（client px；
     *   x1＝搖桿右緣、x2＝「看全景」左緣、y1＝球球範圍下緣、y2＝「看全景」下緣）；其他畫面為 null
     */
    fitDoor(avoid, floor = null, dock = null) {
      if (door.hidden || !doorModel) return;
      resetDoor();
      if (!avoid && floor === null) return;
      placeDoorTop(avoid, floor);
      if (!dock) return;
      const r = settledDoorRect();
      const cs = getComputedStyle(door);
      const line = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.4;
      const pad = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
      const gap = parseFloat(cs.rowGap) || 0;
      const room = Math.min(parseFloat(cs.maxHeight) || Infinity, floor === null ? Infinity : floor - FIT.gap - r.top);
      const roomy = room + 1 >= pad + TOP_LINES * line + (TOP_LINES - 1) * gap;
      if (roomy) return;
      const top = doorFit({
        x1: 0,
        y1: 0,
        x2: avoid && r.top < avoid.y2 && r.bottom > avoid.y1 ? avoid.x1 - FIT.gap : innerWidth,
        y2: floor === null ? innerHeight : floor - FIT.gap,
      });
      resetDoor();
      placeDoorDock(dock);
      const low = doorFit({ x1: dock.x1 + FIT.gap, y1: dock.y1 + FIT.dockGap, x2: dock.x2 - FIT.gap, y2: dock.y2 });
      if (pickDoorSpot({ top, dock: low, roomy }) === 'dock') return;
      resetDoor();
      placeDoorTop(avoid, floor);
    },
    /** 門口卡片目前放在哪裡：'top'（原本的位置）或 'dock'（手機橫式的球球下方）；隱藏時為 null。 */
    get doorSpot() {
      if (door.hidden) return null;
      return door.classList.contains('is-docked') ? 'dock' : 'top';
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
      mountDialog(model);
      dialog.hidden = false;
      body.scrollTop = 0;
      dialog.focus({ preventScroll: true });
    },
    /** 小考與比分面板的標題（白板與今日一件事的標題由這裡自己寫）；沒有副標題時不佔位置。 */
    setHeader(text, sub = '') {
      title.textContent = text;
      subtitle.textContent = sub;
    },
    /** 面板開著時資料或日期改變：重畫內容（小考與比分由各自的狀態更新，不在這裡重畫）。 */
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
