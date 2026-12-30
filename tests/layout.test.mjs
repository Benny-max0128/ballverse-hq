import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  BOSS_ROOM_ID, BUILDING, DOOR_WIDTH, ROOMS, getCollisionBoxes, getDoorZones, getPlacedItems,
  getWalls, isExteriorSide, toWorldRect, wallHeight, WALL,
} from '../src/scene/layout.js';
import { measureRooms } from '../src/scene/walkability.js';
import { DEPARTMENT_IDS } from '../src/data/validateCompany.js';

const overlaps = ([a1, b1, a2, b2], [c1, d1, c2, d2], gap = 0) =>
  a1 < c2 - gap && a2 > c1 + gap && b1 < d2 - gap && b2 > d1 + gap;
const area = (room) => room.w * room.d;

test('五個部門與老闆室各有一間房，ID 不重複', () => {
  const ids = ROOMS.map((room) => room.id);
  assert.deepEqual([...ids].sort(), [...DEPARTMENT_IDS, BOSS_ROOM_ID].sort());
});

test('房間都在建築內且互不重疊', () => {
  for (const room of ROOMS) {
    assert.ok(room.x >= 0 && room.z >= 0, room.id);
    assert.ok(room.x + room.w <= BUILDING.width && room.z + room.d <= BUILDING.depth, room.id);
  }
  for (let i = 0; i < ROOMS.length; i += 1) {
    for (let j = i + 1; j < ROOMS.length; j += 1) {
      const a = ROOMS[i];
      const b = ROOMS[j];
      assert.ok(!overlaps([a.x, a.z, a.x + a.w, a.z + a.d], [b.x, b.z, b.x + b.w, b.z + b.d]), `${a.id} 與 ${b.id} 重疊`);
    }
  }
});

test('老闆室面積最大', () => {
  const boss = ROOMS.find((room) => room.id === BOSS_ROOM_ID);
  for (const room of ROOMS) if (room !== boss) assert.ok(area(boss) > area(room), room.id);
});

test('每扇門寬 2 m，且不在外牆上', () => {
  for (const room of ROOMS) {
    assert.ok(room.doors.length > 0, room.id);
    for (const door of room.doors) {
      assert.equal(door.to - door.from, DOOR_WIDTH, room.id);
      assert.ok(!isExteriorSide(room, door.side), `${room.id} 的門開在外牆上`);
    }
  }
});

test('家具都在所屬房間內，大型家具與座位彼此不重疊', () => {
  for (const room of ROOMS) {
    const solids = room.furniture.filter((item) => item.type === 'solid' || item.type === 'seat');
    for (const item of room.furniture) {
      const [x1, z1, x2, z2] = item.rect;
      assert.ok(x1 >= 0 && z1 >= 0 && x2 <= room.w && z2 <= room.d && x1 < x2 && z1 < z2, item.id);
    }
    for (let i = 0; i < solids.length; i += 1) {
      for (let j = i + 1; j < solids.length; j += 1) {
        assert.ok(!overlaps(solids[i].rect, solids[j].rect), `${solids[i].id} 與 ${solids[j].id} 重疊`);
      }
    }
  }
});

test('門口 2×2 m 淨空：沒有大型家具或座位', () => {
  const blocking = getPlacedItems().filter((item) => item.type === 'solid' || item.type === 'seat');
  for (const zone of getDoorZones()) {
    for (const item of blocking) {
      assert.ok(!overlaps(zone.rect, item.worldRect), `${item.id} 擋住 ${zone.id}`);
    }
  }
});

test('掛牆道具只掛在建築北側或西側的高外牆上', () => {
  for (const room of ROOMS) {
    for (const item of room.furniture.filter((entry) => entry.type === 'wall')) {
      const [x1, z1] = item.rect;
      const side = item.face === 'S' ? 'N' : item.face === 'E' ? 'W' : null;
      assert.ok(side, `${item.id} 朝向不在高牆上`);
      assert.ok(side === 'N' ? z1 === 0 : x1 === 0, `${item.id} 沒有貼齊牆面`);
      assert.ok(isExteriorSide(room, side) && wallHeight(side, true) === WALL.tall, `${item.id} 不是掛在高外牆`);
    }
  }
});

test('每間房的主視覺道具、招牌與名牌錨點都有效', () => {
  for (const room of ROOMS) {
    assert.ok(room.furniture.some((item) => item.id === room.mainProp), room.id);
    assert.ok(room.sign.from >= 0 && room.sign.to <= room.w && room.sign.to - room.sign.from >= 3, room.id);
    for (const door of room.doors.filter((entry) => entry.side === 'S')) {
      assert.ok(room.sign.to <= door.from || room.sign.from >= door.to, `${room.id} 招牌擋到門`);
    }
    const { x, z } = room.labelAnchor;
    assert.ok(x > 0 && x < room.w && z > 0 && z < room.d, room.id);
    for (const item of room.furniture.filter((entry) => entry.type === 'solid')) {
      const [x1, z1, x2, z2] = item.rect;
      assert.ok(!(x > x1 && x < x2 && z > z1 && z < z2), `${room.id} 名牌錨點落在 ${item.id} 上`);
    }
  }
});

test('門洞沒有被牆或門框擋住', () => {
  const boxes = getCollisionBoxes();
  for (const zone of getDoorZones()) {
    const room = ROOMS.find((entry) => entry.id === zone.roomId);
    const door = room.doors.find((entry) => `${room.id}-door-${room.doors.indexOf(entry)}` === zone.id);
    const middle = (door.from + door.to) / 2;
    const point = { N: [middle, 0.1], S: [middle, room.d - 0.1], W: [0.1, middle], E: [room.w - 0.1, middle] }[door.side];
    const [px, pz] = toWorldRect(room, [...point, ...point]);
    assert.ok(!boxes.some(({ rect: [x1, z1, x2, z2] }) => px > x1 && px < x2 && pz > z1 && pz < z2), zone.id);
  }
});

test('牆段數量合理：每間房都有牆，外牆含主入口缺口', () => {
  const walls = getWalls();
  for (const room of ROOMS) assert.ok(walls.some((wall) => wall.roomId === room.id), room.id);
  assert.equal(walls.filter((wall) => wall.id.startsWith('exterior-S')).length, 2);
});

test('動線：球球半徑 0.45 m 從主入口可走到每間房的全部可走空間', () => {
  for (const result of measureRooms(ROOMS)) {
    assert.ok(result.walkableArea > 30, `${result.id} 可走面積只有 ${result.walkableArea.toFixed(1)} m²`);
    assert.ok(result.ratio > 0.999, `${result.id} 只有 ${(result.ratio * 100).toFixed(1)}% 走得到`);
  }
});

test('室外球場：籃框在西側底線外、置中，籃圈位置符合半場尺寸', async () => {
  const { COURT, HOOP_GEOMETRY, OUTDOOR } = await import('../src/scene/layout.js');
  const hoop = OUTDOOR.find((item) => item.prop === 'hoop');
  assert.equal(hoop.face, 'E', '籃框要朝東，鏡頭才看得到籃板正面');
  const [x1, z1, x2, z2] = hoop.rect;
  assert.ok(x2 <= COURT.x1, '立柱在底線外');
  assert.ok(Math.abs((z1 + z2) / 2 - (COURT.z1 + COURT.z2) / 2) < 0.01, '籃框置中');
  const postX = (x1 + x2) / 2;
  assert.ok(Math.abs(postX + HOOP_GEOMETRY.boardOffset - (COURT.x1 + 1.2)) < 0.05, '籃板距底線 1.2 m');
  assert.ok(Math.abs(postX + HOOP_GEOMETRY.rimOffset - (COURT.x1 + 1.575)) < 0.05, '籃圈中心距底線 1.575 m');
  assert.ok(COURT.z2 - COURT.z1 >= 13.2 + 0.5, '底線寬度放得下三分線兩側直線');
  assert.ok(COURT.z1 - 0.6 > BUILDING.depth + 0.6, '球場與建築地基不重疊');
  for (const lamp of OUTDOOR.filter((item) => item.prop === 'streetLamp')) {
    assert.ok(!overlaps(lamp.rect, [COURT.x1, COURT.z1, COURT.x2, COURT.z2]), `${lamp.id} 不可立在球場內`);
  }
});

// ---------- 第 3B 階段：室外動線 ----------
import { COURT, COURT_BORDER, DIORAMA, HEDGES, PATH, PLINTH, RAMP, RAMP_CURBS, SPAWN, TREES, TREE_COLLISION_RADIUS, getNpcCircles, getObstacles, groundHeight } from '../src/scene/layout.js';

test('室外：樹不壓到建築、步道、緩坡與球場，而且都在模型台內', () => {
  const keepOut = [
    [PLINTH.x1, PLINTH.z1, PLINTH.x2, PLINTH.z2],
    [PATH.x1, PATH.z1, PATH.x2, PATH.z2],
    [COURT.x1 - COURT_BORDER, COURT.z1 - COURT_BORDER, COURT.x2 + COURT_BORDER, COURT.z2 + COURT_BORDER],
  ];
  for (const t of TREES) {
    const r = TREE_COLLISION_RADIUS * t.s;
    for (const rect of keepOut) assert.ok(!overlaps([t.x - r, t.z - r, t.x + r, t.z + r], rect), `${t.id} 壓到 ${rect}`);
    assert.ok(t.x - r > DIORAMA.x1 && t.x + r < DIORAMA.x2 && t.z - r > DIORAMA.z1 && t.z + r < DIORAMA.z2, t.id);
  }
});

test('室外：樹籬把建築後方隔開；緩坡在主入口正前方，兩側有緣石', () => {
  const [west, east] = [...HEDGES].sort((a, b) => a.rect[0] - b.rect[0]);
  assert.equal(west.rect[0], DIORAMA.x1);
  assert.equal(west.rect[2], PLINTH.x1);
  assert.equal(east.rect[0], PLINTH.x2);
  assert.equal(east.rect[2], DIORAMA.x2);
  assert.ok(RAMP.x1 <= 15 && RAMP.x2 >= 17, '緩坡要涵蓋 2 m 寬的主入口');
  assert.equal(RAMP.z1, PLINTH.z2);
  assert.ok(RAMP_CURBS.some((c) => c.rect[2] <= RAMP.x1) && RAMP_CURBS.some((c) => c.rect[0] >= RAMP.x2));
  assert.equal(groundHeight(16, RAMP.z1), 0);
  assert.ok(Math.abs(groundHeight(16, RAMP.z2) - RAMP.bottom) < 1e-9);
});

test('室外：起點不在障礙物裡；碰撞障礙物包含牆、家具、地基邊緣、樹籬、緣石、模型台邊界與樹', () => {
  const { boxes, circles } = getObstacles();
  const ids = boxes.map((b) => b.id);
  for (const prefix of ['exterior-', 'plinth-', 'hedge-', 'ramp-curb-', 'edge-']) assert.ok(ids.some((id) => id.startsWith(prefix)), prefix);
  // 第 4 階段：站著的 NPC 也是圓形障礙物（坐著的工作人員在椅子上，椅子本身已是障礙物）
  const npcCircles = getNpcCircles();
  assert.equal(circles.length, TREES.length + npcCircles.length);
  assert.ok(npcCircles.length === 7 && npcCircles.every((c) => circles.some((o) => o.id === c.id)));
  for (const { rect: [x1, z1, x2, z2] } of boxes) {
    const dx = Math.max(x1 - SPAWN.x, 0, SPAWN.x - x2);
    const dz = Math.max(z1 - SPAWN.z, 0, SPAWN.z - z2);
    assert.ok(Math.hypot(dx, dz) >= 0.45, '起點太靠近障礙物');
  }
});
