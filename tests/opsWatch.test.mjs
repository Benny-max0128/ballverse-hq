// 第 6B 階段：門口與老闆室道具的觸發範圍（看得到門洞、不隔牆、不在別的房間觸發、和 NPC 聊天範圍錯開），
// 3D 牌子的位置（在牆頂、不擋門洞與房間招牌、走不進去）與共用一張圖集。
// 第 6C 階段：扭蛋機與數據部大螢幕的範圍用同一套條件檢查（每個道具在自己的房間）。
import assert from 'node:assert/strict';
import test from 'node:test';
import { installFakeDom } from './helpers/fakeDom.mjs';
import { createWalkWorld } from '../src/controls/mover.js';
import { OPS_WATCH, createOpsWatch, doorAreas, insideRect, propAreas } from '../src/interaction/opsWatch.js';
import { PROXIMITY } from '../src/interaction/proximity.js';
import { createZoneTracker } from '../src/interaction/zones.js';
import {
  BOSS_ROOM_ID,
  DOOR_SIGNS,
  OPS_PROPS,
  ROOMS,
  WALL,
  getDoorPosts,
  getDoorSignPlacement,
  getNpcSpots,
  getPlacedItems,
  getRoom,
  getWalls,
} from '../src/scene/layout.js';

installFakeDom();
const { REGIONS, createOpsBoards } = await import('../src/scene/opsBoards.js');

const DEPTS = ['data', 'schedule', 'design', 'video', 'social'];
const world = createWalkWorld();
const zones = createZoneTracker();
const chatNpcs = getNpcSpots().filter((spot) => spot.talk === 'chat');
const blockers = [...getWalls(), ...getDoorPosts()];

/** 球球中心可以站的位置（不和牆、家具重疊）。 */
const reachable = (x, z) => world.collision.penetration(x, z, world.radius) < 1e-6;

function* grid(rect, step = 0.1) {
  const [x1, z1, x2, z2] = rect;
  for (let x = x1; x <= x2 + 1e-9; x += step) for (let z = z1; z <= z2 + 1e-9; z += step) yield [x, z];
}

/** 線段是否穿過矩形內部（Liang–Barsky）。 */
function segmentHitsRect([ax, az], [bx, bz], [x1, z1, x2, z2]) {
  const eps = 1e-6;
  let t0 = 0;
  let t1 = 1;
  const dx = bx - ax;
  const dz = bz - az;
  const edges = [[-dx, ax - (x1 + eps)], [dx, x2 - eps - ax], [-dz, az - (z1 + eps)], [dz, z2 - eps - az]];
  for (const [p, q] of edges) {
    if (Math.abs(p) < 1e-12) {
      if (q < 0) return false;
      continue;
    }
    const r = q / p;
    if (p < 0) t0 = Math.max(t0, r);
    else t1 = Math.min(t1, r);
    if (t0 > t1) return false;
  }
  return true;
}

test('每個部門剛好一個門口範圍；範圍只涵蓋門洞的寬度、門內外各 1.5 m', () => {
  const areas = doorAreas(DEPTS);
  assert.deepEqual(areas.map((area) => area.deptId), DEPTS);
  for (const area of areas) {
    const room = getRoom(area.deptId);
    const door = room.doors[0];
    const [x1, z1, x2, z2] = area.enter;
    const along = area.side === 'S' || area.side === 'N' ? [x1 - room.x, x2 - room.x] : [z1 - room.z, z2 - room.z];
    assert.deepEqual(along.map((v) => +v.toFixed(6)), [door.from, door.to], area.id);
    const depth = area.side === 'S' || area.side === 'N' ? z2 - z1 : x2 - x1;
    assert.ok(Math.abs(depth - 2 * OPS_WATCH.doorDepth) < 1e-9, area.id);
    // 離開範圍比進入範圍大（緩衝），而且完全包住進入範圍
    const [a1, b1, a2, b2] = area.exit;
    assert.ok(a1 <= x1 && b1 <= z1 && a2 >= x2 && b2 >= z2, area.id);
  }
  assert.equal(doorAreas(['data']).length, 1, '只列出要求的部門');
  assert.equal(doorAreas(DEPTS).some((area) => area.deptId === BOSS_ROOM_ID), false, '老闆室不是部門，沒有燈號門口');
});

test('不能隔牆觸發：門口範圍內不夾著牆或門框，每個站得到的位置都直接看得到門洞中央', () => {
  for (const area of doorAreas(DEPTS)) {
    for (const wall of blockers) {
      const [x1, z1, x2, z2] = wall.rect;
      const [a1, b1, a2, b2] = area.enter;
      const overlap = Math.min(x2, a2) - Math.max(x1, a1) > 1e-6 && Math.min(z2, b2) - Math.max(z1, b1) > 1e-6;
      // 門洞所在的牆只在門洞兩側（門框與牆段都在範圍外面）
      assert.equal(overlap, false, `${area.id} 與 ${wall.id} 重疊`);
    }
    let checked = 0;
    for (const [x, z] of grid(area.exit, 0.1)) {
      if (!reachable(x, z)) continue;
      checked += 1;
      const target = [area.center.x, area.center.z];
      const hit = blockers.find((wall) => segmentHitsRect([x, z], target, wall.rect));
      assert.equal(hit, undefined, `${area.id}：(${x.toFixed(1)}, ${z.toFixed(1)}) 到門洞的視線被 ${hit?.id} 擋住`);
    }
    assert.ok(checked > 100, `${area.id} 範圍內要有站得到的位置（${checked}）`);
  }
});

test('不在別的房間觸發：門口範圍只落在自己的部門或走道', () => {
  for (const area of doorAreas(DEPTS)) {
    for (const [x, z] of grid(area.exit, 0.1)) {
      if (!reachable(x, z)) continue;
      const zone = zones.zoneAt(x, z);
      assert.ok(zone, `${area.id}：(${x.toFixed(1)}, ${z.toFixed(1)}) 不在任何區域`);
      assert.ok(zone.id === area.deptId || zone.kind === 'corridor', `${area.id}：(${x.toFixed(1)}, ${z.toFixed(1)}) 在 ${zone.id}`);
    }
  }
});

test('和 NPC 聊天範圍錯開：門口與道具範圍內任何站得到的位置，離可以聊天的 NPC 都超過 2 m', () => {
  const near = (x, z) => Math.min(...chatNpcs.map((npc) => Math.hypot(x - npc.wx, z - npc.wz)));
  let minDoor = Infinity;
  for (const area of doorAreas(DEPTS)) {
    for (const [x, z] of grid(area.enter, 0.1)) if (reachable(x, z)) minDoor = Math.min(minDoor, near(x, z));
  }
  assert.ok(minDoor > PROXIMITY.exit, `門口最近 ${minDoor.toFixed(2)} m`);
  let minProp = Infinity;
  for (const area of propAreas()) {
    for (const [x, z] of grid(area.exit, 0.1)) if (reachable(x, z)) minProp = Math.min(minProp, near(x, z));
  }
  assert.ok(minProp > PROXIMITY.exit, `道具最近 ${minProp.toFixed(2)} m（離開範圍也算）`);
});

test('道具：在道具自己的房間裡、站得到、就在道具旁邊；任兩個範圍不重疊', () => {
  const placed = new Map(getPlacedItems().map((item) => [item.id, item]));
  const areas = propAreas();
  assert.deepEqual(areas.map((area) => area.id), OPS_PROPS.map((prop) => prop.id));
  assert.deepEqual(areas.map((area) => [area.id, area.roomId]), [
    ['board', BOSS_ROOM_ID], ['today', BOSS_ROOM_ID], ['quiz', BOSS_ROOM_ID], ['score', 'data'],
  ]);
  for (const area of areas) {
    const room = getRoom(area.roomId);
    assert.equal(placed.get(area.itemId).roomId, area.roomId, `${area.id} 的道具在同一間房`);
    const [x1, z1, x2, z2] = area.enter;
    assert.ok(x1 >= room.x && z1 >= room.z && x2 <= room.x + room.w && z2 <= room.z + room.d, `${area.id} 在 ${area.roomId} 內`);
    let count = 0;
    let closest = Infinity;
    const [px1, pz1, px2, pz2] = placed.get(area.itemId).worldRect;
    for (const [x, z] of grid(area.enter, 0.1)) {
      if (!reachable(x, z)) continue;
      count += 1;
      assert.equal(zones.zoneAt(x, z).id, area.roomId);
      const dx = Math.max(px1 - x, 0, x - px2);
      const dz = Math.max(pz1 - z, 0, z - pz2);
      closest = Math.min(closest, Math.hypot(dx, dz));
    }
    assert.ok(count > 40, `${area.id} 站得到的位置 ${count}`);
    assert.ok(closest < 0.6, `${area.id} 可以走到道具旁 ${closest.toFixed(2)} m`);
  }
  for (const [i, a] of areas.entries()) {
    for (const b of areas.slice(i + 1)) {
      assert.ok(a.exit[2] < b.exit[0] || b.exit[2] < a.exit[0] || a.exit[3] < b.exit[1] || b.exit[3] < a.exit[1], `${a.id} 與 ${b.id} 不重疊`);
    }
  }
});

test('道具按鈕和部門門口卡片的範圍不重疊（同一個位置不會兩個都出現）', () => {
  for (const prop of propAreas()) {
    for (const door of doorAreas(DEPTS)) {
      const a = prop.exit;
      const b = door.exit;
      assert.ok(a[2] < b[0] || b[2] < a[0] || a[3] < b[1] || b[3] < a[1], `${prop.id} 與 ${door.id}`);
    }
  }
});

test('大螢幕與扭蛋機：從門口走得到（同一塊可走區域），大螢幕在轉播桌兩側都能打開', () => {
  const home = world.nav.componentAt(18.5, 23.6);
  const spots = { quiz: [[19.2, 20], [20.5, 18.95]], score: [[3, 1], [5, 4.6]] };
  const areas = new Map(propAreas().map((area) => [area.id, area]));
  for (const [id, list] of Object.entries(spots)) {
    for (const [x, z] of list) {
      assert.ok(insideRect(areas.get(id).enter, x, z), `${id} (${x}, ${z}) 在範圍內`);
      assert.ok(reachable(x, z), `${id} (${x}, ${z}) 站得到`);
      assert.equal(world.nav.componentAt(x, z), home, `${id} (${x}, ${z}) 走得到`);
    }
  }
});

test('門口：放慢才出現（快速走過不閃），離開緩衝範圍才收起；總覽或切換中一律不顯示', () => {
  const watch = createOpsWatch({ doors: doorAreas(DEPTS), props: propAreas() });
  const area = watch.doors[0]; // data：南牆門洞 x 4–6、z = 8
  const mid = (area.enter[0] + area.enter[2]) / 2;
  let r = watch.update(mid, 8.9, 'corridor-north', 3.2, true);
  assert.equal(r.door, null, '全速走過門口不出現');
  r = watch.update(mid, 8.9, 'corridor-north', 0.5, true);
  assert.equal(r.door?.deptId, 'data');
  assert.equal(r.changed, true);
  r = watch.update(mid, 8.9, 'corridor-north', 0.5, true);
  assert.equal(r.changed, false, '同一個門口不重複觸發');
  r = watch.update(mid, 8 + OPS_WATCH.doorDepth + 0.2, 'corridor-north', 3.2, true);
  assert.equal(r.door?.deptId, 'data', '已經出現後，在緩衝範圍內走動仍保留');
  r = watch.update(mid, 8 + OPS_WATCH.doorExitDepth + 0.05, 'corridor-north', 0, true);
  assert.equal(r.door, null, '離開緩衝範圍收起');
  r = watch.update(mid, 8.9, 'corridor-north', 0, false);
  assert.equal(r.door, null, '總覽、切換中不顯示');
  watch.update(mid, 8.9, 'corridor-north', 0, true);
  watch.reset();
  assert.equal(watch.door, null);
});

test('道具：必須在老闆室裡；離開緩衝範圍才收起', () => {
  const watch = createOpsWatch({ doors: doorAreas(DEPTS), props: propAreas() });
  const board = watch.props.find((area) => area.id === 'board');
  const x = (board.enter[0] + board.enter[2]) / 2;
  const z = (board.enter[1] + board.enter[3]) / 2;
  assert.equal(watch.update(x, z, 'corridor-west', 0, true).prop, null, '不在老闆室（區域不符）不出現');
  assert.equal(watch.update(x, z, BOSS_ROOM_ID, 3.2, true).prop?.id, 'board', '道具不需要停下');
  assert.equal(watch.update(board.enter[2] + 0.2, z, BOSS_ROOM_ID, 0, true).prop?.id, 'board', '緩衝範圍內保留');
  assert.equal(watch.update(board.exit[2] + 0.05, z, BOSS_ROOM_ID, 0, true).prop, null);
  const today = watch.props.find((area) => area.id === 'today');
  assert.equal(watch.update(today.enter[0] + 0.3, today.enter[1] + 1, BOSS_ROOM_ID, 0, true).prop?.id, 'today');
  assert.equal(watch.update(today.enter[0] + 0.3, today.enter[1] + 1, BOSS_ROOM_ID, 0, false).prop, null);
});

test('每格判斷不產生新物件（回傳同一個結果物件）', () => {
  const watch = createOpsWatch({ doors: doorAreas(DEPTS), props: propAreas() });
  const first = watch.update(1, 1, null, 0, true);
  assert.equal(watch.update(5, 8.9, 'corridor-north', 0, true), first);
  assert.equal(insideRect([0, 0, 1, 1], 1, 1), true);
  assert.equal(insideRect([0, 0, 1, 1], 1.01, 1), false);
});

test('門口燈號牌：立在門旁的牆頂上，不在門洞上、不和房間招牌重疊、走不進去', () => {
  const walls = getWalls();
  for (const id of DEPTS) {
    const room = getRoom(id);
    const sign = DOOR_SIGNS[id];
    const door = room.doors.find((d) => d.side === sign.side);
    assert.ok(door, `${id} 的燈號牌和門在同一面牆`);
    assert.ok(sign.to <= door.from - 0.3 || sign.from >= door.to + 0.3, `${id} 燈號牌離門洞（含門框）至少 0.3 m`);
    if (room.sign && sign.side === 'S') assert.ok(sign.to <= room.sign.from || sign.from >= room.sign.to, `${id} 不和房間招牌重疊`);
    // 牌子正下方是一整段牆（不是門洞）
    const at = getDoorSignPlacement(id);
    const half = at.width / 2;
    const span = at.normal === 'z' ? [at.x - half, at.x + half] : [at.z - half, at.z + half];
    const under = walls.find((wall) => {
      const [x1, z1, x2, z2] = wall.rect;
      if (at.normal === 'z') return z1 <= at.z && at.z <= z2 && x1 <= span[0] && span[1] <= x2;
      return x1 <= at.x && at.x <= x2 && z1 <= span[0] && span[1] <= z2;
    });
    assert.ok(under, `${id} 燈號牌下方是牆`);
    assert.equal(at.top, under.h, `${id} 立在牆頂（${under.kind}）`);
    // 牌子在牆的厚度上方，球球（半徑 0.45）走不到牌子的位置
    assert.equal(reachable(at.x, at.z), false);
  }
  assert.equal(getDoorSignPlacement(BOSS_ROOM_ID), null);
  assert.equal(getDoorSignPlacement('social').top, WALL.partition, '社群部的門在西側隔間牆（1 m）');
});

test('3D 牌子：7 個牌面共用一張圖集與一個材質；圖集區塊不重疊；只在呼叫 draw 時重畫', () => {
  const boards = createOpsBoards();
  const faces = [];
  boards.group.traverse((object) => {
    if (object.isMesh && object.material.map) faces.push(object);
  });
  assert.equal(faces.length, 7);
  assert.equal(new Set(faces.map((face) => face.material)).size, 1, '共用一個材質（合併後一次繪製）');
  assert.equal(faces[0].material.map, boards.texture);
  const regions = Object.values(REGIONS);
  for (const [i, a] of regions.entries()) {
    assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.w <= 1024 && a.y + a.h <= 512);
    for (const b of regions.slice(i + 1)) {
      const apart = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
      assert.ok(apart, '區塊不重疊');
    }
  }
  for (const face of faces) {
    const uv = face.geometry.attributes.uv;
    for (let i = 0; i < uv.count; i += 1) {
      assert.ok(uv.getX(i) >= 0 && uv.getX(i) <= 1 && uv.getY(i) >= 0 && uv.getY(i) <= 1);
    }
  }
  assert.equal(boards.draws, 0);
  boards.draw(null);
  assert.equal(boards.draws, 1);
  boards.dispose();
});

test('房間資料沒有被改動：每個部門仍只有一個門', () => {
  for (const id of DEPTS) assert.equal(ROOMS.find((room) => room.id === id).doors.length, 1);
});
