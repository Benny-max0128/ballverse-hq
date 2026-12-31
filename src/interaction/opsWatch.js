// 第 6B 階段：球球靠近部門門口與老闆室道具的判斷（純邏輯，不碰 DOM 與 3D）。
// - 門口：範圍只涵蓋門洞的寬度、門內外各 1.5 m，所以站在範圍裡一定看得到門洞，不會隔著牆觸發。
//   走進範圍而且已經放慢（停下或慢走）才出現卡片，快速走過門口不會閃一下；離開時多留 0.3–0.4 m 緩衝，邊界不閃爍。
// - 道具：必須在同一間房裡（目前所在區域），走進範圍就出現按鈕（和聊天鍵一樣）；離開範圍多留 0.35 m 才消失。
// 座標都是建築座標（m），範圍是球球中心的位置 [x1, z1, x2, z2]。
import { OPS_PROPS, ROOMS, getRoom } from '../scene/layout.js';

export const OPS_WATCH = {
  /** 門內、門外各多深算「在門口」。 */
  doorDepth: 1.5,
  /** 已經顯示卡片後，離開門口多遠才收起（深度）。 */
  doorExitDepth: 1.9,
  /** 已經顯示卡片後，沿著牆往兩側多留的緩衝。 */
  doorExitSide: 0.3,
  /** 道具範圍的離開緩衝。 */
  propExit: 0.35,
  /** 速度低於這個值（m/s）才算「停在門口」；全速是 3.2 m/s。 */
  slowSpeed: 0.6,
};

export const insideRect = ([x1, z1, x2, z2], x, z) => x >= x1 && x <= x2 && z >= z1 && z <= z2;

/** 部門門口的範圍（每個部門目前只有一個門）。 */
export function doorAreas(departmentIds, options = OPS_WATCH) {
  const o = { ...OPS_WATCH, ...options };
  const areas = [];
  for (const room of ROOMS) {
    if (!departmentIds.includes(room.id)) continue;
    room.doors.forEach((door, index) => {
      const { x, z, w, d } = room;
      let enter;
      let exit;
      let center;
      if (door.side === 'S' || door.side === 'N') {
        const line = door.side === 'S' ? z + d : z;
        const a = x + door.from;
        const b = x + door.to;
        enter = [a, line - o.doorDepth, b, line + o.doorDepth];
        exit = [a - o.doorExitSide, line - o.doorExitDepth, b + o.doorExitSide, line + o.doorExitDepth];
        center = { x: (a + b) / 2, z: line };
      } else {
        const line = door.side === 'E' ? x + w : x;
        const a = z + door.from;
        const b = z + door.to;
        enter = [line - o.doorDepth, a, line + o.doorDepth, b];
        exit = [line - o.doorExitDepth, a - o.doorExitSide, line + o.doorExitDepth, b + o.doorExitSide];
        center = { x: line, z: (a + b) / 2 };
      }
      areas.push({ id: `${room.id}-door-${index}`, deptId: room.id, side: door.side, enter, exit, center });
    });
  }
  return areas;
}

/** 老闆室道具的範圍（建築座標）。 */
export function propAreas(options = OPS_WATCH) {
  const o = { ...OPS_WATCH, ...options };
  return OPS_PROPS.map((prop) => {
    const room = getRoom(prop.roomId);
    const [x1, z1, x2, z2] = prop.area;
    const enter = [room.x + x1, room.z + z1, room.x + x2, room.z + z2];
    const exit = [enter[0] - o.propExit, enter[1] - o.propExit, enter[2] + o.propExit, enter[3] + o.propExit];
    return { id: prop.id, roomId: prop.roomId, itemId: prop.itemId, enter, exit };
  });
}

/**
 * @param {{ doors: ReturnType<typeof doorAreas>, props: ReturnType<typeof propAreas>, slowSpeed?: number }} areas
 */
export function createOpsWatch({ doors, props, slowSpeed = OPS_WATCH.slowSpeed }) {
  let door = null;
  let prop = null;
  const result = { door: null, prop: null, changed: false };

  return {
    doors,
    props,
    get door() {
      return door;
    },
    get prop() {
      return prop;
    },
    /**
     * 每格呼叫（參數逐一傳入，不產生暫時物件）。
     * @param {number} x 球球位置（建築座標）
     * @param {number} z
     * @param {string | null} zoneId 目前所在區域（房間、走道…）
     * @param {number} speed 目前速度（m/s）
     * @param {boolean} active 跟隨鏡頭已就位；false（總覽、切換中）時兩者都清空
     * @returns {{ door: object | null, prop: object | null, changed: boolean }}（物件會重用）
     */
    update(x, z, zoneId, speed, active) {
      const beforeDoor = door;
      const beforeProp = prop;
      if (!active) {
        door = null;
        prop = null;
      } else {
        if (door && !insideRect(door.exit, x, z)) door = null;
        if (!door && speed <= slowSpeed) door = doors.find((area) => insideRect(area.enter, x, z)) ?? null;
        if (prop && (zoneId !== prop.roomId || !insideRect(prop.exit, x, z))) prop = null;
        if (!prop) prop = props.find((area) => zoneId === area.roomId && insideRect(area.enter, x, z)) ?? null;
      }
      result.door = door;
      result.prop = prop;
      result.changed = door !== beforeDoor || prop !== beforeProp;
      return result;
    },
    reset() {
      door = null;
      prop = null;
    },
  };
}
