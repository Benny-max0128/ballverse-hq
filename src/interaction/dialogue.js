// 打字機文字（純邏輯）：每秒約 30 個字逐字出現，可以略過直接顯示全文。
// 以「字形」（grapheme）為單位切字，中文、英文、表情符號與組合字都不會被切壞。
// 減少動態效果時一開始就顯示全文。

export const TYPEWRITER = { charsPerSecond: 30 };

/** 把文字切成字形；沒有 Intl.Segmenter 的舊瀏覽器退回以 Unicode 碼位切字。 */
export function splitGraphemes(text) {
  if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
    return Array.from(new Intl.Segmenter('zh-Hant', { granularity: 'grapheme' }).segment(text), (part) => part.segment);
  }
  return Array.from(text);
}

/**
 * @param {string} text
 * @param {{ reducedMotion?: boolean, charsPerSecond?: number }} [options]
 */
export function createTypewriter(text, { reducedMotion = false, charsPerSecond = TYPEWRITER.charsPerSecond } = {}) {
  const graphemes = splitGraphemes(String(text ?? ''));
  const prefix = [''];
  for (const g of graphemes) prefix.push(prefix[prefix.length - 1] + g);
  let time = 0;
  let shown = reducedMotion ? graphemes.length : 0;

  return {
    total: graphemes.length,
    get shown() {
      return shown;
    },
    get text() {
      return prefix[shown];
    },
    get done() {
      return shown >= graphemes.length;
    },
    /** 前進 dt 秒；回傳顯示的字數有沒有改變。 */
    update(dt) {
      if (shown >= graphemes.length) return false;
      time += Math.max(0, dt);
      const next = Math.min(graphemes.length, Math.floor(time * charsPerSecond));
      if (next === shown) return false;
      shown = next;
      return true;
    },
    /** 略過：直接顯示全文。 */
    skip() {
      shown = graphemes.length;
    },
  };
}
