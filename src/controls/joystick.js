// 手機虛擬搖桿：左下角感應區內任何地方按下，那裡就是搖桿中心；放開後回到原位。
// 只跟第一根按下的手指，其他手指可以點地板或雙指縮放。中心在按下時固定，放開才回到原位。

export const JOYSTICK = {
  /** 搖桿頭最多離中心多遠（CSS px）；外圈 124 px、搖桿頭 56 px。 */
  radius: 46,
  deadZone: 0.12,
};

/**
 * 手指位移 → 畫面方向（x 往右、y 往上）與力道 m（0–1）。中心 12% 是死區，往外推越多走越快。
 */
export function joystickVector(dx, dy, radius = JOYSTICK.radius, deadZone = JOYSTICK.deadZone) {
  const length = Math.hypot(dx, dy);
  const raw = Math.min(1, length / radius);
  if (raw <= deadZone || length === 0) return { x: 0, y: 0, m: 0 };
  const m = (raw - deadZone) / (1 - deadZone);
  return { x: dx / length, y: -dy / length, m };
}

/**
 * 有觸控事件的裝置（iPhone、Android）用 Touch Events：iOS Safari 只有非 passive 的
 * touchstart／touchmove 呼叫 preventDefault 才保證不會變成捲動或拖動整頁，
 * 而且手指離開感應區後仍會收到同一根手指的 touchmove（不需要 Pointer Capture）。
 * 沒有觸控事件時（觸控筆、部分 Windows 觸控螢幕）才用 Pointer Events 加 Pointer Capture。
 * @param {{ zone: HTMLElement, base: HTMLElement, knob: HTMLElement, onChange?: () => void, enabled?: () => boolean,
 *   useTouch?: boolean }} options
 */
export function createJoystick({
  zone, base, knob, onChange, enabled = () => true,
  useTouch = typeof window !== 'undefined' && 'ontouchstart' in window,
}) {
  /** 正在控制搖桿的手指：觸控為 Touch.identifier，指標為 pointerId；null 表示沒在用。 */
  let activeId = null;
  let center = { x: 0, y: 0 };
  let value = { x: 0, y: 0, m: 0 };

  function place(x, y) {
    const rect = zone.getBoundingClientRect();
    base.style.transform = `translate(${x - rect.left}px, ${y - rect.top}px) translate(-50%, -50%)`;
  }

  function rest() {
    base.style.transform = '';
    knob.style.transform = '';
    base.classList.remove('is-active');
  }

  function release() {
    if (!useTouch && activeId !== null && zone.hasPointerCapture?.(activeId)) zone.releasePointerCapture(activeId);
    activeId = null;
    value = { x: 0, y: 0, m: 0 };
    rest();
    onChange?.();
  }

  /** 按下的位置就是搖桿中心，之後固定不動，直到放開。 */
  function start(id, x, y) {
    activeId = id;
    center = { x, y };
    place(x, y);
    base.classList.add('is-active');
    value = { x: 0, y: 0, m: 0 };
    onChange?.();
  }

  function moveTo(x, y) {
    const dx = x - center.x;
    const dy = y - center.y;
    const length = Math.hypot(dx, dy);
    const k = length > JOYSTICK.radius ? JOYSTICK.radius / length : 1;
    knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
    value = joystickVector(dx, dy);
    onChange?.();
  }

  // ---- Touch Events ----
  const findTouch = (list) => {
    for (let i = 0; i < list.length; i += 1) if (list[i].identifier === activeId) return list[i];
    return null;
  };
  function onTouchStart(event) {
    // 一律攔下：感應區內不捲動、不拖動畫面、不放大、不跳出選單或選取文字
    if (event.cancelable) event.preventDefault();
    if (!enabled() || activeId !== null) return;
    const touch = event.changedTouches[0];
    start(touch.identifier, touch.clientX, touch.clientY);
  }
  function onTouchMove(event) {
    if (event.cancelable) event.preventDefault();
    if (activeId === null) return;
    const touch = findTouch(event.changedTouches);
    if (touch) moveTo(touch.clientX, touch.clientY);
  }
  function onTouchEnd(event) {
    if (event.cancelable) event.preventDefault();
    if (activeId !== null && findTouch(event.changedTouches)) release();
  }

  // ---- Pointer Events（沒有觸控事件的裝置）----
  function onDown(event) {
    if (!enabled() || activeId !== null || event.pointerType === 'mouse') return;
    event.preventDefault();
    zone.setPointerCapture?.(event.pointerId);
    start(event.pointerId, event.clientX, event.clientY);
  }
  function onMove(event) {
    if (event.pointerId !== activeId) return;
    event.preventDefault();
    moveTo(event.clientX, event.clientY);
  }
  function onEnd(event) {
    if (event.pointerId === activeId) release();
  }

  const preventMenu = (event) => event.preventDefault();
  const listeners = useTouch
    ? [['touchstart', onTouchStart], ['touchmove', onTouchMove], ['touchend', onTouchEnd], ['touchcancel', onTouchEnd]]
    : [['pointerdown', onDown], ['pointermove', onMove], ['pointerup', onEnd], ['pointercancel', onEnd],
      ['lostpointercapture', onEnd]];
  listeners.push(['contextmenu', preventMenu]);
  for (const [type, fn] of listeners) zone.addEventListener(type, fn, { passive: false });

  return {
    vector: () => value,
    get active() {
      return activeId !== null;
    },
    /** 用的是觸控事件還是指標事件（測試與效能報告用）。 */
    mode: useTouch ? 'touch' : 'pointer',
    clear() {
      if (activeId !== null || value.m > 0) release();
    },
    dispose() {
      for (const [type, fn] of listeners) zone.removeEventListener(type, fn);
    },
  };
}
