// 第 6C 階段：記憶小考的介面（DOM）：扭蛋轉動 → 題目與選項 → 立即判定 → 再抽一題，以及統計與重設（再確認一次）。
// 流程與統計在 data/quizSession.js；題目、選項、部門名稱全部來自 company.json，一律用 textContent 寫入。
// 對錯同時用圖示、文字與框線表示，不只靠顏色。減少動態時：扭蛋不轉、直接出題，彩帶改成不會動的徽章。
// 3D 面板（opsHub.js）和文字版共用這個元件，兩邊是同一份統計。
import { ignoreHeldEnter } from './opsUi.js';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== '') node.textContent = text;
  return node;
}

export const QUIZ_TEXT = {
  title: '記憶小考',
  spinning: '扭蛋轉動中…',
  pick: '選一個答案',
  right: '答對了！',
  wrong: (answer) => `答錯了，正確答案是：${answer}`,
  rightNote: '正確答案',
  wrongNote: '你選的答案',
  draw: '抽一題',
  again: '再抽一題',
  end: '結束',
  options: '選項',
  empty: '目前沒有題目',
  reset: '重設統計',
  confirm: '確定要清除這台裝置上的作答紀錄？',
  confirmYes: '確定清除',
  confirmNo: '取消',
  cleared: '作答紀錄已清除',
  notSaved: '這台裝置目前無法保存紀錄，關閉或重新整理頁面後會歸零。',
  pool: (count) => `題庫共 ${count} 題，一次抽一題。作答紀錄只存在這台裝置。`,
};

/** 扭蛋轉動多久才出題（ms）；減少動態時為 0。 */
export const SPIN_MS = 800;
/** 題目出現後這段時間內不收作答與重設：避免連點「抽一題」時，第二下剛好點到選項。 */
export const GUARD_MS = 300;
const CONFETTI = { pieces: 28, colors: ['#f08a3e', '#facc15', '#22c55e', '#38bdf8', '#ec4899', '#a78bfa'], lifeMs: 2400 };

/**
 * @param {{ session: ReturnType<typeof import('../data/quizSession.js').createQuizSession>,
 *   sound?: (name: 'gacha' | 'correct' | 'wrong') => void, reducedMotion?: boolean, showDept?: boolean,
 *   confettiHost?: () => HTMLElement | null, scroller?: () => HTMLElement | null, topInset?: () => number, onChange?: () => void }} options
 *   showDept：題目上面寫出部門（3D 面板寫在標題，文字版寫在這裡）；confettiHost：彩帶落在哪裡（沒有就用徽章）；
 *   scroller：內容太高時捲動的元素，topInset：它上方被固定列蓋住的高度（px）；onChange：內容或高度改變
 */
export function createQuizUi({
  session, sound = () => {}, reducedMotion = false, showDept = false, confettiHost = () => null, scroller = () => null, topInset = () => 0,
  onChange = () => {},
}) {
  let phase = 'idle'; // idle（還沒抽）→ spinning → asking → answered；題庫是空的為 empty
  let reduced = reducedMotion;
  let confirming = false;
  let notice = '';
  let shownAt = 0;
  let spinTimer = 0;
  let confettiTimer = 0;
  let confettiLayer = null;
  let optionNodes = [];
  const stats = { draws: 0, confetti: 0 };

  const root = el('div', 'quiz');
  const spin = el('div', 'quiz-spin');
  spin.tabIndex = -1;
  spin.setAttribute('role', 'status');
  const capsule = el('span', 'quiz-capsule');
  capsule.setAttribute('aria-hidden', 'true');
  const spinText = el('span', 'quiz-spin-text');
  spin.append(capsule, spinText);

  const dept = el('p', 'quiz-dept');
  const question = el('p', 'quiz-question');
  question.tabIndex = -1;
  const options = el('div', 'quiz-options');
  options.setAttribute('role', 'group');
  options.setAttribute('aria-label', QUIZ_TEXT.options);
  const feedback = el('p', 'quiz-feedback');
  feedback.setAttribute('role', 'status');
  feedback.setAttribute('aria-live', 'polite');

  const record = el('div', 'quiz-record');
  const total = el('p', 'quiz-total');
  total.tabIndex = -1;
  const reset = el('button', 'quiz-reset', QUIZ_TEXT.reset);
  const confirmText = el('p', 'quiz-confirm-text', QUIZ_TEXT.confirm);
  const confirmYes = el('button', 'quiz-confirm-yes', QUIZ_TEXT.confirmYes);
  const confirmNo = el('button', 'quiz-confirm-no', QUIZ_TEXT.confirmNo);
  const saveNote = el('p', 'quiz-note', QUIZ_TEXT.notSaved);
  for (const button of [reset, confirmYes, confirmNo]) button.type = 'button';
  const confirmActions = el('div', 'quiz-confirm-actions');
  confirmActions.append(confirmNo, confirmYes);
  record.append(total, reset, confirmText, confirmActions);
  root.append(spin, dept, question, options, feedback, record, saveNote);

  const again = el('button', 'quiz-again', QUIZ_TEXT.again);
  again.type = 'button';

  function renderOptions() {
    const current = session.question;
    optionNodes = (current?.options ?? []).map((text, index) => {
      const button = el('button', 'quiz-option');
      button.type = 'button';
      // 前面先放 A、B、C，作答後在同一個位置換成 ✓／✗，選項文字不會移動
      const mark = el('span', 'quiz-option-mark', index < 26 ? String.fromCharCode(65 + index) : '');
      mark.setAttribute('aria-hidden', 'true');
      const main = el('span', 'quiz-option-main');
      const note = el('span', 'quiz-option-note');
      main.append(el('span', 'quiz-option-text', text), note);
      button.append(mark, main);
      button.addEventListener('click', () => answer(index));
      return { button, mark, note };
    });
    options.replaceChildren(...optionNodes.map((node) => node.button));
  }

  /** 作答後：標出正確答案與選錯的那一項，選項不能再點。 */
  function markOptions(result) {
    optionNodes.forEach(({ button, mark, note }, index) => {
      button.disabled = true;
      const state = index === result.answer ? 'right' : index === result.choice ? 'wrong' : 'other';
      button.dataset.state = state;
      if (state !== 'other') mark.textContent = state === 'right' ? '✓' : '✗';
      note.textContent = state === 'right' ? QUIZ_TEXT.rightNote : state === 'wrong' ? QUIZ_TEXT.wrongNote : '';
    });
  }

  function renderFeedback() {
    const { result } = session;
    if (phase === 'empty') {
      feedback.className = 'quiz-feedback';
      feedback.textContent = QUIZ_TEXT.empty;
      return;
    }
    if (phase !== 'answered' || !result) {
      // 作答前先放一行提示，佔住判定結果的位置：答完面板不會變高，選項和按鈕不會跳動
      feedback.className = 'quiz-feedback is-hint';
      feedback.textContent = phase === 'asking' ? QUIZ_TEXT.pick : '';
      return;
    }
    feedback.className = `quiz-feedback ${result.correct ? 'is-right' : 'is-wrong'}`;
    const icon = el('span', 'quiz-icon', result.correct ? '✓' : '✗');
    icon.setAttribute('aria-hidden', 'true');
    const text = el('span', 'quiz-feedback-text', result.correct ? QUIZ_TEXT.right : QUIZ_TEXT.wrong(result.answerText));
    const nodes = [icon, text];
    // 減少動態（與文字版）：不撒彩帶，改成不會動的徽章
    if (result.correct && (reduced || !confettiHost())) {
      const badge = el('span', 'quiz-badge', '★');
      badge.setAttribute('aria-hidden', 'true');
      nodes.push(badge);
    }
    feedback.replaceChildren(...nodes);
  }

  function renderRecord() {
    // 轉動時先不顯示：連點「抽一題」時，第二下不會點到「重設統計」
    record.hidden = phase === 'spinning';
    total.textContent = notice || session.statsText;
    total.hidden = confirming;
    reset.hidden = confirming || !session.hasRecords;
    confirmText.hidden = !confirming;
    confirmActions.hidden = !confirming;
    saveNote.hidden = session.persisted;
  }

  function render() {
    const current = session.question;
    const shown = phase === 'asking' || phase === 'answered';
    spin.hidden = phase !== 'spinning';
    spinText.textContent = phase === 'spinning' ? QUIZ_TEXT.spinning : '';
    dept.hidden = !shown || !showDept;
    dept.textContent = shown ? current.deptName : '';
    question.hidden = !shown;
    question.textContent = shown ? current.q : '';
    options.hidden = !shown;
    renderFeedback();
    renderRecord();
    again.hidden = phase !== 'answered';
    onChange();
  }

  function clearConfetti() {
    clearTimeout(confettiTimer);
    confettiLayer?.remove();
    confettiLayer = null;
  }

  /** 彩帶：純 CSS 動畫的小紙片，只落在面板裡、不接收點擊，播完就移除（不動 3D 畫面）。 */
  function launchConfetti(host) {
    clearConfetti();
    const layer = el('div', 'quiz-confetti');
    layer.setAttribute('aria-hidden', 'true');
    const fall = host.clientHeight + 40;
    for (let i = 0; i < CONFETTI.pieces; i += 1) {
      const piece = el('i', i % 4 === 0 ? 'is-round' : '');
      const set = (name, value) => piece.style.setProperty(name, value);
      set('--x', `${((i + Math.random()) / CONFETTI.pieces) * 100}%`);
      set('--drift', `${Math.round((Math.random() - 0.5) * 90)}px`);
      set('--fall', `${fall}px`);
      set('--turn', `${Math.round((Math.random() - 0.5) * 1440)}deg`);
      set('--time', `${(1.3 + Math.random() * 0.7).toFixed(2)}s`);
      set('--wait', `${(Math.random() * 0.25).toFixed(2)}s`);
      set('--color', CONFETTI.colors[i % CONFETTI.colors.length]);
      layer.append(piece);
    }
    host.append(layer);
    confettiLayer = layer;
    confettiTimer = setTimeout(clearConfetti, CONFETTI.lifeMs);
    stats.confetti += 1;
  }

  /** 焦點還在面板本身、這個元件或已經收起的按鈕上才移動；使用者已經移到 ✕ 等按鈕時不搶走。 */
  function moveFocus(node) {
    const now = document.activeElement;
    const free = !now || now === document.body || now === again || now.closest('[hidden]') || now.contains(root) || root.contains(now);
    if (free) node.focus({ preventScroll: true });
  }

  function reveal() {
    clearTimeout(spinTimer);
    spinTimer = 0;
    if (phase !== 'spinning') return;
    phase = 'asking';
    shownAt = performance.now();
    renderOptions();
    render();
    // 焦點移到題目：螢幕閱讀器會唸出題目，再按一次 Tab 就是第一個選項；不直接停在選項上，避免連按時誤答
    moveFocus(question);
    keepVisible(options, question);
  }

  /** 抽一題（第一次與「再抽一題」共用）。 @returns {boolean} 有沒有題目 */
  function start() {
    clearTimeout(spinTimer);
    clearConfetti();
    confirming = false;
    notice = '';
    const drawn = session.draw();
    if (!drawn) {
      phase = 'empty';
      render();
      return false;
    }
    stats.draws += 1;
    phase = 'spinning';
    sound('gacha');
    if (reduced) {
      reveal();
      return true;
    }
    render();
    moveFocus(spin);
    spinTimer = setTimeout(reveal, SPIN_MS);
    return true;
  }

  function answer(index) {
    if (phase !== 'asking' || performance.now() - shownAt < GUARD_MS) return;
    const result = session.answer(index);
    if (!result) return;
    phase = 'answered';
    notice = '';
    confirming = false;
    sound(result.correct ? 'correct' : 'wrong');
    markOptions(result);
    render();
    const host = confettiHost();
    if (result.correct && !reduced && host) launchConfetti(host);
    again.focus({ preventScroll: true });
    keepVisible(again, feedback);
  }

  /**
   * 內容比可見範圍高時，依序把 nodes 捲進看得到的地方（放不下時以最後一個為準；比可見範圍還高的從第一行開始）。
   * 只捲面板內容或文字版，不捲整頁；不在裡面的（面板下方固定的按鈕）略過。
   */
  function keepVisible(...nodes) {
    const box = scroller();
    if (!box || box.scrollHeight <= box.clientHeight + 1) return;
    for (const node of nodes) {
      if (!box.contains(node)) continue;
      const view = box.getBoundingClientRect();
      const line = node.getBoundingClientRect();
      const below = line.bottom + 8 - view.bottom;
      const above = line.top - 8 - view.top - topInset();
      if (below > 0) box.scrollTop += Math.min(below, above);
      else if (above < 0) box.scrollTop += above;
    }
  }

  function setConfirming(value) {
    confirming = value;
    notice = '';
    renderRecord();
    onChange();
  }

  reset.addEventListener('click', () => {
    if (phase === 'asking' && performance.now() - shownAt < GUARD_MS) return;
    setConfirming(true);
    confirmNo.focus({ preventScroll: true });
    keepVisible(record);
  });
  confirmNo.addEventListener('click', () => {
    setConfirming(false);
    reset.focus({ preventScroll: true });
  });
  confirmYes.addEventListener('click', () => {
    session.reset();
    confirming = false;
    notice = QUIZ_TEXT.cleared;
    renderRecord();
    onChange();
    total.focus({ preventScroll: true });
  });
  again.addEventListener('click', () => start());

  render();

  return {
    root,
    again,
    stats,
    get phase() {
      return phase;
    },
    /** 面板標題：抽到題目後加上部門。 */
    get title() {
      const shown = phase === 'asking' || phase === 'answered';
      return shown ? `${QUIZ_TEXT.title}｜${session.question.deptName}` : QUIZ_TEXT.title;
    },
    start,
    /** 結束：停掉動畫與計時、清掉題目（沒作答的不計入統計）。 */
    stop() {
      clearTimeout(spinTimer);
      spinTimer = 0;
      clearConfetti();
      session.end();
      phase = 'idle';
      confirming = false;
      notice = '';
      optionNodes = [];
      options.replaceChildren();
      render();
    },
    /** 重新讀取統計（兩邊共用一份，切換畫面時更新）。 */
    refresh: renderRecord,
    setReducedMotion(value) {
      reduced = Boolean(value);
      if (!reduced) return;
      clearConfetti();
      if (phase === 'spinning') reveal();
      else renderFeedback();
    },
  };
}

/** 文字版的記憶小考：沒有 3D 也能作答；不播音效（文字版一律靜音）、不撒彩帶。 */
export function createQuizText({ session }) {
  const root = el('section', 'card quiz-text');
  const title = el('h2', '', QUIZ_TEXT.title);
  title.id = 'quiz-text-title';
  root.setAttribute('aria-labelledby', title.id);
  const note = el('p', 'quiz-pool', QUIZ_TEXT.pool(session.pool.length));
  const actions = el('div', 'quiz-actions');
  const draw = el('button', 'quiz-again', QUIZ_TEXT.draw);
  const end = el('button', 'quiz-end', QUIZ_TEXT.end);
  draw.type = 'button';
  end.type = 'button';
  let sync = null;
  const view = () => root.closest('.text-view');
  const quiz = createQuizUi({
    session,
    reducedMotion: true,
    showDept: true,
    scroller: view,
    topInset: () => view()?.querySelector('.text-view-bar')?.offsetHeight ?? 0,
    onChange: () => sync?.(),
  });
  actions.append(draw, quiz.again, end);
  root.append(title, note, quiz.root, actions);
  ignoreHeldEnter(root);

  // 元件建立時就會先通知一次，那時按鈕還沒接好，所以建立完才設定
  sync = () => {
    draw.hidden = quiz.phase !== 'idle';
    end.hidden = quiz.phase === 'idle';
  };
  sync();
  draw.addEventListener('click', () => quiz.start());
  end.addEventListener('click', () => {
    quiz.stop();
    draw.focus({ preventScroll: true });
  });

  return {
    root,
    quiz,
    /** 打開文字版時：回到還沒抽題的樣子，統計換成最新的。 */
    show() {
      quiz.stop();
    },
    /** 離開文字版：清掉沒作答完的題目。 */
    hide() {
      quiz.stop();
    },
  };
}
