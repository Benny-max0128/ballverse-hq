// 原創音效：全部由振盪器合成，沒有任何音檔。每個配方是幾個「聲部」：
// { type, f0, f1?, t, d, g, a? }：波形、起始頻率、結束頻率（滑音）、開始時間（秒）、長度（秒）、最大音量、淡入（秒）。
// 實際播放在 synth.js；這裡只有資料，方便測試。

export const SFX = {
  /** 球球落地：低沉短促的「咚」＋一點高音 */
  bounce: [
    { type: 'sine', f0: 230, f1: 105, t: 0, d: 0.1, g: 0.55 },
    { type: 'triangle', f0: 520, f1: 340, t: 0, d: 0.05, g: 0.14 },
  ],
  /** 進入房間：兩個上行的鈴聲 */
  door: [
    { type: 'triangle', f0: 523.25, t: 0, d: 0.16, g: 0.28 },
    { type: 'triangle', f0: 783.99, t: 0.09, d: 0.26, g: 0.26 },
    { type: 'sine', f0: 1567.98, t: 0.09, d: 0.18, g: 0.06 },
  ],
  /** 打字機：很短的「喀」（三種音高輪流，聽起來不機械） */
  tick: [
    { type: 'square', f0: 1500, t: 0, d: 0.022, g: 0.09 },
    { type: 'sine', f0: 2300, t: 0, d: 0.016, g: 0.05 },
  ],
  tick2: [
    { type: 'square', f0: 1750, t: 0, d: 0.022, g: 0.09 },
    { type: 'sine', f0: 2600, t: 0, d: 0.016, g: 0.05 },
  ],
  tick3: [
    { type: 'square', f0: 1320, t: 0, d: 0.022, g: 0.09 },
    { type: 'sine', f0: 2050, t: 0, d: 0.016, g: 0.05 },
  ],
  /** 面板／對話開啟：快速上行三音 */
  panelOpen: [
    { type: 'triangle', f0: 392, t: 0, d: 0.09, g: 0.24 },
    { type: 'triangle', f0: 523.25, t: 0.06, d: 0.09, g: 0.24 },
    { type: 'triangle', f0: 659.25, t: 0.12, d: 0.14, g: 0.24 },
  ],
  /** 面板關閉：快速下行三音 */
  panelClose: [
    { type: 'triangle', f0: 659.25, t: 0, d: 0.08, g: 0.22 },
    { type: 'triangle', f0: 493.88, t: 0.06, d: 0.08, g: 0.22 },
    { type: 'triangle', f0: 392, t: 0.12, d: 0.12, g: 0.22 },
  ],
  /** 按鈕：清脆的短「叮」 */
  button: [
    { type: 'sine', f0: 880, t: 0, d: 0.06, g: 0.24 },
    { type: 'sine', f0: 1320, t: 0.01, d: 0.045, g: 0.09 },
  ],
  // ---- 第 6 階段預留（本階段只有聲音配方，沒有任何觸發，也沒有小考功能）----
  gacha: [
    { type: 'triangle', f0: 300, f1: 900, t: 0, d: 0.12, g: 0.2 },
    { type: 'triangle', f0: 400, f1: 1000, t: 0.1, d: 0.12, g: 0.2 },
    { type: 'sine', f0: 1318.5, t: 0.22, d: 0.2, g: 0.22 },
  ],
  correct: [
    { type: 'triangle', f0: 523.25, t: 0, d: 0.12, g: 0.26 },
    { type: 'triangle', f0: 659.25, t: 0.1, d: 0.12, g: 0.26 },
    { type: 'triangle', f0: 783.99, t: 0.2, d: 0.12, g: 0.26 },
    { type: 'triangle', f0: 1046.5, t: 0.3, d: 0.28, g: 0.26 },
  ],
  wrong: [
    { type: 'sine', f0: 330, t: 0, d: 0.16, g: 0.26 },
    { type: 'sine', f0: 233, t: 0.14, d: 0.26, g: 0.26 },
  ],
};

/** 打字機的三種音高輪流使用，對外都叫 tick。 */
export const TICK_VARIANTS = ['tick', 'tick2', 'tick3'];

/** 第 6 階段會用到、目前保留介面的音效。 */
export const RESERVED_SFX = ['gacha', 'correct', 'wrong'];

/** 對外可以播的音效名稱（不含 tick2／tick3 的內部變體）。 */
export const SFX_NAMES = ['bounce', 'door', 'tick', 'panelOpen', 'panelClose', 'button', ...RESERVED_SFX];

export function recipeDuration(recipe) {
  return recipe.reduce((max, voice) => Math.max(max, voice.t + voice.d), 0);
}
