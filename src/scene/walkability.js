// 以格子模擬角色能走到哪裡，用來驗證配置；第 3 階段的點地移動也可沿用同一份格子。
import { BUILDING, CHARACTER_RADIUS, ENTRANCE, getCollisionBoxes } from './layout.js';

const CELL = 0.1;

/** 點到矩形的最短距離。 */
function distanceToRect(px, pz, [x1, z1, x2, z2]) {
  const dx = Math.max(x1 - px, 0, px - x2);
  const dz = Math.max(z1 - pz, 0, pz - z2);
  return Math.hypot(dx, dz);
}

/**
 * 建立可走格子：角色中心離任何障礙物至少一個半徑，且在建築內。
 * @returns {{ cols: number, rows: number, cell: number, free: Uint8Array }}
 */
export function buildWalkGrid({ radius = CHARACTER_RADIUS, boxes = getCollisionBoxes() } = {}) {
  const cols = Math.round(BUILDING.width / CELL);
  const rows = Math.round(BUILDING.depth / CELL);
  const free = new Uint8Array(cols * rows);
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const px = (c + 0.5) * CELL;
      const pz = (r + 0.5) * CELL;
      const insideBuilding =
        px >= radius && px <= BUILDING.width - radius && pz >= radius && pz <= BUILDING.depth - radius;
      free[r * cols + c] = insideBuilding ? 1 : 0;
    }
  }
  for (const { rect } of boxes) {
    const [x1, z1, x2, z2] = rect;
    const c1 = Math.max(0, Math.floor((x1 - radius) / CELL));
    const c2 = Math.min(cols - 1, Math.ceil((x2 + radius) / CELL));
    const r1 = Math.max(0, Math.floor((z1 - radius) / CELL));
    const r2 = Math.min(rows - 1, Math.ceil((z2 + radius) / CELL));
    for (let r = r1; r <= r2; r += 1) {
      for (let c = c1; c <= c2; c += 1) {
        if (distanceToRect((c + 0.5) * CELL, (r + 0.5) * CELL, rect) < radius) free[r * cols + c] = 0;
      }
    }
  }
  return { cols, rows, cell: CELL, free };
}

/** 從主入口內側出發，四方向擴散，標記走得到的格子。 */
export function floodFromEntrance(grid) {
  const { cols, rows, cell, free } = grid;
  const reached = new Uint8Array(cols * rows);
  const startC = Math.floor((ENTRANCE.from + ENTRANCE.to) / 2 / cell);
  const startR = Math.floor((BUILDING.depth - 0.6) / cell);
  const start = startR * cols + startC;
  if (!free[start]) return reached;
  const queue = [start];
  reached[start] = 1;
  while (queue.length > 0) {
    const index = queue.pop();
    const c = index % cols;
    const r = (index - c) / cols;
    for (const [nc, nr] of [[c + 1, r], [c - 1, r], [c, r + 1], [c, r - 1]]) {
      if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
      const next = nr * cols + nc;
      if (free[next] && !reached[next]) {
        reached[next] = 1;
        queue.push(next);
      }
    }
  }
  return reached;
}

/** 每間房：可走面積與從入口走得到的比例。 */
export function measureRooms(rooms) {
  const grid = buildWalkGrid();
  const reached = floodFromEntrance(grid);
  const { cols, cell, free } = grid;
  return rooms.map((room) => {
    let freeCells = 0;
    let reachedCells = 0;
    for (let r = Math.floor(room.z / cell); r < Math.floor((room.z + room.d) / cell); r += 1) {
      for (let c = Math.floor(room.x / cell); c < Math.floor((room.x + room.w) / cell); c += 1) {
        const index = r * cols + c;
        if (free[index]) {
          freeCells += 1;
          reachedCells += reached[index];
        }
      }
    }
    return {
      id: room.id,
      walkableArea: (freeCells * cell * cell),
      reachedArea: (reachedCells * cell * cell),
      ratio: freeCells === 0 ? 0 : reachedCells / freeCells,
    };
  });
}
