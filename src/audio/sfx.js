// 原創音效：全部由振盪器與濾波噪音合成，沒有任何音檔。每個配方是幾個「聲部」：
// { type, f0, f1?, t, d, g, a?, filter? }：波形（sine／triangle／square／sawtooth／noise）、起始頻率、結束頻率（滑音）、
// 開始時間（秒）、長度（秒）、最大音量、淡入（秒）、濾波（噪音用）。實際播放在 synth.js；這裡只有資料，方便測試。

export const SFX = {
  /** 球球落地：柔和的拍球聲（低沉的「咚」＋球皮拍到木地板的短「啪」＋一點空心的共鳴）。比第 5 階段 A 版小聲約 30%。 */
  bounce: [
    { type: 'sine', f0: 150, f1: 72, t: 0, d: 0.13, g: 0.376, a: 0.002 },
    { type: 'noise', t: 0, d: 0.03, g: 0.066, a: 0.001, filter: { type: 'bandpass', f: 950, q: 1.1 } },
    { type: 'triangle', f0: 330, f1: 290, t: 0, d: 0.08, g: 0.042, a: 0.002 },
  ],
  /** 停步回彈：小小的「噗咚」，比落地更輕 */
  stopBounce: [
    { type: 'sine', f0: 190, f1: 120, t: 0, d: 0.08, g: 0.2, a: 0.002 },
    { type: 'sine', f0: 260, f1: 340, t: 0.07, d: 0.11, g: 0.09, a: 0.01 },
  ],
  /** 進入房間（沒有專屬短音的區域） */
  door: [
    { type: 'triangle', f0: 523.25, t: 0, d: 0.16, g: 0.24 },
    { type: 'triangle', f0: 783.99, t: 0.09, d: 0.26, g: 0.22 },
    { type: 'sine', f0: 1567.98, t: 0.09, d: 0.18, g: 0.05 },
  ],
  /** 老闆室：沉穩的爵士和弦（F、A、E 輕輕分散彈） */
  doorBoss: [
    { type: 'triangle', f0: 349.23, t: 0, d: 0.5, g: 0.16, a: 0.006 },
    { type: 'triangle', f0: 440, t: 0.035, d: 0.48, g: 0.14, a: 0.006 },
    { type: 'sine', f0: 659.25, t: 0.07, d: 0.46, g: 0.12, a: 0.006 },
  ],
  /** 數據部：兩下上行的電子「嗶」 */
  doorData: [
    { type: 'square', f0: 880, t: 0, d: 0.06, g: 0.16 },
    { type: 'square', f0: 1318.51, t: 0.08, d: 0.09, g: 0.16 },
    { type: 'sine', f0: 1760, t: 0.08, d: 0.14, g: 0.16 },
  ],
  /** 賽程部：木塊敲兩下 */
  doorSchedule: [
    { type: 'sine', f0: 1046.5, t: 0, d: 0.06, g: 0.36, a: 0.001 },
    { type: 'noise', t: 0, d: 0.015, g: 0.12, a: 0.001, filter: { type: 'bandpass', f: 2600, q: 3 } },
    { type: 'sine', f0: 783.99, t: 0.11, d: 0.07, g: 0.36, a: 0.001 },
    { type: 'noise', t: 0.11, d: 0.015, g: 0.12, a: 0.001, filter: { type: 'bandpass', f: 2200, q: 3 } },
  ],
  /** 設計部：夢幻的鐘聲琶音 */
  doorDesign: [
    { type: 'sine', f0: 1046.5, t: 0, d: 0.36, g: 0.12 },
    { type: 'sine', f0: 1318.51, t: 0.07, d: 0.36, g: 0.11 },
    { type: 'sine', f0: 1567.98, t: 0.14, d: 0.42, g: 0.1 },
    { type: 'sine', f0: 2093, t: 0.14, d: 0.3, g: 0.03 },
  ],
  /** 影片部：Hip-Hop 的「咚、啪」 */
  doorVideo: [
    { type: 'sine', f0: 120, f1: 55, t: 0, d: 0.16, g: 0.4, a: 0.002 },
    { type: 'noise', t: 0.13, d: 0.09, g: 0.18, a: 0.001, filter: { type: 'bandpass', f: 1300, q: 1.2 } },
  ],
  /** 社群部：俏皮的往上滑音＋「叮」 */
  doorSocial: [
    { type: 'triangle', f0: 523.25, f1: 830, t: 0, d: 0.12, g: 0.3 },
    { type: 'sine', f0: 1046.5, t: 0.11, d: 0.16, g: 0.235 },
  ],
  /** 打字機：很短的「喀」（三種音高輪流）；比 A 版小聲約 40% */
  tick: [
    { type: 'square', f0: 1500, t: 0, d: 0.022, g: 0.054 },
    { type: 'sine', f0: 2300, t: 0, d: 0.016, g: 0.03 },
  ],
  tick2: [
    { type: 'square', f0: 1750, t: 0, d: 0.022, g: 0.054 },
    { type: 'sine', f0: 2600, t: 0, d: 0.016, g: 0.03 },
  ],
  tick3: [
    { type: 'square', f0: 1320, t: 0, d: 0.022, g: 0.054 },
    { type: 'sine', f0: 2050, t: 0, d: 0.016, g: 0.03 },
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
  /** 按鈕：輕柔的「啵」（Pop） */
  button: [
    { type: 'sine', f0: 820, f1: 430, t: 0, d: 0.055, g: 0.25, a: 0.002 },
    { type: 'noise', t: 0, d: 0.012, g: 0.045, a: 0.001, filter: { type: 'bandpass', f: 2200, q: 1.5 } },
  ],
  /** 工作人員揮手打招呼：輕快兩音 */
  wave: [
    { type: 'sine', f0: 783.99, t: 0, d: 0.12, g: 0.13, a: 0.01 },
    { type: 'sine', f0: 1046.5, t: 0.1, d: 0.22, g: 0.12, a: 0.01 },
    { type: 'triangle', f0: 1046.5, t: 0.1, d: 0.12, g: 0.03 },
  ],
  /** 走不到／被擋住：低沉、柔和的兩音，不刺耳 */
  unreachable: [
    { type: 'triangle', f0: 233.08, t: 0, d: 0.13, g: 0.17, a: 0.01 },
    { type: 'sine', f0: 196, t: 0.12, d: 0.2, g: 0.17, a: 0.01 },
  ],
  // ---- 第 6 階段的記憶小考（src/ui/quizUi.js）：抽題、答對、答錯（配方沿用第 5 階段，沒有改）----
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

/** 打字音：每幾個字才響一次（A 版每 2 字；B 版每 3 字） */
export const TYPING = { everyChars: 3 };

/** 打字機從 before 字前進到 after 字時要不要響（同一格前進很多字也只響一次；略過時不呼叫，所以不會連響） */
export function typingTick(before, after, every = TYPING.everyChars) {
  return Math.floor(after / every) > Math.floor(before / every);
}

/** 各房間的進門短音：以固定房間 ID 配對；沒有對應的用通用的 door。 */
export const DOOR_VARIANTS = { boss: 'doorBoss', data: 'doorData', schedule: 'doorSchedule', design: 'doorDesign', video: 'doorVideo', social: 'doorSocial' };

export function doorRecipe(roomId) {
  return Object.hasOwn(DOOR_VARIANTS, roomId ?? '') ? DOOR_VARIANTS[roomId] : 'door';
}

/** 記憶小考用的音效（第 5 階段先做好配方，第 6 階段開始觸發）。 */
export const RESERVED_SFX = ['gacha', 'correct', 'wrong'];

/** 對外可以播的音效名稱（不含 tick2／tick3 與各房間進門音的內部變體）。 */
export const SFX_NAMES = ['bounce', 'stopBounce', 'door', 'tick', 'panelOpen', 'panelClose', 'button', 'wave', 'unreachable', ...RESERVED_SFX];

export function recipeDuration(recipe) {
  return recipe.reduce((max, voice) => Math.max(max, voice.t + voice.d), 0);
}
