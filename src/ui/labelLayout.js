// 浮動名牌的排版（純函式，可單獨測試）。
// 硬性規則：不互相重疊、不超出畫面、不遮住主視覺道具與頂部列、
//           指引線不穿過其他名牌也不互相交叉、名牌不蓋住其他房間的錨點。
// 偏好：離自己的房間越近越好，盡量不蓋到別的房間。
// 先試完整名牌（名稱＋部門長），放不下時全部改成精簡名牌（只留名稱）。
// 第 4 階段：名牌也不遮住 NPC（avoidRects）。先當成硬性規則；真的放不下時改成盡量避開（每蓋到一位成本很高）。
// 手機直式預設直接用精簡名牌，避免名牌大面積遮住 3D 場景。

const DIRECTIONS = [
  [0, -1], [0, 1], [-1, 0], [1, 0],
  [-0.7071, -0.7071], [0.7071, -0.7071], [-0.7071, 0.7071], [0.7071, 0.7071],
];
const DISTANCES = [0, 16, 32, 56, 84, 120, 160, 210, 270];
const LABEL_GAP = 6;
const ANCHOR_CLEARANCE = 8;
const MAX_STEPS = 60000;
const ROOM_PENALTY = 30; // 名牌每個取樣點落在別的房間上，等同多移動 30 px
const LEADER_COST = 10; // 需要指引線時的固定成本，鼓勵直接放在房間上
const AVOID_PENALTY = 400; // 放不下時：每蓋到一位人物等同多移動 400 px

/** 手機直式的判斷上限：寬度不超過這個值且畫面是直的。 */
export const COMPACT_MAX_WIDTH = 767;

/** 依畫面決定要嘗試的名牌樣式，依序嘗試。 */
export function preferredLabelModes({ width, height }) {
  return width <= COMPACT_MAX_WIDTH && height > width ? ['compact'] : ['full', 'compact'];
}

export const intersects = (a, b, gap = 0) =>
  a.x < b.x + b.w + gap && a.x + a.w + gap > b.x && a.y < b.y + b.h + gap && a.y + a.h + gap > b.y;

const contains = (rect, point, pad = 0) =>
  point.x >= rect.x - pad && point.x <= rect.x + rect.w + pad && point.y >= rect.y - pad && point.y <= rect.y + rect.h + pad;

/** 名牌外框上離錨點最近的點，用來畫指引線。 */
export function nearestPoint(rect, point) {
  return {
    x: Math.min(Math.max(point.x, rect.x), rect.x + rect.w),
    y: Math.min(Math.max(point.y, rect.y), rect.y + rect.h),
  };
}

const orient = (a, b, c) => Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));

function segmentsCross(p1, p2, q1, q2) {
  const d1 = orient(q1, q2, p1);
  const d2 = orient(q1, q2, p2);
  const d3 = orient(p1, p2, q1);
  const d4 = orient(p1, p2, q2);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

function segmentHitsRect(a, b, rect, pad = 2) {
  const r = { x: rect.x - pad, y: rect.y - pad, w: rect.w + pad * 2, h: rect.h + pad * 2 };
  if (contains(r, a) || contains(r, b)) return true;
  const corners = [
    { x: r.x, y: r.y }, { x: r.x + r.w, y: r.y }, { x: r.x + r.w, y: r.y + r.h }, { x: r.x, y: r.y + r.h },
  ];
  return corners.some((corner, i) => segmentsCross(a, b, corner, corners[(i + 1) % 4]));
}

/** 凸多邊形內點判斷（頂點依序排列）。 */
function insidePolygon(point, polygon) {
  let sign = 0;
  for (let i = 0; i < polygon.length; i += 1) {
    const turn = orient(polygon[i], polygon[(i + 1) % polygon.length], point);
    if (turn !== 0) {
      if (sign === 0) sign = turn;
      else if (turn !== sign) return false;
    }
  }
  return true;
}

/** 名牌蓋到其他房間的程度（3×3 取樣點）。 */
function foreignCoverage(rect, ownId, rooms) {
  let hits = 0;
  for (let i = 0; i < 3; i += 1) {
    for (let j = 0; j < 3; j += 1) {
      const point = { x: rect.x + (rect.w * (i + 0.5)) / 3, y: rect.y + (rect.h * (j + 0.5)) / 3 };
      if (rooms.some((room) => room.id !== ownId && insidePolygon(point, room.polygon))) hits += 1;
    }
  }
  return hits;
}

function candidates(item, size, context) {
  const { bounds, blocked, rooms, anchors } = context;
  const { anchor } = item;
  const list = [];
  for (const distance of DISTANCES) {
    const directions = distance === 0 ? [[0, 0]] : DIRECTIONS;
    for (const [dx, dy] of directions) {
      const cx = anchor.x + dx * (distance + (Math.abs(dx) * size.w) / 2);
      const cy = anchor.y + dy * (distance + (Math.abs(dy) * size.h) / 2);
      const rect = { x: cx - size.w / 2, y: cy - size.h / 2, w: size.w, h: size.h };
      const inside =
        rect.x >= bounds.x && rect.y >= bounds.y &&
        rect.x + rect.w <= bounds.x + bounds.w && rect.y + rect.h <= bounds.y + bounds.h;
      if (!inside) continue;
      if (blocked.some((other) => intersects(rect, other, 2))) continue;
      if (anchors.some((other) => other.id !== item.id && contains(rect, other, ANCHOR_CLEARANCE))) continue;
      const leader = distance > 0 ? { from: anchor, to: nearestPoint(rect, anchor) } : null;
      // 錨點本身落在受保護區域（例如高家具投影蓋到地板）時，允許指引線從裡面拉出來
      if (leader && blocked.some((other) => !contains(other, anchor) && segmentHitsRect(leader.from, leader.to, other, -2))) continue;
      const covered = context.soft.reduce((count, other) => count + (intersects(rect, other, 1) ? 1 : 0), 0);
      const cost = distance + (leader ? LEADER_COST : 0) + foreignCoverage(rect, item.id, rooms) * ROOM_PENALTY + covered * AVOID_PENALTY;
      list.push({ rect, leader, cost });
    }
  }
  return list.sort((a, b) => a.cost - b.cost);
}

function compatible(a, b) {
  if (intersects(a.rect, b.rect, LABEL_GAP)) return false;
  if (a.leader && segmentHitsRect(a.leader.from, a.leader.to, b.rect)) return false;
  if (b.leader && segmentHitsRect(b.leader.from, b.leader.to, a.rect)) return false;
  if (a.leader && b.leader && segmentsCross(a.leader.from, a.leader.to, b.leader.from, b.leader.to)) return false;
  return true;
}

/** 分支定界：在步數上限內找總成本最低的組合。 */
function search(items, mode, context) {
  const options = items.map((item) => ({ item, list: candidates(item, item[mode], context) }));
  if (options.some((option) => option.list.length === 0)) return null;
  options.sort((a, b) => a.list.length - b.list.length);
  const floor = options.map((option) => option.list[0].cost);
  const remaining = floor.map((_, i) => floor.slice(i).reduce((sum, value) => sum + value, 0));
  let best = null;
  let bestCost = Infinity;
  const chosen = [];
  let steps = 0;
  const walk = (index, cost) => {
    if (index === options.length) {
      bestCost = cost;
      best = chosen.slice();
      return;
    }
    for (const candidate of options[index].list) {
      if (steps >= MAX_STEPS) return;
      if (cost + candidate.cost + (remaining[index + 1] ?? 0) >= bestCost) break;
      steps += 1;
      if (!chosen.every((other) => compatible(candidate, other))) continue;
      chosen.push({ id: options[index].item.id, ...candidate });
      walk(index + 1, cost + candidate.cost);
      chosen.pop();
    }
  };
  walk(0, 0);
  return best;
}

/**
 * @param {{ items: { id: string, anchor: {x:number,y:number}, full: {w:number,h:number}, compact: {w:number,h:number} }[],
 *           viewport: { width: number, height: number }, protectedRects?: {x,y,w,h}[], avoidRects?: {x,y,w,h}[],
 *           rooms?: { id: string, polygon: {x,y}[] }[], modes?: ('full'|'compact')[], margin?: number }} input
 * @returns {{ mode: 'full'|'compact', ok: boolean, avoided?: boolean, placements: Map<string, { rect: {x,y,w,h}, leader: boolean }> }}
 */
export function placeLabels({ items, viewport, protectedRects = [], avoidRects = [], rooms = [], modes = ['full', 'compact'], margin = 8 }) {
  const bounds = { x: margin, y: margin, w: viewport.width - margin * 2, h: viewport.height - margin * 2 };
  const anchors = items.map((item) => ({ id: item.id, ...item.anchor }));
  const attempts = [{ blocked: [...protectedRects, ...avoidRects], soft: [] }];
  if (avoidRects.length) attempts.push({ blocked: protectedRects, soft: avoidRects });
  for (const attempt of attempts) {
    const context = { bounds, rooms, anchors, ...attempt };
    for (const mode of modes) {
      const result = search(items, mode, context);
      if (result) {
        return {
          mode,
          ok: true,
          avoided: attempt.soft.length === 0,
          placements: new Map(result.map(({ id, rect, leader }) => [id, { rect, leader: Boolean(leader) }])),
        };
      }
    }
  }
  // 空間真的不夠：精簡名牌放在錨點上並限制在畫面內，讓名稱至少可讀。
  const placements = new Map();
  for (const item of items) {
    const { w, h } = item.compact;
    const x = Math.min(Math.max(item.anchor.x - w / 2, bounds.x), bounds.x + bounds.w - w);
    const y = Math.min(Math.max(item.anchor.y - h / 2, bounds.y), bounds.y + bounds.h - h);
    placements.set(item.id, { rect: { x, y, w, h }, leader: false });
  }
  return { mode: 'compact', ok: false, placements };
}
