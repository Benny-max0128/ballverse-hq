// 手機虛擬搖桿：左下角感應區內任何地方按下，那裡就是搖桿中心；放開後回到原位。
// 只跟第一根按下的手指，其他手指可以點地板或雙指縮放。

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
 * @param {{ zone: HTMLElement, base: HTMLElement, knob: HTMLElement, onChange?: () => void, enabled?: () => boolean }} options
 */
export function createJoystick({ zone, base, knob, onChange, enabled = () => true }) {
  let pointerId = null;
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
    if (pointerId !== null && zone.hasPointerCapture?.(pointerId)) zone.releasePointerCapture(pointerId);
    pointerId = null;
    value = { x: 0, y: 0, m: 0 };
    rest();
    onChange?.();
  }

  function onDown(event) {
    if (!enabled() || pointerId !== null || event.pointerType === 'mouse') return;
    event.preventDefault();
    pointerId = event.pointerId;
    zone.setPointerCapture?.(pointerId);
    center = { x: event.clientX, y: event.clientY };
    place(center.x, center.y);
    base.classList.add('is-active');
    value = { x: 0, y: 0, m: 0 };
    onChange?.();
  }

  function onMove(event) {
    if (event.pointerId !== pointerId) return;
    event.preventDefault();
    const dx = event.clientX - center.x;
    const dy = event.clientY - center.y;
    const length = Math.hypot(dx, dy);
    const k = length > JOYSTICK.radius ? JOYSTICK.radius / length : 1;
    knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
    value = joystickVector(dx, dy);
    onChange?.();
  }

  function onEnd(event) {
    if (event.pointerId !== pointerId) return;
    release();
  }

  zone.addEventListener('pointerdown', onDown);
  zone.addEventListener('pointermove', onMove);
  zone.addEventListener('pointerup', onEnd);
  zone.addEventListener('pointercancel', onEnd);
  zone.addEventListener('lostpointercapture', onEnd);
  // 長按不跳出選單
  zone.addEventListener('contextmenu', (event) => event.preventDefault());

  return {
    vector: () => value,
    get active() {
      return pointerId !== null;
    },
    clear() {
      if (pointerId !== null || value.m > 0) release();
    },
    dispose() {
      zone.removeEventListener('pointerdown', onDown);
      zone.removeEventListener('pointermove', onMove);
      zone.removeEventListener('pointerup', onEnd);
      zone.removeEventListener('pointercancel', onEnd);
      zone.removeEventListener('lostpointercapture', onEnd);
    },
  };
}
