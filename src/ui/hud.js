// 遊戲畫面上的 DOM 介面：目前位置、進房提示、手機搖桿、總覽／跟隨切換鍵、「走不到」標記。
// 文字一律用 textContent 寫入，不解析 HTML。

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

export const TOAST_MS = 2000;

/** 主要輸入是觸控（手機、平板）時才顯示搖桿。 */
export function prefersTouch() {
  return typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
}

/**
 * @param {HTMLElement} container
 * @param {{ touch?: boolean, onToggleView?: () => void }} options
 */
export function createHud(container, { touch = prefersTouch(), onToggleView } = {}) {
  const root = el('div', 'hud');
  const location = el('p', 'hud-location');
  location.setAttribute('aria-label', '目前位置');
  const toast = el('p', 'hud-toast');
  toast.setAttribute('role', 'status');
  toast.setAttribute('aria-live', 'polite');
  toast.setAttribute('aria-atomic', 'true');
  const toggle = el('button', 'hud-button hud-view', '看全景');
  toggle.type = 'button';
  const miss = el('div', 'hud-miss', '✕');
  miss.setAttribute('aria-hidden', 'true');

  const joystickZone = el('div', 'joystick-zone');
  joystickZone.setAttribute('aria-hidden', 'true');
  const joystickBase = el('div', 'joystick-base');
  const joystickKnob = el('div', 'joystick-knob');
  joystickBase.append(joystickKnob);
  joystickZone.append(joystickBase);
  joystickZone.hidden = !touch;

  root.append(location, toast, joystickZone, toggle, miss);
  container.append(root);

  let toastTimer = 0;
  let missTimer = 0;
  toggle.addEventListener('click', () => onToggleView?.());

  return {
    root,
    toggle,
    joystick: { zone: joystickZone, base: joystickBase, knob: joystickKnob },
    touch,
    setLocation(text) {
      location.textContent = text ? `📍 ${text}` : '';
      location.hidden = !text;
    },
    /** 新的提示取代舊的，約 2 秒後消失。 */
    showToast(text, { kind = 'info' } = {}) {
      clearTimeout(toastTimer);
      toast.textContent = text;
      toast.dataset.kind = kind;
      toast.classList.add('is-visible');
      toastTimer = setTimeout(() => {
        toast.classList.remove('is-visible');
        toastTimer = setTimeout(() => {
          toast.textContent = '';
        }, 300);
      }, TOAST_MS);
    },
    get toastText() {
      return toast.classList.contains('is-visible') ? toast.textContent : '';
    },
    /** 點到走不到的地方：在點的位置顯示 ✕。 */
    showMiss(x, y) {
      clearTimeout(missTimer);
      miss.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
      miss.classList.add('is-visible');
      missTimer = setTimeout(() => miss.classList.remove('is-visible'), 900);
    },
    /** @param {'overview' | 'follow'} mode */
    setViewMode(mode) {
      toggle.textContent = mode === 'follow' ? '看全景' : '回到球球';
      toggle.setAttribute('aria-label', mode === 'follow' ? '切換到全景' : '鏡頭跟隨球球');
    },
    setHidden(hidden) {
      root.hidden = hidden;
    },
    dispose() {
      clearTimeout(toastTimer);
      clearTimeout(missTimer);
      root.remove();
    },
  };
}
