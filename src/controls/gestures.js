// 畫布上的手勢：點一下（點地板移動）、雙指縮放、滑鼠滾輪縮放。
// 判定成「點」：只有一根手指、移動不到 10 px、按住不到 0.35 秒。拖曳、長按、雙指都不算點。

export const TAP = { maxMove: 10, maxMs: 350 };

/** 一次按下到放開是否算「點」。 */
export function isTap({ moved, ms, pointers }) {
  return pointers === 1 && moved < TAP.maxMove && ms < TAP.maxMs;
}

/**
 * @param {{ element: HTMLElement, onTap: (x: number, y: number) => void, onPinch?: (factor: number) => void,
 *   onWheel?: (deltaY: number) => void, enabled?: () => boolean, blocked?: () => boolean }} options
 *   blocked：例如搖桿正在使用時，點地板不作用。
 */
export function createGestures({ element, onTap, onPinch, onWheel, enabled = () => true, blocked = () => false }) {
  const pointers = new Map(); // id → { x, y }
  let tap = null; // { id, x, y, time, moved }
  let pinch = null; // { distance }
  let maxPointers = 0;

  const local = (event) => {
    const rect = element.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  function pinchDistance() {
    const [a, b] = [...pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  function onDown(event) {
    if (!enabled()) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    element.setPointerCapture?.(event.pointerId);
    const p = local(event);
    pointers.set(event.pointerId, p);
    maxPointers = Math.max(maxPointers, pointers.size);
    if (pointers.size === 1) {
      tap = { id: event.pointerId, x: p.x, y: p.y, time: performance.now(), moved: 0 };
    } else {
      tap = null;
      if (pointers.size === 2) pinch = { distance: pinchDistance() };
    }
  }

  function onMove(event) {
    if (!pointers.has(event.pointerId)) return;
    const p = local(event);
    pointers.set(event.pointerId, p);
    if (tap && tap.id === event.pointerId) tap.moved = Math.max(tap.moved, Math.hypot(p.x - tap.x, p.y - tap.y));
    if (pinch && pointers.size === 2) {
      const distance = pinchDistance();
      if (distance > 0 && pinch.distance > 0) onPinch?.(distance / pinch.distance);
      pinch.distance = distance;
    }
  }

  function onUp(event) {
    if (!pointers.has(event.pointerId)) return;
    pointers.delete(event.pointerId);
    if (pointers.size < 2) pinch = null;
    if (tap && tap.id === event.pointerId) {
      const result = { moved: tap.moved, ms: performance.now() - tap.time, pointers: maxPointers };
      const { x, y } = tap;
      tap = null;
      if (isTap(result) && enabled() && !blocked()) onTap(x, y);
    }
    if (pointers.size === 0) maxPointers = 0;
  }

  function onCancel(event) {
    pointers.delete(event.pointerId);
    if (tap?.id === event.pointerId) tap = null;
    if (pointers.size < 2) pinch = null;
    if (pointers.size === 0) maxPointers = 0;
  }

  function onWheelEvent(event) {
    if (!enabled()) return;
    event.preventDefault();
    onWheel?.(event.deltaY * (event.deltaMode === 1 ? 16 : 1));
  }

  // iOS Safari 的雙指縮放手勢：交給遊戲處理，不縮放網頁
  const stopGesture = (event) => event.preventDefault();

  element.addEventListener('pointerdown', onDown);
  element.addEventListener('pointermove', onMove);
  element.addEventListener('pointerup', onUp);
  element.addEventListener('pointercancel', onCancel);
  element.addEventListener('lostpointercapture', onCancel);
  element.addEventListener('wheel', onWheelEvent, { passive: false });
  element.addEventListener('contextmenu', stopGesture);
  element.addEventListener('gesturestart', stopGesture);
  element.addEventListener('gesturechange', stopGesture);

  return {
    clear() {
      pointers.clear();
      tap = null;
      pinch = null;
      maxPointers = 0;
    },
    dispose() {
      element.removeEventListener('pointerdown', onDown);
      element.removeEventListener('pointermove', onMove);
      element.removeEventListener('pointerup', onUp);
      element.removeEventListener('pointercancel', onCancel);
      element.removeEventListener('lostpointercapture', onCancel);
      element.removeEventListener('wheel', onWheelEvent);
      element.removeEventListener('contextmenu', stopGesture);
      element.removeEventListener('gesturestart', stopGesture);
      element.removeEventListener('gesturechange', stopGesture);
    },
  };
}
