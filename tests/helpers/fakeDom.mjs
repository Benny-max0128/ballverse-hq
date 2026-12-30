// Node 測試用：讓用 canvas 畫招牌貼圖的家具能建起來（只需要幾何，不需要真的畫）
const noop = () => {};
const ctx = new Proxy({}, {
  get(target, key) {
    if (key === 'measureText') return () => ({ width: 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 });
    if (key === 'getImageData' || key === 'createImageData') return (x, y, w = 1, h = 1) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h });
    if (key === 'createLinearGradient' || key === 'createRadialGradient' || key === 'createPattern') return () => ({ addColorStop: noop });
    if (key in target) return target[key];
    return noop;
  },
  set(target, key, value) { target[key] = value; return true; },
});
export function installFakeDom() {
  if (globalThis.document) return;
  globalThis.document = {
    createElement: (tag) => ({ tagName: tag.toUpperCase(), width: 0, height: 0, style: {}, getContext: () => ctx, addEventListener: noop }),
  };
}
