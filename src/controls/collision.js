// 球球的碰撞：球球是半徑 r 的圓，障礙物是對齊座標軸的矩形（牆、家具）與圓形（樹）。
// 每次移動切成每段不超過 MAX_STEP 的小步，每步把球球推出障礙物；撞牆時自然沿著牆滑動。
// 純計算模組，不碰 DOM，點地尋路、鍵盤、搖桿與自動測試共用。

/** 每一小步最多移動的距離（m）。比最薄的牆（0.2 m）小很多，不會一次穿過牆。 */
export const MAX_STEP = 0.1;
const SKIN = 1e-4;
/** 推出障礙物後允許的殘留重疊（m）。 */
const OVERLAP_TOLERANCE = 5e-4;

/**
 * @param {{ boxes: { id: string, rect: number[] }[], circles: { id: string, x: number, z: number, r: number }[] }} obstacles
 * @param {{ region: { x1: number, z1: number, x2: number, z2: number }, cell?: number }} options 空間索引涵蓋的範圍
 */
export function createCollisionWorld({ boxes, circles }, { region, cell = 2 }) {
  const shapes = [
    ...boxes.map(({ id, rect: [x1, z1, x2, z2] }) => ({ kind: 0, id, x1, z1, x2, z2 })),
    ...circles.map(({ id, x, z, r }) => ({ kind: 1, id, x, z, r, x1: x - r, z1: z - r, x2: x + r, z2: z + r })),
  ];
  const cols = Math.ceil((region.x2 - region.x1) / cell);
  const rows = Math.ceil((region.z2 - region.z1) / cell);
  const buckets = Array.from({ length: cols * rows }, () => []);
  const colOf = (x) => Math.max(0, Math.min(cols - 1, Math.floor((x - region.x1) / cell)));
  const rowOf = (z) => Math.max(0, Math.min(rows - 1, Math.floor((z - region.z1) / cell)));
  shapes.forEach((shape, index) => {
    for (let r = rowOf(shape.z1); r <= rowOf(shape.z2); r += 1) {
      for (let c = colOf(shape.x1); c <= colOf(shape.x2); c += 1) buckets[r * cols + c].push(index);
    }
  });

  // 查詢用的暫存：用戳記去除重複，不在每次查詢時建立新陣列
  const seen = new Uint32Array(shapes.length);
  let stamp = 0;
  const found = [];

  /** 與以 (x, z) 為中心、半徑 reach 的方形範圍相交的障礙物（回傳的陣列會被下次查詢覆寫）。 */
  function near(x, z, reach) {
    stamp += 1;
    found.length = 0;
    const r1 = rowOf(z - reach);
    const r2 = rowOf(z + reach);
    const c1 = colOf(x - reach);
    const c2 = colOf(x + reach);
    for (let r = r1; r <= r2; r += 1) {
      for (let c = c1; c <= c2; c += 1) {
        const bucket = buckets[r * cols + c];
        for (let k = 0; k < bucket.length; k += 1) {
          const index = bucket[k];
          if (seen[index] === stamp) continue;
          seen[index] = stamp;
          const s = shapes[index];
          if (s.x2 < x - reach || s.x1 > x + reach || s.z2 < z - reach || s.z1 > z + reach) continue;
          found.push(s);
        }
      }
    }
    return found;
  }

  /** 圓心到障礙物表面的有號距離（負值表示圓心在障礙物裡面）。 */
  function signedDistance(s, x, z) {
    if (s.kind === 1) return Math.hypot(x - s.x, z - s.z) - s.r;
    const dx = Math.max(s.x1 - x, 0, x - s.x2);
    const dz = Math.max(s.z1 - z, 0, z - s.z2);
    if (dx > 0 || dz > 0) return Math.hypot(dx, dz);
    return -Math.min(x - s.x1, s.x2 - x, z - s.z1, s.z2 - z);
  }

  /** 把圓推出所有重疊的障礙物；最多重複幾輪，處理牆角同時碰到兩面牆的情況。 */
  function resolve(pos, radius) {
    for (let iteration = 0; iteration < 4; iteration += 1) {
      let pushed = false;
      const list = near(pos.x, pos.z, radius + 0.01);
      for (let k = 0; k < list.length; k += 1) {
        const s = list[k];
        if (s.kind === 1) {
          const dx = pos.x - s.x;
          const dz = pos.z - s.z;
          const d = Math.hypot(dx, dz);
          const min = s.r + radius;
          if (d >= min) continue;
          if (d < 1e-9) {
            pos.x = s.x + min + SKIN;
          } else {
            const k2 = (min + SKIN) / d;
            pos.x = s.x + dx * k2;
            pos.z = s.z + dz * k2;
          }
          pushed = true;
          continue;
        }
        const cx = Math.max(s.x1, Math.min(pos.x, s.x2));
        const cz = Math.max(s.z1, Math.min(pos.z, s.z2));
        const dx = pos.x - cx;
        const dz = pos.z - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= radius * radius) continue;
        if (d2 > 1e-18) {
          const d = Math.sqrt(d2);
          const k2 = (radius + SKIN) / d;
          pos.x = cx + dx * k2;
          pos.z = cz + dz * k2;
        } else {
          // 圓心在矩形裡：從最近的一邊推出去
          const left = pos.x - s.x1;
          const right = s.x2 - pos.x;
          const top = pos.z - s.z1;
          const bottom = s.z2 - pos.z;
          const m = Math.min(left, right, top, bottom);
          if (m === left) pos.x = s.x1 - radius - SKIN;
          else if (m === right) pos.x = s.x2 + radius + SKIN;
          else if (m === top) pos.z = s.z1 - radius - SKIN;
          else pos.z = s.z2 + radius + SKIN;
        }
        pushed = true;
      }
      if (!pushed) return;
    }
  }

  function overlapAt(x, z, radius) {
    let worst = 0;
    const list = near(x, z, radius + 0.01);
    for (let k = 0; k < list.length; k += 1) worst = Math.max(worst, radius - signedDistance(list[k], x, z));
    return worst;
  }

  /** 移動後沒有重疊（或至少比原本好，例如一開始就卡在障礙物裡）才接受。 */
  const accept = (next, before) => next <= OVERLAP_TOLERANCE || next < before - 1e-6;

  return {
    shapes,
    near,
    signedDistance,
    resolve,
    /**
     * 移動 (dx, dz)，遇到障礙物沿表面滑動。直接修改並回傳 pos。
     * @param {{ x: number, z: number }} pos
     */
    move(pos, dx, dz, radius) {
      const length = Math.hypot(dx, dz);
      const steps = Math.max(1, Math.ceil(length / MAX_STEP));
      const sx = dx / steps;
      const sz = dz / steps;
      let overlap = overlapAt(pos.x, pos.z, radius);
      for (let i = 0; i < steps; i += 1) {
        const px = pos.x;
        const pz = pos.z;
        pos.x += sx;
        pos.z += sz;
        resolve(pos, radius);
        let next = overlapAt(pos.x, pos.z, radius);
        if (accept(next, overlap)) {
          overlap = next;
          continue;
        }
        // 兩個障礙物之間的空隙比球球窄時，兩邊互推會卡在中間重疊：
        // 這一步不接受，改成只走 x 或只走 z（還是不行就停在原地）
        pos.x = px + sx;
        pos.z = pz;
        resolve(pos, radius);
        next = overlapAt(pos.x, pos.z, radius);
        if (accept(next, overlap)) overlap = next;
        else {
          pos.x = px;
          pos.z = pz;
        }
        const qx = pos.x;
        const qz = pos.z;
        pos.z += sz;
        resolve(pos, radius);
        next = overlapAt(pos.x, pos.z, radius);
        if (accept(next, overlap)) overlap = next;
        else {
          pos.x = qx;
          pos.z = qz;
        }
      }
      return pos;
    },
    /** 圓與障礙物最深的重疊量（m），0 表示沒有重疊。 */
    penetration: overlapAt,
    /** 圓心到最近障礙物表面的距離（m）。 */
    clearance(x, z, reach = 2) {
      let best = reach;
      const list = near(x, z, reach);
      for (let k = 0; k < list.length; k += 1) best = Math.min(best, signedDistance(list[k], x, z));
      return best;
    },
  };
}
