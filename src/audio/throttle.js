// 音效節流（純邏輯）：同一種音效有最短間隔，所有音效另有全域最短間隔與同時發聲上限，避免疊成一團。
export const THROTTLE = {
  globalGapMs: 25,
  maxVoices: 10,
  gapMs: { bounce: 95, stopBounce: 400, door: 450, tick: 60, panelOpen: 160, panelClose: 160, button: 90, wave: 1500, unreachable: 900, gacha: 300, correct: 300, wrong: 300 },
  defaultGapMs: 100,
  /** 這些是重要的提示音：不受全域最短間隔限制（不會被剛好同時的落地音或打字音擋掉）。 */
  priority: ['door', 'panelOpen', 'panelClose', 'button', 'wave', 'unreachable', 'gacha', 'correct', 'wrong'],
};

export function createThrottle(config = THROTTLE) {
  const lastByName = new Map();
  let last = -Infinity;
  const voices = []; // 各個音效的結束時間（ms）

  return {
    /** @returns {boolean} 這次可以播嗎；可以的話同時登記。 */
    allow(name, now, durationMs = 200) {
      if (now - last < config.globalGapMs && !config.priority?.includes(name)) return false;
      const gap = config.gapMs[name] ?? config.defaultGapMs;
      if (now - (lastByName.get(name) ?? -Infinity) < gap) return false;
      while (voices.length > 0 && voices[0] <= now) voices.shift();
      if (voices.length >= config.maxVoices) return false;
      last = now;
      lastByName.set(name, now);
      voices.push(now + durationMs);
      voices.sort((a, b) => a - b);
      return true;
    },
    reset() {
      lastByName.clear();
      last = -Infinity;
      voices.length = 0;
    },
  };
}
