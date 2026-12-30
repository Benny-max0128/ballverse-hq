// 球球與 NPC 的距離判斷（純邏輯，不碰 DOM 與 3D）：
// - 可以聊天的對象：同一間房、距離 1.6 m 內出現「聊天」；離開 2 m 才消失（避免在邊界閃爍）。
// - 揮手：球球走進同一間房、距離 2.5 m 內時揮手一次（一直站在旁邊不會一直揮）；同一位 8 秒內不重複。
// 距離都是球球中心到 NPC 站位中心（m）。

export const PROXIMITY = {
  enter: 1.6,
  exit: 2.0,
  wave: 2.5,
  waveCooldown: 8,
};

/**
 * @param {{ role: string, roomId: string, wx: number, wz: number, talk: 'chat' | 'wave' }[]} spots
 * @param {Partial<typeof PROXIMITY>} [options]
 */
export function createProximity(spots, options = {}) {
  const o = { ...PROXIMITY, ...options };
  let current = null;
  const lastWave = new Map();
  const inside = new Set();
  const waves = [];

  const distance = (spot, x, z) => Math.hypot(spot.wx - x, spot.wz - z);

  return {
    get current() {
      return current;
    },
    /**
     * @param {number} x 球球位置
     * @param {number} z
     * @param {string | null} roomId 球球目前所在的房間（不在房間裡時為 null）
     * @param {number} now 秒
     * @returns {{ current: object | null, changed: boolean, waves: object[] }} waves：這一格要揮手的 NPC（陣列會重用）
     */
    update(x, z, roomId, now) {
      waves.length = 0;
      const before = current;
      // 目前的對象：還在同一間房、距離不到 exit 就維持
      if (current && (current.roomId !== roomId || distance(current, x, z) > o.exit)) current = null;
      if (!current) {
        let best = null;
        let bestDistance = o.enter;
        for (const spot of spots) {
          if (spot.talk !== 'chat' || spot.roomId !== roomId) continue;
          const d = distance(spot, x, z);
          if (d <= bestDistance) {
            best = spot;
            bestDistance = d;
          }
        }
        current = best;
      }
      for (const spot of spots) {
        const near = spot.roomId === roomId && distance(spot, x, z) <= o.wave;
        if (!near) {
          inside.delete(spot.role);
          continue;
        }
        if (inside.has(spot.role)) continue;
        inside.add(spot.role);
        const last = lastWave.get(spot.role);
        if (last !== undefined && now - last < o.waveCooldown) continue;
        lastWave.set(spot.role, now);
        waves.push(spot);
      }
      return { current, changed: current !== before, waves };
    },
    /** 清掉目前對象（例如切到文字版）。揮手冷卻時間保留。 */
    reset() {
      current = null;
      inside.clear();
    },
  };
}
