// 聊天介面（DOM）：NPC 頭上的名字、「聊天」按鈕、打字機對話框。
// 文字一律用 textContent 寫入，不解析 HTML；名字與內容都由呼叫端從 company.json 傳入。
// 第 4C 階段：部門長的打字機文字結束後，對話框展開成四格分頁面板（deptPanel.js）。
import { createCompanyIntro } from './companyIntro.js';
import { createDeptPanel } from './deptPanel.js';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

export const CHAT_TEXT = {
  button: '聊天',
  hintDesktop: '按空白鍵或點「聊天」',
  skip: '略過',
  end: '結束聊天',
  tapToSkip: '點一下顯示全部',
  close: '關閉對話',
  /** 工作人員靠近時的打招呼短提示（不是按鈕，也不擋操作；減少動態效果時不播揮手，只剩這句）。 */
  hello: '👋 工作人員向你打招呼',
  /** 減少動態效果開著時：說明為什麼只有文字、沒有揮手動畫（不是壞掉） */
  helloReduced: '👋 打招呼（減少動態已開，不揮手）',
};

/**
 * @param {HTMLElement} container 總部畫面的外框（.hq）
 * @param {{ touch: boolean, onOpen: () => void, onPrimary: () => void, onSkip: () => void, onClose: () => void }} handlers
 */
export function createChatUi(container, { touch, onOpen, onPrimary, onSkip, onClose, onPanelChange }) {
  const tag = el('div', 'npc-tag');
  tag.setAttribute('aria-hidden', 'true');
  tag.hidden = true;

  const hello = el('div', 'npc-hello');
  hello.setAttribute('role', 'status');
  hello.setAttribute('aria-live', 'polite');
  hello.hidden = true;
  let helloTimer = 0;
  let helloX = NaN;
  let helloY = NaN;

  const prompt = el('div', 'chat-prompt');
  prompt.hidden = true;
  const hint = el('p', 'chat-hint', touch ? '' : CHAT_TEXT.hintDesktop);
  hint.hidden = touch;
  const button = el('button', 'hud-button chat-button', CHAT_TEXT.button);
  button.type = 'button';
  prompt.append(hint, button);

  const dialog = el('section', 'chat-dialog');
  dialog.hidden = true;
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'false');
  dialog.tabIndex = -1;
  const header = el('div', 'chat-header');
  const name = el('h2', 'chat-name');
  name.id = 'chat-name';
  const subtitle = el('p', 'chat-subtitle');
  const close = el('button', 'chat-close', '✕');
  close.type = 'button';
  close.setAttribute('aria-label', CHAT_TEXT.close);
  header.append(name, subtitle, close);
  dialog.setAttribute('aria-labelledby', name.id);
  const label = el('p', 'chat-label');
  const text = el('p', 'chat-text');
  text.setAttribute('aria-live', 'off');
  const footer = el('div', 'chat-footer');
  const tapHint = el('p', 'chat-tap-hint', CHAT_TEXT.tapToSkip);
  const primary = el('button', 'chat-primary', CHAT_TEXT.skip);
  primary.type = 'button';
  // 按下的當下是「略過」：即使手指抬起前打字剛好結束、按鈕變成「結束聊天」，這一下也只算略過，不會關閉對話
  let pressedLabel = null;
  primary.addEventListener('pointerdown', () => {
    pressedLabel = primary.textContent;
  });
  primary.addEventListener('pointercancel', () => {
    pressedLabel = null;
  });
  footer.append(tapHint, primary);
  const panel = createDeptPanel({ onChange: () => onPanelChange?.() });
  const intro = createCompanyIntro({ onChange: () => onPanelChange?.() });
  dialog.append(header, label, text, panel.root, intro.root, footer);

  container.append(tag, hello, prompt, dialog);

  button.addEventListener('click', () => onOpen());
  primary.addEventListener('click', () => {
    const pressedWhileTyping = pressedLabel === CHAT_TEXT.skip;
    pressedLabel = null;
    onPrimary(pressedWhileTyping);
  });
  close.addEventListener('click', () => onClose());
  // 點對話內容（不是按鈕）：還在打字就顯示全文
  dialog.addEventListener('click', (event) => {
    if (event.target instanceof Element && event.target.closest('button')) return;
    onSkip();
  });

  let tagX = NaN;
  let tagY = NaN;

  return {
    dialog,
    button,
    primary,
    closeButton: close,
    prompt,
    tag,
    /** 靠近可以聊天的對象：顯示名字與聊天鍵；null 時隱藏。 */
    setTarget(member) {
      prompt.hidden = !member;
      tag.hidden = !member || !member.name;
      if (member) {
        tag.textContent = member.name;
        button.setAttribute('aria-label', `和${member.name}聊天`);
      }
      tagX = NaN;
    },
    /** 顯示一句短提示在 NPC 頭上（約 2.6 秒後自動消失）。 */
    showHello(text = CHAT_TEXT.hello, ms = 2600) {
      hello.textContent = text;
      hello.hidden = false;
      helloX = NaN;
      clearTimeout(helloTimer);
      helloTimer = setTimeout(() => {
        hello.hidden = true;
      }, ms);
    },
    placeHello(x, y) {
      if (hello.hidden) return;
      // 角色靠近畫面邊緣時，提示不能超出畫面（左右各留 6 px，上方留出自身高度）
      const width = hello.offsetWidth || 0;
      const height = hello.offsetHeight || 0;
      const cx = width ? Math.min(Math.max(x, width / 2 + 6), container.clientWidth - width / 2 - 6) : x;
      const cy = Math.max(y, height + 6);
      if (Math.abs(cx - helloX) < 0.5 && Math.abs(cy - helloY) < 0.5) return;
      helloX = cx;
      helloY = cy;
      hello.style.transform = `translate(${cx.toFixed(1)}px, ${cy.toFixed(1)}px) translate(-50%, -100%)`;
    },
    hideHello() {
      clearTimeout(helloTimer);
      hello.hidden = true;
    },
    get helloVisible() {
      return !hello.hidden;
    },
    /** 名字標籤的位置（畫面座標，頭頂上方）。 */
    placeTag(x, y) {
      if (tag.hidden || (Math.abs(x - tagX) < 0.5 && Math.abs(y - tagY) < 0.5)) return;
      tagX = x;
      tagY = y;
      tag.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
    },
    /**
     * @param {{ name: string, subtitle: string, label?: string, color: string }} content
     */
    open({ name: who, subtitle: sub, label: textLabel = '', color }) {
      name.textContent = who;
      subtitle.textContent = sub;
      label.textContent = textLabel;
      label.hidden = !textLabel;
      text.textContent = '';
      text.hidden = false;
      panel.hide();
      intro.hide();
      dialog.classList.remove('has-panel');
      dialog.style.setProperty('--chat-color', color);
      dialog.hidden = false;
      prompt.hidden = true;
      tag.hidden = true;
      dialog.focus({ preventScroll: true });
    },
    /** 更新打字中的文字；done 時換成「結束聊天」並讓螢幕閱讀器讀出全文。 */
    setText(value, done) {
      text.textContent = value;
      dialog.classList.toggle('is-typing', !done);
      tapHint.hidden = done;
      primary.textContent = done ? CHAT_TEXT.end : CHAT_TEXT.skip;
      text.setAttribute('aria-live', done ? 'polite' : 'off');
    },
    /** 打字機結束後展開四格面板（對話文字收進面板的「我的工作」）。 */
    showPanel(model) {
      text.hidden = true;
      tapHint.hidden = true;
      dialog.classList.add('has-panel');
      panel.show(model);
    },
    /** 總管：打字機結束後顯示公司介紹（唯讀）。 */
    showIntro(model) {
      text.hidden = true;
      label.hidden = true;
      tapHint.hidden = true;
      dialog.classList.add('has-panel');
      intro.show(model);
    },
    /** 四格面板或公司介紹正在顯示（背景不移動、空白鍵不結束聊天）。 */
    get panelVisible() {
      return panel.visible || intro.visible;
    },
    panel,
    intro,
    close() {
      panel.hide();
      intro.hide();
      dialog.classList.remove('has-panel');
      dialog.hidden = true;
    },
    get isOpen() {
      return !dialog.hidden;
    },
    /** 對話框高度（鏡頭要把球球留在對話框上方）。 */
    get height() {
      return dialog.hidden ? 0 : dialog.getBoundingClientRect().height;
    },
    get rect() {
      return dialog.hidden ? null : dialog.getBoundingClientRect();
    },
    dispose() {
      clearTimeout(helloTimer);
      hello.remove();
      tag.remove();
      prompt.remove();
      dialog.remove();
    },
  };
}
