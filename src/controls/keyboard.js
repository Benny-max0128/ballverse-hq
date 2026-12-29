// 鍵盤：WASD 與方向鍵，以畫面方向為準（W 往畫面上方、D 往畫面右方），斜向不會比較快。

const MOVE_KEYS = {
  KeyW: [0, 1], ArrowUp: [0, 1],
  KeyS: [0, -1], ArrowDown: [0, -1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0],
  KeyD: [1, 0], ArrowRight: [1, 0],
};
const ZOOM_KEYS = { Equal: -1, NumpadAdd: -1, Minus: 1, NumpadSubtract: 1 };

/** 按下的鍵 → 畫面方向（x 往右、y 往上），長度 0 或 1。 */
export function keyboardVector(pressed) {
  let x = 0;
  let y = 0;
  for (const code of pressed) {
    const dir = MOVE_KEYS[code];
    if (!dir) continue;
    x += dir[0];
    y += dir[1];
  }
  x = Math.sign(x);
  y = Math.sign(y);
  const length = Math.hypot(x, y);
  return length ? { x: x / length, y: y / length, m: 1 } : { x: 0, y: 0, m: 0 };
}

/** 按住 Ctrl、Cmd、Alt 的組合鍵與輸入框裡的按鍵都不當成移動。 */
export function isGameKey(event) {
  if (event.ctrlKey || event.metaKey || event.altKey) return false;
  const target = event.target;
  if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName ?? ''))) return false;
  return event.code in MOVE_KEYS || event.code in ZOOM_KEYS;
}

/**
 * @param {{ target?: EventTarget, onChange?: () => void, onZoom?: (direction: number) => void, enabled?: () => boolean }} options
 */
export function createKeyboard({ target = window, onChange, onZoom, enabled = () => true } = {}) {
  const pressed = new Set();

  function onKeyDown(event) {
    if (!enabled() || !isGameKey(event)) return;
    event.preventDefault();
    if (event.code in ZOOM_KEYS) {
      if (!event.repeat) onZoom?.(ZOOM_KEYS[event.code]);
      return;
    }
    if (pressed.has(event.code)) return; // 自動重複輸入不重複計算
    pressed.add(event.code);
    onChange?.();
  }

  function onKeyUp(event) {
    if (!pressed.delete(event.code)) return;
    event.preventDefault();
    onChange?.();
  }

  target.addEventListener('keydown', onKeyDown);
  target.addEventListener('keyup', onKeyUp);
  return {
    pressed,
    vector: () => keyboardVector(pressed),
    clear() {
      if (pressed.size === 0) return;
      pressed.clear();
      onChange?.();
    },
    dispose() {
      target.removeEventListener('keydown', onKeyDown);
      target.removeEventListener('keyup', onKeyUp);
    },
  };
}
