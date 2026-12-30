// 點地移動的路徑規劃：與碰撞同一份障礙物，建成 0.25 m 的格子地圖，用 A* 找路，再把鋸齒路線拉直。
// 純計算模組，不碰 DOM。

const SQRT2 = Math.SQRT2;
// 8 個方向：右、左、下、上，然後 4 個斜角（斜走時兩側的直向格子都要能走，不切牆角）
const DC = [1, -1, 0, 0, 1, 1, -1, -1];
const DR = [0, 0, 1, -1, 1, -1, 1, -1];

/** 最小堆積：依 f 值取出格子編號。 */
function createHeap(capacity) {
  const items = new Int32Array(capacity);
  const keys = new Float64Array(capacity);
  let size = 0;
  return {
    get size() {
      return size;
    },
    clear() {
      size = 0;
    },
    push(item, key) {
      let i = size;
      size += 1;
      while (i > 0) {
        const parent = (i - 1) >> 1;
        if (keys[parent] <= key) break;
        items[i] = items[parent];
        keys[i] = keys[parent];
        i = parent;
      }
      items[i] = item;
      keys[i] = key;
    },
    pop() {
      const top = items[0];
      size -= 1;
      const item = items[size];
      const key = keys[size];
      let i = 0;
      for (;;) {
        let child = 2 * i + 1;
        if (child >= size) break;
        if (child + 1 < size && keys[child + 1] < keys[child]) child += 1;
        if (keys[child] >= key) break;
        items[i] = items[child];
        keys[i] = keys[child];
        i = child;
      }
      items[i] = item;
      keys[i] = key;
      return top;
    },
  };
}

/**
 * @param {{ boxes: { rect: number[] }[], circles: { x: number, z: number, r: number }[] }} obstacles
 * @param {{ region: { x1: number, z1: number, x2: number, z2: number }, clearance: number, cell?: number }} options
 *   clearance：格子中心離障礙物至少多遠才算可走（角色半徑再加一點餘裕）。
 */
export function createNavGrid({ boxes, circles }, { region, clearance, cell = 0.25 }) {
  const cols = Math.ceil((region.x2 - region.x1) / cell);
  const rows = Math.ceil((region.z2 - region.z1) / cell);
  const count = cols * rows;
  const free = new Uint8Array(count).fill(1);
  const cx = (c) => region.x1 + (c + 0.5) * cell;
  const cz = (r) => region.z1 + (r + 0.5) * cell;
  const clampC = (c) => Math.max(0, Math.min(cols - 1, c));
  const clampR = (r) => Math.max(0, Math.min(rows - 1, r));

  for (const { rect: [x1, z1, x2, z2] } of boxes) {
    const c1 = clampC(Math.floor((x1 - clearance - region.x1) / cell));
    const c2 = clampC(Math.ceil((x2 + clearance - region.x1) / cell));
    const r1 = clampR(Math.floor((z1 - clearance - region.z1) / cell));
    const r2 = clampR(Math.ceil((z2 + clearance - region.z1) / cell));
    for (let r = r1; r <= r2; r += 1) {
      const pz = cz(r);
      const dz = Math.max(z1 - pz, 0, pz - z2);
      for (let c = c1; c <= c2; c += 1) {
        const px = cx(c);
        const dx = Math.max(x1 - px, 0, px - x2);
        if (dx * dx + dz * dz < clearance * clearance) free[r * cols + c] = 0;
      }
    }
  }
  for (const { x, z, r: radius } of circles) {
    const reach = radius + clearance;
    for (let r = clampR(Math.floor((z - reach - region.z1) / cell)); r <= clampR(Math.ceil((z + reach - region.z1) / cell)); r += 1) {
      for (let c = clampC(Math.floor((x - reach - region.x1) / cell)); c <= clampC(Math.ceil((x + reach - region.x1) / cell)); c += 1) {
        if (Math.hypot(cx(c) - x, cz(r) - z) < reach) free[r * cols + c] = 0;
      }
    }
  }

  /** 斜走時兩側的直向格子都要能走。 */
  function canStep(c, r, k) {
    const nc = c + DC[k];
    const nr = r + DR[k];
    if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) return false;
    if (!free[nr * cols + nc]) return false;
    if (k >= 4 && (!free[r * cols + nc] || !free[nr * cols + c])) return false;
    return true;
  }

  // 連通區塊：與 A* 相同的移動規則，「到得了嗎」可以立即回答
  const component = new Int32Array(count).fill(-1);
  let components = 0;
  const stack = new Int32Array(count);
  for (let start = 0; start < count; start += 1) {
    if (!free[start] || component[start] >= 0) continue;
    let top = 0;
    stack[top++] = start;
    component[start] = components;
    while (top > 0) {
      const index = stack[--top];
      const c = index % cols;
      const r = (index - c) / cols;
      for (let k = 0; k < 8; k += 1) {
        if (!canStep(c, r, k)) continue;
        const next = (r + DR[k]) * cols + c + DC[k];
        if (component[next] < 0) {
          component[next] = components;
          stack[top++] = next;
        }
      }
    }
    components += 1;
  }

  /** 每個連通區塊的格子數。很小的區塊（夾在家具與 NPC 之間的窄縫）走得進去、卻走不出去。 */
  const componentSize = new Int32Array(components);
  for (let i = 0; i < count; i += 1) if (component[i] >= 0) componentSize[component[i]] += 1;
  const POCKET_CELLS = 64;
  const POCKET_ESCAPE = 1.8; // 公尺：從窄縫往外找大區塊的最遠距離
  const inPocket = (index) => free[index] && componentSize[component[index]] < POCKET_CELLS;

  const cellOf = (x, z) => {
    const c = Math.floor((x - region.x1) / cell);
    const r = Math.floor((z - region.z1) / cell);
    if (c < 0 || r < 0 || c >= cols || r >= rows) return -1;
    return r * cols + c;
  };

  /** 在 maxDistance 內找離 (x, z) 最近、而且屬於 wantedComponent 的可走格子（-1 表示不限）。 */
  function nearestFree(x, z, maxDistance, wantedComponent = -1, accept = null) {
    const c0 = Math.floor((x - region.x1) / cell);
    const r0 = Math.floor((z - region.z1) / cell);
    const span = Math.ceil(maxDistance / cell) + 1;
    let best = -1;
    let bestD = maxDistance * maxDistance;
    for (let r = Math.max(0, r0 - span); r <= Math.min(rows - 1, r0 + span); r += 1) {
      for (let c = Math.max(0, c0 - span); c <= Math.min(cols - 1, c0 + span); c += 1) {
        const index = r * cols + c;
        if (!free[index]) continue;
        if (wantedComponent >= 0 && component[index] !== wantedComponent) continue;
        if (accept && !accept(index)) continue;
        const d = (cx(c) - x) ** 2 + (cz(r) - z) ** 2;
        if (d <= bestD) {
          bestD = d;
          best = index;
        }
      }
    }
    return best;
  }

  /** 線段經過的格子都可走（每 cell/3 取樣一次）。 */
  function lineOfSight(ax, az, bx, bz) {
    const length = Math.hypot(bx - ax, bz - az);
    const steps = Math.max(1, Math.ceil(length / (cell / 3)));
    for (let i = 1; i < steps; i += 1) {
      const t = i / steps;
      const index = cellOf(ax + (bx - ax) * t, az + (bz - az) * t);
      if (index < 0 || !free[index]) return false;
    }
    return true;
  }

  const g = new Float64Array(count);
  const parent = new Int32Array(count);
  const visited = new Uint32Array(count);
  const closed = new Uint32Array(count);
  let stamp = 0;
  const heap = createHeap(count * 8);

  function astar(start, goal) {
    stamp += 1;
    heap.clear();
    const gc = goal % cols;
    const gr = (goal - gc) / cols;
    const h = (index) => {
      const c = index % cols;
      const r = (index - c) / cols;
      const dx = Math.abs(c - gc);
      const dy = Math.abs(r - gr);
      return (Math.max(dx, dy) + (SQRT2 - 1) * Math.min(dx, dy)) * cell;
    };
    visited[start] = stamp;
    g[start] = 0;
    parent[start] = -1;
    heap.push(start, h(start));
    let expanded = 0;
    while (heap.size > 0) {
      const index = heap.pop();
      if (closed[index] === stamp) continue;
      closed[index] = stamp;
      expanded += 1;
      if (index === goal) break;
      const c = index % cols;
      const r = (index - c) / cols;
      for (let k = 0; k < 8; k += 1) {
        if (!canStep(c, r, k)) continue;
        const next = (r + DR[k]) * cols + c + DC[k];
        if (closed[next] === stamp) continue;
        const cost = g[index] + (k >= 4 ? SQRT2 : 1) * cell;
        if (visited[next] !== stamp || cost < g[next]) {
          visited[next] = stamp;
          g[next] = cost;
          parent[next] = index;
          heap.push(next, cost + h(next));
        }
      }
    }
    if (closed[goal] !== stamp) return { cells: null, expanded };
    const cells = [];
    for (let index = goal; index >= 0; index = parent[index]) cells.push(index);
    cells.reverse();
    return { cells, expanded };
  }

  /**
   * 起點實際使用的格子：腳下可走就用腳下；站在不可走的格子、或站在窄縫形成的微小孤立區時，
   * 改用附近「走得過去」的大區塊格子（canReach 檢查中間沒有牆或家具）。找不到回傳 index -1。
   */
  function resolveStart(sx, sz, startRadius, canReach) {
    let index = cellOf(sx, sz);
    let snapped = index < 0 || !free[index];
    if (snapped || inPocket(index)) {
      const out = nearestFree(sx, sz, POCKET_ESCAPE, -1, (i) => {
        if (inPocket(i)) return false;
        if (!canReach) return true;
        const c = centerOf(i);
        return canReach(sx, sz, c.x, c.z);
      });
      if (out >= 0) {
        index = out;
        snapped = true;
      } else if (snapped) {
        index = nearestFree(sx, sz, startRadius);
      }
    }
    return { index, snapped };
  }

  function centerOf(index) {
    const c = index % cols;
    return { x: cx(c), z: cz((index - c) / cols) };
  }

  return {
    cols,
    rows,
    cell,
    region,
    free,
    component,
    components,
    cellOf,
    lineOfSight,
    nearestFree,
    center: centerOf,
    /** 這一點所在格子的連通區塊編號（-1 表示不可走）。 */
    /** 球球實際會被當成在哪個連通區塊（站在窄縫或貼著家具時，是附近走得過去的大區塊；-1 表示找不到）。 */
    componentFor(x, z, { canReach = null, startRadius = 1.0 } = {}) {
      const { index } = resolveStart(x, z, startRadius, canReach);
      return index >= 0 ? component[index] : -1;
    },
    componentAt(x, z) {
      const index = cellOf(x, z);
      return index >= 0 && free[index] ? component[index] : -1;
    },
    /**
     * 從 (sx, sz) 找路到 (tx, tz)。點到障礙物或不可走的地方時，改走到 snapRadius 內最近的可走點。
     * @returns {{ ok: true, points: { x: number, z: number }[], length: number, snapped: boolean, ms: number }
     *   | { ok: false, reason: 'start' | 'unreachable', ms: number }}
     */
    findPath(sx, sz, tx, tz, { snapRadius = 1.2, startRadius = 1.0, canReach = null } = {}) {
      const t0 = performance.now();
      const origin = resolveStart(sx, sz, startRadius, canReach);
      let start = origin.index;
      const startSnapped = origin.snapped;
      if (start < 0) return { ok: false, reason: 'start', ms: performance.now() - t0 };
      const wanted = component[start];
      let goal = cellOf(tx, tz);
      let snapped = false;
      if (goal < 0 || !free[goal] || component[goal] !== wanted) {
        goal = nearestFree(tx, tz, snapRadius, wanted);
        snapped = true;
      }
      if (goal < 0) return { ok: false, reason: 'unreachable', ms: performance.now() - t0 };
      const { cells } = astar(start, goal);
      if (!cells) return { ok: false, reason: 'unreachable', ms: performance.now() - t0 };
      const end = snapped ? centerOf(goal) : { x: tx, z: tz };
      // 拉直：從目前點往後找最遠、中間都可走的格子中心
      const raw = cells.map(centerOf);
      raw[raw.length - 1] = end;
      const points = [];
      let from = { x: sx, z: sz };
      // 起點離障礙物太近（在不可走的格子裡）時，先走到最近的可走格子
      if (startSnapped && raw.length > 1) {
        points.push(raw[0]);
        from = raw[0];
      }
      let i = 0;
      while (i < raw.length - 1) {
        let j = raw.length - 1;
        while (j > i + 1 && !lineOfSight(from.x, from.z, raw[j].x, raw[j].z)) j -= 1;
        points.push(raw[j]);
        from = raw[j];
        i = j;
      }
      if (points.length === 0) points.push(end);
      let length = 0;
      let px = sx;
      let pz = sz;
      for (const p of points) {
        length += Math.hypot(p.x - px, p.z - pz);
        px = p.x;
        pz = p.z;
      }
      return { ok: true, points, length, snapped, ms: performance.now() - t0 };
    },
  };
}
