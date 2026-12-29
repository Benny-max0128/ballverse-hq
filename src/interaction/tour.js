// 自動巡迴路線（效能測試用）：從大廳出發，依序走進六間房，最後走到室外球場。
// 目標點都在各房門內側 1 m 的淨空區中央，用真的尋路與碰撞走過去，不會瞬移。
import { BOSS_ROOM_ID, COURT, getDoorZones } from '../scene/layout.js';

/** 依這個順序走，總距離最短（老闆室南門進、北門出）。 */
const ORDER = [
  [BOSS_ROOM_ID, 'S'],
  ['schedule', 'S'],
  ['data', 'S'],
  ['design', 'S'],
  ['social', 'W'],
  ['video', 'E'],
];

/** @returns {{ id: string, x: number, z: number }[]} */
export function getTourRoute() {
  const doors = getDoorZones();
  const route = ORDER.map(([roomId, side]) => {
    const door = doors.find((zone) => zone.roomId === roomId && zone.side === side);
    const [x1, z1, x2, z2] = door.rect;
    return { id: roomId, x: (x1 + x2) / 2, z: (z1 + z2) / 2 };
  });
  route.push({ id: 'court', x: (COURT.x1 + COURT.x2) / 2, z: (COURT.z1 + COURT.z2) / 2 });
  return route;
}

/**
 * 依序走完路線的控制器；每格呼叫 update，回傳是否還在進行。
 * @param {ReturnType<import('../controls/mover.js').createMover>} mover
 * @param {{ route?: ReturnType<typeof getTourRoute>, limitSeconds?: number }} [options]
 */
export function createTour(mover, { route = getTourRoute(), limitSeconds = Infinity } = {}) {
  const result = {
    elapsed: 0,
    distance: 0,
    reached: [],
    failed: [],
    /** 途中經過的區域（依進入順序）。 */
    zones: [],
    pathMs: [],
    replans: 0,
    blocked: 0,
    cancelled: false,
    timedOut: false,
    done: false,
  };
  let index = -1;
  let last = { x: mover.state.x, z: mover.state.z };

  function next() {
    index += 1;
    while (index < route.length) {
      const goal = route[index];
      const plan = mover.goTo(goal.x, goal.z);
      result.pathMs.push(plan.ms);
      if (plan.ok) return true;
      result.failed.push(goal.id);
      index += 1;
    }
    return false;
  }

  function finish() {
    result.done = true;
    mover.halt();
  }

  return {
    result,
    get current() {
      return route[index] ?? null;
    },
    /** 在 mover.update 之後呼叫，傳入這一格 mover 的事件。 */
    update(dt, events) {
      if (result.done) return false;
      result.elapsed += dt;
      result.distance += Math.hypot(mover.state.x - last.x, mover.state.z - last.z);
      last = { x: mover.state.x, z: mover.state.z };
      for (const event of events) {
        if (event.type === 'arrived') result.reached.push(route[index].id);
        if (event.type === 'replanned') result.replans += 1;
        if (event.type === 'blocked') {
          result.blocked += 1;
          result.failed.push(route[index].id);
        }
        if (event.type === 'cancelled') {
          result.cancelled = true;
          result.done = true;
          return false;
        }
      }
      if (result.elapsed >= limitSeconds) {
        result.timedOut = true;
        finish();
        return false;
      }
      if (!mover.following && !next()) {
        finish();
        return false;
      }
      return true;
    },
  };
}
