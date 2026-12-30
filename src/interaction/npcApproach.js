// 點 NPC 時自動走到旁邊：在 NPC 周圍找一個球球走得到、在同一間房的位置，不自動開始聊天。
// 偏好：NPC 的正面、不擋在 NPC 和鏡頭中間（鏡頭在東南方）、離球球近。
import { CHARACTER_RADIUS, getRoom } from '../scene/layout.js';

export const APPROACH = {
  /** 球球中心離 NPC 碰撞圓的距離（m），由近到遠嘗試。 */
  gaps: [0.12, 0.3, 0.5],
  angles: 16,
  /** 坐著的工作人員沒有碰撞圓，用座位大小估計。 */
  seatedRadius: 0.45,
};

const CAMERA_GROUND = { x: Math.SQRT1_2, z: Math.SQRT1_2 };

/**
 * 球球所在的連通區塊。球球可以貼著家具或 NPC 站（碰撞只算身體半徑），但導航格子多留了安全距離，
 * 所以腳下的格子可能算「不可走」；這時和尋路一樣，改用 1 m 內最近的可走格子。
 */
function componentNear(nav, { x, z }) {
  const here = nav.componentAt(x, z);
  if (here >= 0) return here;
  const index = nav.nearestFree(x, z, 1.0);
  return index >= 0 ? nav.component[index] : -1;
}

/**
 * NPC 周圍可以站的位置，依偏好排序。
 * @param {{ wx: number, wz: number, yaw: number, r: number, roomId: string }} spot
 * @param {{ componentAt: (x: number, z: number) => number }} nav
 * @param {{ x: number, z: number }} from 球球目前位置
 * @param {{ maxDistance: number }} options 離 NPC 中心最遠多少（m），通常是聊天距離
 */
export function approachCandidates(spot, nav, from, { maxDistance }) {
  const room = getRoom(spot.roomId);
  const here = componentNear(nav, from);
  const body = spot.r > 0 ? spot.r : APPROACH.seatedRadius;
  const fx = Math.sin(spot.yaw);
  const fz = Math.cos(spot.yaw);
  const list = [];
  for (const gap of APPROACH.gaps) {
    const d = body + CHARACTER_RADIUS + gap;
    if (d > maxDistance - 0.05) continue;
    for (let i = 0; i < APPROACH.angles; i += 1) {
      const a = (i / APPROACH.angles) * Math.PI * 2;
      const dx = Math.sin(a);
      const dz = Math.cos(a);
      const x = spot.wx + dx * d;
      const z = spot.wz + dz * d;
      if (x < room.x + CHARACTER_RADIUS || x > room.x + room.w - CHARACTER_RADIUS) continue;
      if (z < room.z + CHARACTER_RADIUS || z > room.z + room.d - CHARACTER_RADIUS) continue;
      if (here < 0 || nav.componentAt(x, z) !== here) continue;
      const front = dx * fx + dz * fz; // 1 = 正前方
      const blocksView = Math.max(0, dx * CAMERA_GROUND.x + dz * CAMERA_GROUND.z - 0.3); // 站在 NPC 和鏡頭中間
      const travel = Math.hypot(x - from.x, z - from.z);
      const score = (1 - front) * 1.2 + blocksView * 2.5 + travel * 0.08 + gap * 0.5;
      list.push({ x, z, score });
    }
  }
  return list.sort((p, q) => p.score - q.score);
}

/**
 * 規劃走到 NPC 旁邊的路線。成功回傳 { ok: true, x, z }（實際目標）並已開始走；失敗回傳 { ok: false }。
 * @param {object} spot
 * @param {ReturnType<import('../controls/mover.js').createMover>} mover
 * @param {object} nav
 * @param {{ maxDistance: number, tries?: number }} options
 */
export function approachNpc(spot, mover, nav, { maxDistance, tries = 6 }) {
  const from = { x: mover.state.x, z: mover.state.z };
  const candidates = approachCandidates(spot, nav, from, { maxDistance });
  let ms = 0;
  for (const candidate of candidates.slice(0, tries)) {
    const result = mover.goTo(candidate.x, candidate.z, { snapRadius: 0.2 });
    ms += result.ms ?? 0;
    if (!result.ok) continue;
    const goal = mover.state.path.goal;
    if (Math.hypot(goal.x - spot.wx, goal.z - spot.wz) > maxDistance - 0.02) {
      mover.halt();
      continue;
    }
    return { ok: true, x: goal.x, z: goal.z, ms };
  }
  return { ok: false, ms };
}
