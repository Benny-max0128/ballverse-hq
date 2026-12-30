// 球球的移動：手動（鍵盤、搖桿）與自動（點地板）共用同一套速度、轉向與碰撞。
// 純計算模組，不碰 DOM；遊戲畫面、自動巡迴測試與 Node 測試都用它。
import { createCollisionWorld } from './collision.js';
import { createNavGrid } from './navGrid.js';
import { CHARACTER_RADIUS, DIORAMA, SPAWN, getObstacles, groundHeight } from '../scene/layout.js';

export const MOVE = {
  speed: 3.2, // m/s，使用者已確認
  /** 約 0.12 秒加速到全速。 */
  accelTau: 0.04,
  /** 放開後約 0.18 秒完全停下（只再滑行約 11 cm）。 */
  stopTau: 0.035,
  turnRate: (720 * Math.PI) / 180,
  /** 待機 3 秒後慢慢轉向鏡頭。 */
  faceCameraAfter: 3,
  faceCameraRate: (90 * Math.PI) / 180,
  cameraYaw: Math.PI / 4,
  /** 點地尋路時，路線離障礙物比碰撞半徑多留的空間。 */
  navMargin: 0.12,
  /** 經過轉角路點時提前轉向的距離。 */
  waypointReach: 0.3,
  arriveDistance: 0.06,
  /** 自動走路時 0.6 秒內前進不到 0.1 m 就算卡住。 */
  stuckWindow: 0.6,
  stuckDistance: 0.1,
};

/** 碰撞世界與導航格子；整個遊戲只建一次。 */
export function createWalkWorld({ radius = CHARACTER_RADIUS } = {}) {
  const obstacles = getObstacles();
  const region = { x1: DIORAMA.x1 - 1, z1: DIORAMA.z1 - 1, x2: DIORAMA.x2 + 1, z2: DIORAMA.z2 + 1 };
  const t0 = performance.now();
  const collision = createCollisionWorld(obstacles, { region });
  const nav = createNavGrid(obstacles, { region, clearance: radius + MOVE.navMargin });
  return { obstacles, region, collision, nav, radius, buildMs: performance.now() - t0 };
}

function angleDelta(from, to) {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * @param {ReturnType<typeof createWalkWorld>} world
 * @param {{ x?: number, z?: number, yaw?: number }} [start]
 */
export function createMover(world, start = SPAWN) {
  const { collision, nav, radius } = world;
  const state = {
    x: start.x,
    z: start.z,
    y: groundHeight(start.x, start.z),
    yaw: start.yaw ?? MOVE.cameraYaw,
    vx: 0,
    vz: 0,
    speed: 0,
    idleTime: 0,
    path: null, // { points, index, goal: {x,z}, replanned }
    stuck: { time: 0, x: start.x, z: start.z },
    /** 停下後要面向的方向（例如走到 NPC 旁邊後面向 NPC）；null 表示照常待機 3 秒後轉向鏡頭。 */
    faceYaw: null,
  };
  const pos = { x: state.x, z: state.z };
  const events = [];

  function setPath(result, goal) {
    state.path = { points: result.points, index: 0, goal, replanned: false };
    state.stuck.time = 0;
    state.stuck.x = state.x;
    state.stuck.z = state.z;
  }

  /** 從 (ax, az) 直線走到 (bx, bz) 會不會被牆或家具擋住（用真正的碰撞模擬一次）。 */
  function canReach(ax, az, bx, bz) {
    const probe = { x: ax, z: az };
    collision.move(probe, bx - ax, bz - az, radius);
    return Math.hypot(probe.x - bx, probe.z - bz) < 0.08;
  }

  /** 規劃到 (x, z) 的路線，成功就開始走。 */
  function goTo(x, z, options) {
    const result = nav.findPath(state.x, state.z, x, z, { canReach, ...options });
    if (!result.ok) return result;
    state.faceYaw = null;
    const last = result.points[result.points.length - 1];
    setPath(result, { x: last.x, z: last.z });
    return result;
  }

  function stopPath(reason) {
    if (!state.path) return;
    state.path = null;
    events.push({ type: reason });
  }

  /** 自動走路的目標方向與力道。 */
  function autoInput() {
    const path = state.path;
    let target = path.points[path.index];
    let dx = target.x - state.x;
    let dz = target.z - state.z;
    let d = Math.hypot(dx, dz);
    while (path.index < path.points.length - 1 && d < MOVE.waypointReach) {
      path.index += 1;
      target = path.points[path.index];
      dx = target.x - state.x;
      dz = target.z - state.z;
      d = Math.hypot(dx, dz);
    }
    const last = path.index === path.points.length - 1;
    if (last && d < MOVE.arriveDistance) {
      stopPath('arrived');
      return null;
    }
    // 最後一段減速，停得準又不會衝過頭
    const m = last ? Math.min(1, Math.max(0.2, d / 0.5)) : 1;
    return { x: dx / d, z: dz / d, m, distance: d, last };
  }

  /**
   * @param {number} dt 秒（呼叫端已限制在 0.1 秒內）
   * @param {{ x: number, z: number, m: number } | null} manual 手動輸入的世界方向（單位向量）與力道 0–1
   */
  function update(dt, manual) {
    events.length = 0;
    if (manual && manual.m > 0) state.faceYaw = null;
    if (manual && manual.m > 0 && state.path) stopPath('cancelled');
    let input = manual && manual.m > 0 ? manual : null;
    let finalApproach = null;
    if (!input && state.path) {
      input = autoInput();
      if (input?.last) finalApproach = input;
    }

    const tx = input ? input.x * input.m * MOVE.speed : 0;
    const tz = input ? input.z * input.m * MOVE.speed : 0;
    const tau = input ? MOVE.accelTau : MOVE.stopTau;
    const k = 1 - Math.exp(-dt / tau);
    state.vx += (tx - state.vx) * k;
    state.vz += (tz - state.vz) * k;
    if (!input && Math.hypot(state.vx, state.vz) < 0.02) {
      state.vx = 0;
      state.vz = 0;
    }

    let mx = state.vx * dt;
    let mz = state.vz * dt;
    // 最後一段不超過剩下的距離，避免在目標附近來回
    if (finalApproach) {
      const step = Math.hypot(mx, mz);
      if (step > finalApproach.distance) {
        mx *= finalApproach.distance / step;
        mz *= finalApproach.distance / step;
      }
    }
    pos.x = state.x;
    pos.z = state.z;
    collision.move(pos, mx, mz, radius);
    const ax = pos.x - state.x;
    const az = pos.z - state.z;
    state.x = pos.x;
    state.z = pos.z;
    state.speed = dt > 0 ? Math.hypot(ax, az) / dt : 0;

    // 轉向：面向實際移動方向；站著不動 3 秒後轉向鏡頭
    if (state.speed > 0.2 && (Math.abs(state.vx) + Math.abs(state.vz)) > 0.2) {
      state.idleTime = 0;
      const target = Math.atan2(state.vx, state.vz);
      const delta = angleDelta(state.yaw, target);
      state.yaw += Math.sign(delta) * Math.min(Math.abs(delta), MOVE.turnRate * dt);
    } else if (!input) {
      state.idleTime += dt;
      if (state.faceYaw !== null && !state.path) {
        const delta = angleDelta(state.yaw, state.faceYaw);
        state.yaw += Math.sign(delta) * Math.min(Math.abs(delta), MOVE.turnRate * 0.5 * dt);
      } else if (state.idleTime > MOVE.faceCameraAfter) {
        const delta = angleDelta(state.yaw, MOVE.cameraYaw);
        state.yaw += Math.sign(delta) * Math.min(Math.abs(delta), MOVE.faceCameraRate * dt);
      }
    }

    // 地面高度：小台階與緩坡平順跟上
    const ground = groundHeight(state.x, state.z);
    const dy = ground - state.y;
    state.y = Math.abs(dy) < 0.002 ? ground : state.y + dy * Math.min(1, dt * 20);

    // 自動走路卡住：先從目前位置重新規劃一次，還是走不動就停下並提示
    if (state.path) {
      state.stuck.time += dt;
      if (state.stuck.time >= MOVE.stuckWindow) {
        const moved = Math.hypot(state.x - state.stuck.x, state.z - state.stuck.z);
        if (moved < MOVE.stuckDistance) {
          const { goal, replanned } = state.path;
          if (!replanned) {
            const result = nav.findPath(state.x, state.z, goal.x, goal.z, { canReach });
            if (result.ok) {
              setPath(result, goal);
              state.path.replanned = true;
              events.push({ type: 'replanned' });
            } else {
              stopPath('blocked');
            }
          } else {
            stopPath('blocked');
          }
        } else if (state.path) {
          state.stuck.time = 0;
          state.stuck.x = state.x;
          state.stuck.z = state.z;
        }
      }
    }
    return events;
  }

  return {
    state,
    events,
    goTo,
    canReach,
    update,
    /** 停下後面向 (x, z)（呼叫端在路線結束後設定；手動移動或新路線會取消）。 */
    faceToward(x, z) {
      state.faceYaw = Math.atan2(x - state.x, z - state.z);
    },
    /** 停止一切移動（清空輸入時呼叫）。 */
    halt() {
      if (state.path) stopPath('cancelled');
      state.vx = 0;
      state.vz = 0;
      state.speed = 0;
    },
    get moving() {
      return state.speed > 0.05 || Boolean(state.path) || Math.hypot(state.vx, state.vz) > 0.02;
    },
    get following() {
      return Boolean(state.path);
    },
  };
}
