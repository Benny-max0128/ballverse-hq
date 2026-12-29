// 目前所在區域：依 layout.js 的房間、走道、大廳與室外範圍判斷，進出各有緩衝，站在門口不會反覆觸發。
import { getZones } from '../scene/layout.js';

/**
 * @param {{ hysteresis?: number, zones?: ReturnType<typeof getZones> }} [options]
 *   hysteresis：離開目前區域超過這個距離（m）才算換區域。
 */
export function createZoneTracker({ hysteresis = 0.3, zones = getZones() } = {}) {
  let current = null;

  const inside = (zone, x, z, margin) => {
    const [x1, z1, x2, z2] = zone.rect;
    return x >= x1 - margin && x <= x2 + margin && z >= z1 - margin && z <= z2 + margin;
  };

  /** 第一個包含這一點的區域（依 getZones 的順序：房間、走道、大廳、球場、前院）。 */
  function zoneAt(x, z) {
    for (const zone of zones) if (inside(zone, x, z, 0)) return zone;
    return null;
  }

  return {
    zones,
    zoneAt,
    get current() {
      return current;
    },
    /**
     * 更新位置。換區域時回傳 { zone, previous }，否則回傳 null。
     */
    update(x, z) {
      if (current && inside(current, x, z, hysteresis)) {
        // 還在目前區域的緩衝範圍內；只有更優先的區域（順序較前，例如前院裡的球場）
        // 而且已經走進去超過緩衝距離，才換過去
        const candidate = zoneAt(x, z);
        if (!candidate || candidate === current) return null;
        if (zones.indexOf(candidate) > zones.indexOf(current)) return null;
        if (!inside(candidate, x, z, -hysteresis)) return null;
        const previous = current;
        current = candidate;
        return { zone: current, previous };
      }
      const candidate = zoneAt(x, z);
      if (!candidate || candidate === current) return null;
      const previous = current;
      current = candidate;
      return { zone: current, previous };
    },
    reset() {
      current = null;
    },
  };
}
