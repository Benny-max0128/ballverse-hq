// 第 3B 階段：碰撞、尋路、移動、區域判定、輸入換算與鏡頭的自動檢查（純邏輯，不需要瀏覽器）
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { applyPose, createBallAnimator } from '../src/characters/ballAnimator.js';
import { createBallModel } from '../src/characters/ballModel.js';
import { MAX_STEP, createCollisionWorld } from '../src/controls/collision.js';
import { isTap, TAP } from '../src/controls/gestures.js';
import { JOYSTICK, joystickVector } from '../src/controls/joystick.js';
import { isGameKey, keyboardVector } from '../src/controls/keyboard.js';
import { MOVE, createMover, createWalkWorld } from '../src/controls/mover.js';
import { floorAlong, onTallEdge, tapTarget } from '../src/interaction/tapTarget.js';
import { createTour, getTourRoute } from '../src/interaction/tour.js';
import { createZoneTracker } from '../src/interaction/zones.js';
import {
  CAMERA_RIGHT, CAMERA_UP, FOLLOW, ZOOM, aimFraction, createCameraRig, screenToGround,
} from '../src/scene/followCamera.js';
import { VIEW_DIRECTION } from '../src/scene/camera.js';
import {
  BOSS_ROOM_ID, CHARACTER_RADIUS, COURT, DIORAMA, GROUND, ROOMS, SPAWN, getDoorPosts, getDoorZones, getObstacles,
  getWalls, groundHeight,
} from '../src/scene/layout.js';

const world = createWalkWorld();
const { collision, nav } = world;
const R = CHARACTER_RADIUS;

/** 可重現的亂數（mulberry32）。 */
function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 測試用目標：六間房各一點（門內 1 m）、大廳、球場、前院。 */
const doorZones = getDoorZones();
const roomSpot = (id) => {
  const [x1, z1, x2, z2] = doorZones.find((zone) => zone.roomId === id).rect;
  return { id, x: (x1 + x2) / 2, z: (z1 + z2) / 2 };
};
const SPOTS = [
  ...ROOMS.map((room) => roomSpot(room.id)),
  { id: 'lobby', x: SPAWN.x, z: SPAWN.z },
  { id: 'court', x: (COURT.x1 + COURT.x2) / 2, z: (COURT.z1 + COURT.z2) / 2 },
];

test('碰撞：一萬步亂走（含 0.1 秒的大步）都不會穿進障礙物或離開模型台', () => {
  const rand = random(42);
  const pos = { x: SPAWN.x, z: SPAWN.z };
  let worst = 0;
  for (let i = 0; i < 10000; i += 1) {
    const dt = i % 10 === 0 ? 0.1 : 1 / 60;
    const angle = rand() * Math.PI * 2;
    const step = MOVE.speed * dt * (0.5 + rand());
    collision.move(pos, Math.cos(angle) * step, Math.sin(angle) * step, R);
    worst = Math.max(worst, collision.penetration(pos.x, pos.z, R));
    assert.ok(pos.x > DIORAMA.x1 && pos.x < DIORAMA.x2 && pos.z > DIORAMA.z1 && pos.z < DIORAMA.z2, `第 ${i} 步離開模型台`);
  }
  assert.ok(worst < 1e-3, `最大重疊 ${(worst * 1000).toFixed(2)} mm`);
});

test('碰撞：一次 0.1 秒以全速撞牆不會穿牆（每小步不超過 0.1 m）', () => {
  assert.ok(MAX_STEP <= 0.1);
  // 從北走道往北撞上數據部南牆（0.2 m 厚，門以外的部分），連續 30 格各 0.1 秒
  const pos = { x: 1.5, z: 9 };
  for (let i = 0; i < 30; i += 1) collision.move(pos, 0, -MOVE.speed * 0.1, R);
  assert.ok(pos.z > 8, `穿過了數據部南牆：z = ${pos.z.toFixed(3)}`);
  assert.ok(collision.penetration(pos.x, pos.z, R) < 1e-3);
});

test('碰撞：沿著牆斜著走會貼牆滑動，不會卡住', () => {
  const pos = { x: 1.5, z: 8.6 };
  const start = pos.x;
  for (let i = 0; i < 60; i += 1) collision.move(pos, 0.7 * MOVE.speed / 60, -0.7 * MOVE.speed / 60, R);
  assert.ok(pos.x - start > 1.5, `只滑了 ${(pos.x - start).toFixed(2)} m`);
});

test('每扇門：門中央與左右偏 0.4 m 都能直線走過，不會卡在門口', () => {
  for (const zone of doorZones) {
    const [x1, z1, x2, z2] = zone.rect;
    const vertical = zone.side === 'N' || zone.side === 'S';
    // 門的中線與方向：從房內往外走 4 m
    const out = { N: [0, -1], S: [0, 1], W: [-1, 0], E: [1, 0] }[zone.side];
    const wall = { N: z1, S: z2, W: x1, E: x2 }[zone.side];
    for (const offset of [-0.4, 0, 0.4]) {
      for (const direction of [1, -1]) {
        const along = (vertical ? (x1 + x2) / 2 : (z1 + z2) / 2) + offset;
        const startAcross = wall - out[vertical ? 1 : 0] * 1.5 * direction;
        const pos = vertical ? { x: along, z: startAcross } : { x: startAcross, z: along };
        const dir = out.map((v) => v * direction);
        const steps = Math.ceil(3 / (MOVE.speed / 60));
        for (let i = 0; i < steps; i += 1) collision.move(pos, (dir[0] * MOVE.speed) / 60, (dir[1] * MOVE.speed) / 60, R);
        const across = vertical ? pos.z : pos.x;
        const passed = (across - wall) * (vertical ? dir[1] : dir[0]) > 1;
        assert.ok(passed, `${zone.id} 偏 ${offset} m、方向 ${direction} 卡在門口`);
      }
    }
  }
});

test('尋路：從大廳到六間房、球場與前院都找得到路，且計算很快', () => {
  const targets = [...SPOTS, { id: 'yard-west', x: 2, z: 40 }, { id: 'yard-east', x: 33, z: 38 }];
  for (const target of targets) {
    const result = nav.findPath(SPAWN.x, SPAWN.z, target.x, target.z);
    assert.ok(result.ok, `${target.id} 找不到路`);
    assert.ok(result.ms < 30, `${target.id} 計算 ${result.ms.toFixed(1)} ms`);
    // 拉直後的每一段都在可走範圍內
    let from = { x: SPAWN.x, z: SPAWN.z };
    for (const point of result.points) {
      assert.ok(nav.lineOfSight(from.x, from.z, point.x, point.z) || from === result.points[0], `${target.id} 路線穿過障礙物`);
      from = point;
    }
  }
});

test('尋路：建築後方、模型台外與外牆內側都走不到，會回報而不是亂走', () => {
  for (const [x, z] of [[16, -3], [-5, 12], [37, 12], [16, 50], [60, 60], [-6.9, 47.4]]) {
    const result = nav.findPath(SPAWN.x, SPAWN.z, x, z);
    assert.equal(result.ok, false, `(${x}, ${z}) 不應該走得到`);
  }
});

test('尋路：點到大型家具上，改走到 1.2 m 內最近可以站的地方', () => {
  const boss = ROOMS.find((room) => room.id === BOSS_ROOM_ID);
  const desk = boss.furniture.find((item) => item.type === 'solid');
  const [x1, z1, x2, z2] = desk.rect;
  const cx = boss.x + (x1 + x2) / 2;
  const cz = boss.z + (z1 + z2) / 2;
  const result = nav.findPath(SPAWN.x, SPAWN.z, cx, cz, { snapRadius: 3 });
  assert.ok(result.ok && result.snapped, '應該改走到家具旁');
  const end = result.points[result.points.length - 1];
  assert.ok(collision.penetration(end.x, end.z, R) === 0);
});

function simulateTrip(mover, target, fps, limit = 40) {
  const dt = 1 / fps;
  const plan = mover.goTo(target.x, target.z);
  assert.ok(plan.ok, `找不到到 ${target.id} 的路`);
  let t = 0;
  let worst = 0;
  const events = [];
  while (mover.following && t < limit) {
    events.push(...mover.update(dt, null));
    worst = Math.max(worst, collision.penetration(mover.state.x, mover.state.z, R));
    t += dt;
  }
  return { t, worst, events, length: plan.length };
}

for (const fps of [60, 15]) {
  test(`點地移動：${SPOTS.length} 個地點兩兩來回共 ${SPOTS.length * (SPOTS.length - 1)} 趟，${fps} FPS 都能走到、不卡住、不穿牆`, () => {
    let trips = 0;
    let slowest = 0;
    for (const from of SPOTS) {
      for (const to of SPOTS) {
        if (from === to) continue;
        const mover = createMover(world, { x: from.x, z: from.z, yaw: 0 });
        const trip = simulateTrip(mover, to, fps);
        assert.ok(!mover.following, `${from.id} → ${to.id}：${trip.t.toFixed(1)} 秒還沒走到`);
        assert.ok(!trip.events.some((event) => event.type === 'blocked'), `${from.id} → ${to.id} 被擋住`);
        assert.ok(trip.worst < 1e-3, `${from.id} → ${to.id} 重疊 ${(trip.worst * 1000).toFixed(2)} mm`);
        const end = Math.hypot(mover.state.x - to.x, mover.state.z - to.z);
        assert.ok(end < 0.15, `${from.id} → ${to.id} 停在離目標 ${end.toFixed(2)} m`);
        // 不會比直線路線慢太多：一般速度、不瞬移
        assert.ok(trip.t >= trip.length / MOVE.speed - 0.05, `${from.id} → ${to.id} 太快（可能瞬移）`);
        slowest = Math.max(slowest, trip.t / Math.max(trip.length, 1));
        trips += 1;
      }
    }
    assert.equal(trips, SPOTS.length * (SPOTS.length - 1));
    assert.ok(slowest < 1 / MOVE.speed + 0.25, `最慢每公尺 ${slowest.toFixed(2)} 秒`);
  });
}

test('點地移動：路被擋住時先重新規劃一次，再不行就停下並回報', () => {
  // 碰撞多了一道導航格子不知道的牆，模擬路線被意外擋住
  const obstacles = getObstacles();
  const wall = { boxes: [...obstacles.boxes, { id: 'temp', rect: [14, 9.2, 18, 9.8] }], circles: obstacles.circles };
  const blocked = { ...world, collision: createCollisionWorld(wall, { region: world.region }) };
  const mover = createMover(blocked, { x: 16, z: 15, yaw: 0 });
  mover.goTo(5, 9);
  const types = [];
  for (let t = 0; t < 10 && mover.following; t += 1 / 60) types.push(...mover.update(1 / 60, null).map((e) => e.type));
  assert.ok(!mover.following, '應該停下');
  assert.ok(types.includes('replanned') && types.includes('blocked'), types.join(','));
});

test('手動輸入會取消點地路線；放開後 0.2 秒內停下', () => {
  const mover = createMover(world);
  mover.goTo(16, 35);
  for (let i = 0; i < 30; i += 1) mover.update(1 / 60, null);
  const events = mover.update(1 / 60, { x: 1, z: 0, m: 1 });
  assert.ok(events.some((event) => event.type === 'cancelled'));
  assert.ok(!mover.following);
  for (let i = 0; i < 12; i += 1) mover.update(1 / 60, null);
  assert.equal(Math.hypot(mover.state.vx, mover.state.vz), 0, '放開後 0.2 秒還沒停下');
  mover.update(1 / 60, { x: 1, z: 0, m: 1 });
  mover.halt();
  assert.equal(mover.state.vx, 0);
  assert.ok(!mover.moving);
});

test('地面高度：大廳 → 緩坡 → 步道 → 球場一路平順，沒有會卡住的台階', () => {
  let previous = groundHeight(16, 24);
  for (let z = 24; z <= 36; z += 0.05) {
    const h = groundHeight(16, z);
    assert.ok(Math.abs(h - previous) <= 0.045, `z = ${z.toFixed(2)} 高度跳了 ${(h - previous).toFixed(3)} m`);
    previous = h;
  }
  assert.equal(groundHeight(16, 15), 0.02);
  assert.equal(groundHeight(16, 35), -0.18);
});

test('區域判定：在門口來回 ±0.2 m 不會一直切換；走進 0.5 m 才算進房', () => {
  const zones = createZoneTracker();
  const boss = ROOMS.find((room) => room.id === BOSS_ROOM_ID);
  const doorX = 16;
  const wallZ = boss.z + boss.d; // 老闆室南牆，南邊是大廳
  zones.update(doorX, wallZ + 1.5);
  assert.equal(zones.current.id, 'lobby');
  let changes = 0;
  for (let i = 0; i < 40; i += 1) {
    if (zones.update(doorX, wallZ + (i % 2 ? 0.2 : -0.2))) changes += 1;
  }
  assert.ok(changes <= 1, `切換了 ${changes} 次`);
  const enter = zones.update(doorX, wallZ - 0.5);
  const now = zones.current.id;
  assert.ok(enter?.zone.id === BOSS_ROOM_ID || now === BOSS_ROOM_ID, '走進 0.5 m 應該算進入老闆室');
});

test('區域判定：每個區域都至少有一處可走，名稱來源正確', () => {
  const zones = createZoneTracker();
  for (const zone of zones.zones) {
    const [x1, z1, x2, z2] = zone.rect;
    let found = false;
    for (let x = x1 + 0.6; x < x2 - 0.6 && !found; x += 0.5) {
      for (let z = z1 + 0.6; z < z2 - 0.6 && !found; z += 0.5) {
        if (nav.componentAt(x, z) === nav.componentAt(SPAWN.x, SPAWN.z) && zones.zoneAt(x, z) === zone) found = true;
      }
    }
    assert.ok(found, `${zone.id} 沒有可以走到的地方`);
  }
});

test('鍵盤：WASD 與方向鍵以畫面方向為準，斜走不會比較快；組合鍵與輸入框不當成移動', () => {
  assert.deepEqual(keyboardVector(new Set(['KeyW'])), { x: 0, y: 1, m: 1 });
  assert.deepEqual(keyboardVector(new Set(['ArrowRight'])), { x: 1, y: 0, m: 1 });
  const diagonal = keyboardVector(new Set(['KeyW', 'KeyD']));
  assert.ok(Math.abs(Math.hypot(diagonal.x, diagonal.y) - 1) < 1e-9);
  assert.equal(keyboardVector(new Set(['KeyW', 'KeyS'])).m, 0);
  assert.equal(keyboardVector(new Set(['KeyQ'])).m, 0);
  assert.equal(isGameKey({ code: 'KeyW' }), true);
  assert.equal(isGameKey({ code: 'KeyW', ctrlKey: true }), false);
  assert.equal(isGameKey({ code: 'KeyW', metaKey: true }), false);
  assert.equal(isGameKey({ code: 'ArrowUp', altKey: true }), false);
  assert.equal(isGameKey({ code: 'KeyW', target: { tagName: 'INPUT' } }), false);
  assert.equal(isGameKey({ code: 'Tab' }), false);
});

test('畫面方向 → 地面方向：往上是遠離鏡頭、往右是畫面右方', () => {
  const up = screenToGround(0, 1);
  const right = screenToGround(1, 0);
  // 鏡頭在東南方上空：畫面上方 = 西北，畫面右方 = 東北
  assert.ok(up.x < 0 && up.z < 0 && Math.abs(up.x - up.z) < 1e-9);
  assert.ok(right.x > 0 && right.z < 0);
  assert.ok(Math.abs(right.x * CAMERA_RIGHT.x + right.z * CAMERA_RIGHT.z - 1) < 1e-9);
  const upGround = new THREE.Vector3(CAMERA_UP.x, 0, CAMERA_UP.z).normalize();
  assert.ok(Math.abs(up.x * upGround.x + up.z * upGround.z - 1) < 1e-9);
});

test('搖桿：中心 12% 是死區，往外推越多越快，超出外圈不會更快', () => {
  assert.equal(joystickVector(3, 3).m, 0);
  const half = joystickVector(JOYSTICK.radius * 0.56, 0);
  assert.ok(half.m > 0.45 && half.m < 0.55, `推一半 m = ${half.m}`);
  assert.equal(joystickVector(500, 0).m, 1);
  const up = joystickVector(0, -40);
  assert.ok(up.y > 0.99 && Math.abs(up.x) < 1e-9, '手指往上推（螢幕 y 變小）是畫面上方');
});

test('點地判定：一根手指、移動不到 10 px、不到 0.35 秒才算點；雙指與拖曳都不算', () => {
  assert.ok(isTap({ moved: 3, ms: 120, pointers: 1 }));
  assert.ok(!isTap({ moved: TAP.maxMove + 1, ms: 120, pointers: 1 }));
  assert.ok(!isTap({ moved: 2, ms: TAP.maxMs + 10, pointers: 1 }));
  assert.ok(!isTap({ moved: 2, ms: 100, pointers: 2 }));
});

function rigFor(width, height, insets = { top: 70, right: 12, bottom: 12, left: 12 }) {
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400);
  const rig = createCameraRig(camera);
  rig.setViewport(width, height, insets);
  // 總覽：任意合理的鏡頭
  camera.position.set(16, 0, 26).addScaledVector(VIEW_DIRECTION, 150);
  camera.lookAt(16, 0, 26);
  camera.left = -20;
  camera.right = 20;
  camera.top = 20;
  camera.bottom = -20;
  rig.setOverviewFromCamera(camera);
  return { camera, rig };
}

test('跟隨鏡頭：手機預設短邊 8 m、桌面寬 26 m；縮放有上下限', () => {
  const phone = rigFor(390, 844);
  phone.rig.setMode('follow', { x: 16, y: 0, z: 20 }, { instant: true });
  phone.rig.update(1 / 60, { x: 16, y: 0, z: 20 });
  assert.ok(Math.abs(phone.rig.scale - 390 / ZOOM.phone.initial) < 1e-6);
  assert.equal(ZOOM.phone.initial, 8);
  assert.equal(phone.rig.zoomBy(100), ZOOM.phone.max);
  assert.equal(phone.rig.zoomBy(0.001), ZOOM.phone.min);
  const landscape = rigFor(844, 390);
  landscape.rig.setMode('follow', { x: 16, y: 0, z: 20 }, { instant: true });
  landscape.rig.update(1 / 60, { x: 16, y: 0, z: 20 });
  assert.ok(Math.abs(landscape.rig.scale - 390 / 8) < 1e-6, '橫式也以短邊 8 m 計算');
  const desktop = rigFor(1280, 800);
  desktop.rig.setMode('follow', { x: 16, y: 0, z: 20 }, { instant: true });
  desktop.rig.update(1 / 60, { x: 16, y: 0, z: 20 });
  assert.ok(Math.abs(desktop.rig.scale - 1280 / 26) < 1e-6);
  assert.equal(desktop.rig.zoomBy(100), ZOOM.desktop.max);
  assert.equal(desktop.rig.zoomBy(0.001), ZOOM.desktop.min);
  assert.deepEqual(aimFraction({ width: 390, height: 844 }), { x: 0.5, y: 0.45 });
});

test('跟隨鏡頭：走遍可走範圍（含模型台四角），球球都留在安全範圍內', () => {
  for (const [width, height] of [[390, 844], [320, 568], [844, 390], [1280, 800]]) {
    for (const zoomMeters of [7, 8, 16]) {
      const { rig } = rigFor(width, height, { top: 70, right: 12, bottom: width < 500 ? 122 : 12, left: 12 });
      if (width < 900) rig.setZoom('phone', zoomMeters);
      const rand = random(width + zoomMeters);
      const mover = createMover(world);
      rig.setMode('follow', mover.state, { instant: true });
      const corners = [[-6, -6], [38, -6], [-6, 46.8], [38, 46.8], [16, 46.8]];
      for (let trip = 0; trip < 8; trip += 1) {
        const target = trip < corners.length ? corners[trip] : [DIORAMA.x1 + rand() * 46, 26 + rand() * 21];
        mover.goTo(target[0], target[1], { snapRadius: 3 });
        for (let t = 0; t < 25 && mover.following; t += 1 / 30) {
          mover.update(1 / 30, null);
          rig.update(1 / 30, mover.state);
          const { screen, safe } = rig.probe(mover.state);
          assert.ok(screen.x >= safe.x1 - 1 && screen.x <= safe.x2 + 1 && screen.y >= safe.y1 - 1 && screen.y <= safe.y2 + 1,
            `${width}×${height} ${zoomMeters} m：球球在 (${screen.x.toFixed(0)}, ${screen.y.toFixed(0)}) 超出安全範圍`);
        }
      }
    }
  }
});

test('跟隨鏡頭：總覽與跟隨之間 0.6 秒平滑過渡；減少動態效果時立即切換', () => {
  const { rig } = rigFor(390, 844);
  const target = { x: 16, y: 0, z: 20 };
  rig.setMode('follow', target);
  let t = 0;
  while (rig.transitioning && t < 2) {
    rig.update(1 / 60, target);
    t += 1 / 60;
  }
  assert.ok(Math.abs(t - FOLLOW.transition) < 0.05, `過渡 ${t.toFixed(2)} 秒`);
  rig.setMode('overview', target, { instant: true });
  assert.equal(rig.blend, 0);
  assert.equal(rig.transitioning, false);
});

test('自動巡迴：30 秒用一般速度走不完全部區域；完整路線在 60 與 15 FPS 都能走完六間房與球場', () => {
  const route = getTourRoute();
  assert.equal(route.length, 7);
  const timed = createMover(world);
  const tour30 = createTour(timed, { limitSeconds: 30 });
  for (let t = 0; t < 40 && !tour30.result.done; t += 1 / 60) tour30.update(1 / 60, timed.update(1 / 60, null));
  assert.ok(tour30.result.timedOut, '30 秒巡迴應該在 30 秒時停止');
  assert.ok(tour30.result.reached.length >= 3 && tour30.result.reached.length < route.length, `30 秒到達 ${tour30.result.reached.length} 處`);
  for (const fps of [60, 15]) {
    const mover = createMover(world);
    const tour = createTour(mover);
    for (let t = 0; t < 120 && !tour.result.done; t += 1 / fps) tour.update(1 / fps, mover.update(1 / fps, null));
    assert.deepEqual(tour.result.reached, route.map((spot) => spot.id), `${fps} FPS`);
    assert.equal(tour.result.blocked, 0);
    assert.ok(tour.result.elapsed > 30 && tour.result.elapsed < 70, `${fps} FPS 完整路線 ${tour.result.elapsed.toFixed(1)} 秒`);
  }
});

test('穿模檢查：模型比碰撞半徑多出的部分（手），貼牆滑行時伸進牆或家具不超過 9 mm', () => {
  const model = createBallModel({ textureSize: { width: 64, height: 32 } });
  const animator = createBallAnimator();
  const holder = new THREE.Group();
  holder.add(model.root);
  const meshes = [];
  model.root.traverse((object) => object.isMesh && object !== model.blob && meshes.push(object));
  const boxes = getObstacles().boxes.filter((box) => box.h > 0);
  const v = new THREE.Vector3();
  let worst = { depth: 0 };
  // 每扇門兩側：先貼到牆上，再沿著牆平行走過門框立柱（手在靠牆的一側擺動）；另加幾段高外牆
  const runs = [];
  for (const zone of doorZones) {
    const [x1, z1, x2, z2] = zone.rect;
    const n = { N: [0, -1], S: [0, 1], W: [-1, 0], E: [1, 0] }[zone.side];
    const t = [n[1], -n[0]];
    const cx = (x1 + x2) / 2 - n[0] * 0.3;
    const cz = (z1 + z2) / 2 - n[1] * 0.3;
    for (const side of [1, -1]) {
      // 從門旁 1.5–2.5 m 的牆邊出發（避開家具），朝門的方向沿牆走
      for (const lateral of [2.5, 2, 1.5]) {
        const start = [cx + n[0] * 0.6 + t[0] * lateral * side, cz + n[1] * 0.6 + t[1] * lateral * side];
        if (collision.penetration(start[0], start[1], R) > 0) continue;
        runs.push({ start, push: n, slide: [-t[0] * side, -t[1] * side] });
        break;
      }
    }
  }
  runs.push({ start: [3, 1], push: [0, -1], slide: [1, 0] }, { start: [1, 16], push: [-1, 0], slide: [0, 1] }, { start: [27, 23], push: [0, 1], slide: [-1, 0] });
  const reach2 = 0.38 * 0.38;
  let samples = 0;
  for (const run of runs) {
    const mover = createMover(world, { x: run.start[0], z: run.start[1], yaw: 0 });
    for (let i = 0; i < 140; i += 1) {
      const dir = i < 25 ? run.push : run.slide;
      mover.update(1 / 60, { x: dir[0], z: dir[1], m: 1 });
      const s = mover.state;
      const pose = animator.update(1 / 60, { speed: s.speed });
      applyPose(model, pose);
      holder.position.set(s.x, s.y, s.z);
      model.root.rotation.y = s.yaw;
      holder.updateMatrixWorld(true);
      const near = boxes.filter(({ rect: [x1, z1, x2, z2] }) => x1 < s.x + 0.6 && x2 > s.x - 0.6 && z1 < s.z + 0.6 && z2 > s.z - 0.6);
      if (!near.length) continue;
      samples += 1;
      for (const mesh of meshes) {
        const pos = mesh.geometry.attributes.position;
        for (let k = 0; k < pos.count; k += 1) {
          v.fromBufferAttribute(pos, k).applyMatrix4(mesh.matrixWorld);
          if ((v.x - s.x) ** 2 + (v.z - s.z) ** 2 < reach2) continue;
          for (const box of near) {
            const [x1, z1, x2, z2] = box.rect;
            const bottom = groundHeight((x1 + x2) / 2, (z1 + z2) / 2) - 0.05;
            if (v.y < bottom || v.y > bottom + 0.05 + box.h) continue;
            const depth = Math.min(v.x - x1, x2 - v.x, v.z - z1, z2 - v.z);
            if (depth > worst.depth) worst = { depth, part: mesh.name, box: box.id, y: v.y };
          }
        }
      }
    }
  }
  assert.ok(runs.length >= doorZones.length * 2, `只有 ${runs.length} 段`);
  assert.ok(samples > runs.length * 60, `貼牆的取樣太少：${samples}`);
  model.dispose();
  // 記錄實測值，給第 3B 階段報告使用
  console.log(`  實測最大伸入：${(worst.depth * 1000).toFixed(1)} mm（${worst.part ?? '—'} → ${worst.box ?? '—'}，高度 ${worst.y?.toFixed(2) ?? '—'} m；${runs.length} 段、${samples} 格貼牆）`);
  assert.ok(worst.depth <= 0.009, `伸入 ${(worst.depth * 1000).toFixed(1)} mm`);
});

test('點地：點到門框或隔間牆頂端時，改走到同一條視線上牆後的地板；點一般地板不受影響', () => {
  const view = { x: -VIEW_DIRECTION.x, y: -VIEW_DIRECTION.y, z: -VIEW_DIRECTION.z };
  const tapAt = (x, y, z) => ({ x, y, z, ray: { origin: { x: x - view.x * 80, y: y - view.y * 80, z: z - view.z * 80 }, direction: view } });
  const edges = [...getWalls(), ...getDoorPosts()].filter((w) => w.h > 0.6);
  const inside = (p) => edges.some(({ rect: [x1, z1, x2, z2] }) => p.x >= x1 && p.x <= x2 && p.z >= z1 && p.z <= z2);
  const here = nav.componentAt(SPAWN.x, SPAWN.z);
  const accept = (f) => nav.componentAt(f.x, f.z) === here;
  let moved = 0;
  for (const post of getDoorPosts()) {
    const [x1, z1, x2, z2] = post.rect;
    const hit = tapAt((x1 + x2) / 2, post.h + GROUND.floor, (z1 + z2) / 2);
    assert.ok(onTallEdge(hit), `${post.id} 應判定為門框`);
    const target = tapTarget(hit, accept);
    if (target === hit) continue; // 牆後的地板不在同一塊可走區域時保留原點（由尋路決定）
    moved += 1;
    assert.ok(!inside(target), `${post.id}：修正後的目標不應在牆或門框上`);
    assert.ok(Math.abs(groundHeight(target.x, target.z) - GROUND.floor) < 1e-6, `${post.id}：目標在室內地板`);
    assert.ok(nav.findPath(SPAWN.x, SPAWN.z, target.x, target.z).ok, `${post.id}：修正後的目標走得到`);
  }
  assert.ok(moved >= getDoorPosts().length * 0.8, `大部分門框點擊都應修正（${moved}/${getDoorPosts().length}）`);
  // 一般地板、家具與室外地面不修正
  const floorHit = tapAt(16, GROUND.floor, 16.5);
  assert.equal(tapTarget(floorHit, accept), floorHit);
  const yardHit = tapAt(16, groundHeight(16, 35), 35);
  assert.equal(tapTarget(yardHit, accept), yardHit);
  // 不接受（不同區域）時保留原點；沒有視線資料時不修正
  const post = getDoorPosts()[0];
  const postHit = tapAt((post.rect[0] + post.rect[2]) / 2, post.h + GROUND.floor, (post.rect[1] + post.rect[3]) / 2);
  assert.equal(tapTarget(postHit, () => false), postHit);
  assert.equal(tapTarget({ x: postHit.x, y: postHit.y, z: postHit.z }, accept).ray, undefined);
  assert.equal(tapTarget(null, accept), null);
  // 視線水平時沒有交點
  assert.equal(floorAlong({ origin: { x: 0, y: 1, z: 0 }, direction: { x: 1, y: 0, z: 0 } }), null);
});
