// 第 4B 階段：九位 NPC 接入總部（站位、碰撞、穿模、遠近模型、分批建立、接近、對話、名牌避讓）
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import { BALL_BODY, sweepNpc } from './helpers/npcSweep.mjs';
import { CAST, CHAT_TURN_LIMIT, castMembers, createCast } from '../src/characters/cast.js';
import { CAST_ROLES, STAFF_ROLES } from '../src/characters/castDesign.js';
import { FAR_DETAIL, TEXTURE_SIZE, createCastModel } from '../src/characters/castModel.js';
import { createCollisionWorld } from '../src/controls/collision.js';
import { MOVE, createMover, createWalkWorld } from '../src/controls/mover.js';
import { createNavGrid } from '../src/controls/navGrid.js';
import { createTypewriter, splitGraphemes } from '../src/interaction/dialogue.js';
import { APPROACH, approachCandidates, approachNpc } from '../src/interaction/npcApproach.js';
import { dialogueContent, helloText, shouldShowHello } from '../src/interaction/npcs.js';
import { PROXIMITY, createProximity } from '../src/interaction/proximity.js';
import { getNpcTourRoute, getTourRoute } from '../src/interaction/tour.js';
import {
  BOSS_ROOM_ID,
  CHARACTER_RADIUS,
  DIORAMA,
  NPC_SPOTS,
  ROOMS,
  SPAWN,
  getDoorZones,
  getNpcCircles,
  getNpcSpots,
  getObstacles,
  getRoom,
  getZones,
} from '../src/scene/layout.js';
import { judge, TARGET } from '../src/scene/perfMonitor.js';
import { placeLabels } from '../src/ui/labelLayout.js';

const company = JSON.parse(readFileSync(new URL('../public/company.json', import.meta.url), 'utf8'));
const COLOR = Object.fromEntries(company.departments.map((d) => [d.id, d.color]));
const colorOf = (role) => (role === 'manager' ? undefined : COLOR[STAFF_ROLES.includes(role) ? 'schedule' : role]);
const spots = getNpcSpots();
const spotOf = (role) => spots.find((s) => s.role === role);
const world = createWalkWorld();
const { boxes } = getObstacles();
const inRect = ([x1, z1, x2, z2], x, z, m = 0) => x >= x1 - m && x <= x2 + m && z >= z1 - m && z <= z2 + m;
const rectDistance = ([x1, z1, x2, z2], x, z) => Math.hypot(Math.max(x1 - x, 0, x - x2), Math.max(z1 - z, 0, z - z2));
const CHAT_REACH = PROXIMITY.enter - 0.08;
const WAVE_REACH = PROXIMITY.wave - 0.4;
const reachOf = (spot) => (spot.talk === 'chat' ? CHAT_REACH : WAVE_REACH);

// ---------- 站位 ----------

test('站位：九位各一個、在自己的房間內；部門長與總管可聊天，工作人員只揮手', () => {
  assert.deepEqual(NPC_SPOTS.map((s) => s.role).sort(), [...CAST_ROLES].sort());
  for (const spot of spots) {
    const room = getRoom(spot.roomId);
    const pad = spot.r || 0.2;
    assert.ok(spot.wx > room.x + pad && spot.wx < room.x + room.w - pad && spot.wz > room.z + pad && spot.wz < room.z + room.d - pad, spot.role);
    assert.equal(spot.talk, STAFF_ROLES.includes(spot.role) ? 'wave' : 'chat', spot.role);
  }
  assert.equal(spotOf('manager').roomId, BOSS_ROOM_ID);
  for (const role of ['data', 'schedule', 'design', 'video', 'social']) assert.equal(spotOf(role).roomId, role);
  for (const role of STAFF_ROLES) assert.equal(spotOf(role).roomId, 'schedule');
});

test('站位：坐著的工作人員坐在椅子上；站著的 NPC 是碰撞圓', () => {
  for (const spot of spots.filter((s) => s.seat)) {
    const chair = getRoom(spot.roomId).furniture.find((f) => f.id === spot.seat);
    assert.ok(chair, spot.seat);
    const [x1, z1, x2, z2] = chair.rect;
    assert.ok(inRect([x1, z1, x2, z2], spot.x, spot.z), `${spot.role} 不在椅子上`);
    assert.equal(spot.r, 0);
  }
  const circles = getNpcCircles();
  assert.equal(circles.length, spots.filter((s) => s.r > 0).length);
  for (const c of circles) assert.ok(getObstacles().circles.some((o) => o.id === c.id && o.r === c.r));
});

test('站位：不擋門口（門口淨空區外 0.6 m）、不擋老闆室南北通道', () => {
  for (const spot of spots) {
    for (const door of getDoorZones()) assert.ok(!inRect(door.rect, spot.wx, spot.wz, (spot.r || 0.3) + 0.6), `${spot.role} 太靠近 ${door.id}`);
  }
  const manager = spotOf('manager');
  assert.ok(manager.x < 4.5 - 0.6 - manager.r || manager.x > 6.5 + 0.6 + manager.r, '總管擋住老闆室南北通道');
});

test('站位：不製造球球「勉強擠得過去」的窄縫', () => {
  // 窄縫：只比球球身體（直徑 0.9 m）寬一點點，用搖桿擠過去時兩邊一直擦撞、容易卡住。
  // 比身體窄（根本進不去）或寬 10 cm 以上（順順走過）都可以。
  const low = CHARACTER_RADIUS * 2 - 0.02;
  const high = CHARACTER_RADIUS * 2 + 0.1;
  const npcs = getNpcCircles();
  for (const c of npcs) {
    for (const box of boxes) {
      const gap = rectDistance(box.rect, c.x, c.z) - c.r;
      // 負值表示碰撞範圍相連（例如設計部長的碰撞圓和畫架的方框重疊），中間沒有縫
      assert.ok(gap < low || gap > high, `${c.id} 與 ${box.id} 之間 ${gap.toFixed(2)} m`);
    }
    for (const other of npcs) {
      if (other === c) continue;
      const gap = Math.hypot(other.x - c.x, other.z - c.z) - other.r - c.r;
      assert.ok(gap < low || gap > high, `${c.id} 與 ${other.id} 之間 ${gap.toFixed(2)} m`);
    }
  }
});

test('站位：鏡頭看得到每位 NPC 的頭（往鏡頭方向沒有更高的牆或家具擋住）', () => {
  const k = Math.SQRT1_2;
  for (const spot of spots) {
    const head = spot.seat ? 0.95 : 0.85;
    for (let s = 0.3; s < 6; s += 0.05) {
      const x = spot.wx + s * k;
      const z = spot.wz + s * k;
      const y = head + s * k;
      for (const b of boxes) assert.ok(!(b.h > y && inRect(b.rect, x, z)), `${spot.role} 被 ${b.id} 擋住`);
    }
  }
});

test('導航：加入 NPC 後，到每個區域與巡迴點的路線長度不變，老闆室仍可南北穿越', () => {
  const region = { x1: DIORAMA.x1 - 1, z1: DIORAMA.z1 - 1, x2: DIORAMA.x2 + 1, z2: DIORAMA.z2 + 1 };
  const clearance = CHARACTER_RADIUS + MOVE.navMargin;
  const all = getObstacles();
  const ids = new Set(getNpcCircles().map((c) => c.id));
  const before = createNavGrid({ boxes: all.boxes, circles: all.circles.filter((c) => !ids.has(c.id)) }, { region, clearance });
  const after = world.nav;
  const targets = [
    ...getZones().map((zone) => ({ id: zone.id, x: (zone.rect[0] + zone.rect[2]) / 2, z: (zone.rect[1] + zone.rect[3]) / 2 })),
    ...getTourRoute(),
  ];
  for (const t of targets) {
    const a = before.findPath(SPAWN.x, SPAWN.z, t.x, t.z);
    const b = after.findPath(SPAWN.x, SPAWN.z, t.x, t.z);
    assert.equal(b.ok, a.ok, t.id);
    if (a.ok) assert.ok(b.length <= a.length * 1.005 + 1e-6, `${t.id}：${a.length.toFixed(2)} → ${b.length.toFixed(2)} m`);
  }
  const boss = getRoom(BOSS_ROOM_ID);
  const through = after.findPath(boss.x + 5.5, boss.z - 1, boss.x + 5.5, boss.z + boss.d + 1);
  const throughBefore = before.findPath(boss.x + 5.5, boss.z - 1, boss.x + 5.5, boss.z + boss.d + 1);
  assert.ok(through.ok && through.length <= throughBefore.length + 1e-6);
});

// ---------- 點 NPC 走過去 ----------

test('點 NPC：從出生點與每位 NPC 旁邊出發，都走得到另一位 NPC 的聊天／揮手距離內', () => {
  const starts = [{ id: 'spawn', x: SPAWN.x, z: SPAWN.z }];
  for (const spot of spots) {
    const best = approachCandidates(spot, world.nav, SPAWN, { maxDistance: reachOf(spot) })[0];
    assert.ok(best, `${spot.role} 旁邊沒有可以站的位置`);
    starts.push({ id: spot.role, x: best.x, z: best.z });
  }
  for (const start of starts) {
    for (const spot of spots) {
      const mover = createMover(world, start);
      const result = approachNpc(spot, mover, world.nav, { maxDistance: reachOf(spot) });
      assert.ok(result.ok, `${start.id} → ${spot.role}`);
      assert.ok(Math.hypot(result.x - spot.wx, result.z - spot.wz) <= reachOf(spot), `${start.id} → ${spot.role} 太遠`);
      assert.ok(world.collision.penetration(result.x, result.z, world.radius) < 1e-3, `${start.id} → ${spot.role} 目標在障礙物裡`);
      const room = getRoom(spot.roomId);
      assert.ok(result.x > room.x && result.x < room.x + room.w && result.z > room.z && result.z < room.z + room.d, `${spot.role} 目標不在同一間房`);
    }
  }
});

test('點 NPC：球球貼著 NPC 站（腳下的導航格子算不可走）時，仍能走到別人旁邊（4B 修正的問題）', () => {
  const design = spotOf('design');
  // 碰撞允許、但導航格子留了安全距離的位置
  const x = design.wx - (design.r + CHARACTER_RADIUS + 0.02);
  const z = design.wz;
  assert.ok(world.collision.penetration(x, z, world.radius) < 1e-3);
  assert.equal(world.nav.componentAt(x, z), -1, '測試前提：腳下格子不可走');
  const mover = createMover(world, { x, z });
  assert.ok(approachNpc(spotOf('data'), mover, world.nav, { maxDistance: CHAT_REACH }).ok);
});

test('點 NPC：選位偏好 NPC 正面、不站在 NPC 和鏡頭中間', () => {
  for (const spot of spots.filter((s) => s.talk === 'chat')) {
    const best = approachCandidates(spot, world.nav, SPAWN, { maxDistance: CHAT_REACH })[0];
    const dx = best.x - spot.wx;
    const dz = best.z - spot.wz;
    const toward = (dx + dz) / Math.hypot(dx, dz) / Math.SQRT2; // 1 = 正好在鏡頭方向
    assert.ok(toward < 0.95, `${spot.role} 的位置擋住鏡頭`);
  }
  assert.ok(APPROACH.gaps[0] > 0);
});

test('球球站進家具與 NPC 之間的窄縫（導航視為孤立小區）時，點遠處仍走得出去（正式站 smoke test 發現）', () => {
  // 剪輯桌與影片部長之間：碰撞允許站進去，導航格子卻是 1 格孤立區塊
  const pocket = { x: 1.85, z: 14.38 };
  assert.ok(world.collision.clearance(pocket.x, pocket.z, 1) >= world.radius - 0.003, '這個位置球球站得進去');
  assert.ok(world.nav.componentAt(pocket.x, pocket.z) < 0, '導航不承認這個位置');
  for (const goal of [{ x: 27.03, z: 15.26 }, { x: 18.5, z: 23.6 }]) {
    const mover = createMover(world, pocket);
    assert.ok(mover.goTo(goal.x, goal.z).ok, '要規劃得出路');
    for (let i = 0; i < 60 * 40 && mover.state.path; i += 1) mover.update(1 / 60, null);
    assert.ok(!mover.state.path);
    assert.ok(Math.hypot(mover.state.x - goal.x, mover.state.z - goal.z) < 1.5, `實際走到目標附近（${mover.state.x.toFixed(2)}, ${mover.state.z.toFixed(2)}）`);
  }
});

test('球球站在窄縫裡時，點其他 NPC 也走得到旁邊（正式站 smoke test 發現：剪鬼旁點流量魔）', () => {
  const pocket = { x: 1.85, z: 14.38 };
  for (const role of ['social', 'data', 'schedule', 'design', 'manager', 'staff-c']) {
    const spot = spotOf(role);
    const mover = createMover(world, pocket);
    const result = approachNpc(spot, mover, world.nav, { maxDistance: reachOf(spot) });
    assert.ok(result.ok, `從窄縫走到 ${role} 旁邊`);
    for (let i = 0; i < 60 * 60 && mover.state.path; i += 1) mover.update(1 / 60, null);
    assert.ok(Math.hypot(mover.state.x - spot.wx, mover.state.z - spot.wz) <= (role.startsWith('staff') ? 2.1 : 1.52) + 0.05, `${role} 實際走到`);
  }
});

test('吸附到大區塊的起點必須真的走得過去：不能吸附到牆的另一邊', () => {
  // 北牆內側貼牆的位置，最近的大區塊格子在牆外：不可以規劃出穿牆的路
  const mover = createMover(world, { x: 5.6, z: 10.7 });
  const result = mover.goTo(27.03, 15.26);
  if (!result.ok) return; // 規劃不出來也是可接受的（維持原行為），但不可以規劃出會穿牆卡住的路
  for (let i = 0; i < 60 * 40 && mover.state.path; i += 1) mover.update(1 / 60, null);
  assert.ok(Math.hypot(mover.state.x - 27.03, mover.state.z - 15.26) < 1.5, '規劃成功就必須真的走到');
});

test('走到後面向 NPC；手動移動會取消', () => {
  const spot = spotOf('video');
  const mover = createMover(world);
  assert.ok(approachNpc(spot, mover, world.nav, { maxDistance: CHAT_REACH }).ok);
  for (let i = 0; i < 600 && mover.state.path; i += 1) mover.update(1 / 60, null);
  mover.faceToward(spot.wx, spot.wz);
  for (let i = 0; i < 120; i += 1) mover.update(1 / 60, null);
  const want = Math.atan2(spot.wx - mover.state.x, spot.wz - mover.state.z);
  assert.ok(Math.abs(Math.atan2(Math.sin(want - mover.state.yaw), Math.cos(want - mover.state.yaw))) < 0.02);
  mover.update(1 / 60, { x: 1, z: 0, m: 1 });
  assert.equal(mover.state.faceYaw, null);
});

test('NPC 巡訪路線：依序走得到九位 NPC 旁邊', () => {
  const route = getNpcTourRoute(spots, world.nav, SPAWN, CHAT_REACH);
  assert.equal(route.length, 9);
  for (const point of route) {
    const spot = spotOf(point.id);
    assert.ok(Math.hypot(point.x - spot.wx, point.z - spot.wz) <= CHAT_REACH);
  }
});

// ---------- 穿模 ----------

const collision = createCollisionWorld(getObstacles(), { region: world.region });

test('穿模：九位所有動作（工作、揮手、聊天轉身 ±60°）不插進家具或牆、不穿地，也不碰到旁邊的球球', () => {
  for (const spot of spots) {
    const result = sweepNpc(spot, { collision });
    assert.deepEqual([...result.furniture], [], `${spot.role} 碰到 ${[...result.furniture].map(([id, d]) => `${id} ${(d * 100).toFixed(1)} cm`).join('、')}`);
    assert.ok(result.floor > -0.005, `${spot.role} 穿地 ${result.floor}`);
    assert.ok(result.ball < 0.002, `${spot.role} 碰到球球 ${result.ball}`);
    if (spot.r > 0) assert.ok(result.reach <= spot.r + BALL_BODY.r, `${spot.role} 道具伸出碰撞圓太多`);
  }
});

test('穿模檢查本身有效：碰撞圓太小、或站太靠近畫架時會被抓到', () => {
  const design = spotOf('design');
  const obstacles = getObstacles();
  obstacles.circles = obstacles.circles.map((c) => (c.id === 'npc-design' ? { ...c, r: 0.3 } : c));
  const small = sweepNpc({ ...design, r: 0.3 }, { collision: createCollisionWorld(obstacles, { region: world.region }) });
  assert.ok(small.ball > 0.05, `沒抓到碰到球球（${small.ball}）`);
  const close = sweepNpc({ ...design, wx: 29.9, wz: 1.95 });
  assert.ok(close.furniture.has('design-easel'), '沒抓到碰到畫架');
});

// ---------- 模型：遠近、貼圖 ----------

test('遠距離簡化模型：每位不超過 2,000 個三角形、不到完整模型的一半；九位合計不超過 14,000', () => {
  let far = 0;
  for (const role of CAST_ROLES) {
    const model = createCastModel(role, { color: colorOf(role), lod: 'both', shadow: false });
    const s = model.stats();
    assert.ok(s.farTriangles <= 2000, `${role} 簡化模型 ${s.farTriangles}`);
    assert.ok(s.farTriangles <= s.triangles * 0.45, `${role} 簡化不夠（${s.farTriangles}/${s.triangles}）`);
    assert.equal(s.meshes, 1, '沒有個別影子（改用共用影子）');
    // 遠近共用骨架與材質：眨眼、動作兩邊同步
    assert.equal(model.farMesh.skeleton, model.mesh.skeleton);
    assert.equal(model.farMesh.material, model.mesh.material);
    model.setLod('far');
    assert.ok(!model.mesh.visible && model.farMesh.visible);
    model.setLod('near');
    assert.ok(model.mesh.visible && !model.farMesh.visible);
    far += s.farTriangles;
    model.dispose();
  }
  assert.ok(far <= 14000, `簡化模型合計 ${far}`);
  assert.ok(FAR_DETAIL < 0.5);
});

test('近距離模型與 4A 核准版相同（staff-b 只把坐姿手臂抬高避開桌板）', () => {
  // 不含頂點顏色（隨 company.json 的部門色變）；staff-b 的雜湊是 4B 修正桌板穿模後的坐姿
  const expected = {
    manager: '3476e757ac52447a',
    data: '0e4a7e482eb94b65',
    schedule: 'ca5a4c7279db3739',
    design: 'e1a11e782be1efdb',
    video: '9edcce689b9298f6',
    social: '93f19d8ddd5f6860',
    'staff-a': '472cbc36d7cfd73c',
    'staff-b': '111705ac79ed0cd7',
    'staff-c': '452e45b21c97265d',
  };
  for (const role of CAST_ROLES) {
    const model = createCastModel(role, { color: colorOf(role) });
    const g = model.mesh.geometry;
    const hash = crypto.createHash('sha256');
    for (const key of ['position', 'normal', 'uv', 'skinIndex', 'skinWeight']) hash.update(Buffer.from(g.attributes[key].array.buffer));
    assert.equal(hash.digest('hex').slice(0, 16), expected[role], role);
    model.dispose();
  }
});

test('工作人員貼圖縮為 256×128（每位約 0.33 MB），部門長與總管維持 512×256', () => {
  assert.deepEqual(TEXTURE_SIZE.staff, { width: 256, height: 128 });
  assert.deepEqual(TEXTURE_SIZE.mascot, { width: 512, height: 256 });
  let total = 0;
  for (const role of CAST_ROLES) {
    const model = createCastModel(role, { color: colorOf(role) });
    const { width, height } = model.textures.open.image;
    const staff = STAFF_ROLES.includes(role);
    assert.deepEqual([width, height], staff ? [256, 128] : [512, 256], role);
    const mb = model.stats().textureMB;
    if (staff) assert.ok(mb < 0.4, `${role} ${mb} MB`);
    total += mb;
    model.dispose();
  }
  assert.ok(total < 8.5, `九位貼圖合計 ${total.toFixed(2)} MB`);
});

// ---------- NPC 管理 ----------

test('名稱全部讀 company.json：改資料就跟著改，工作人員沒有自創名字', () => {
  const members = castMembers(company);
  assert.equal(members.find((m) => m.role === 'manager').name, company.company.manager);
  for (const d of company.departments) assert.equal(members.find((m) => m.role === d.id).name, d.leader);
  for (const role of STAFF_ROLES) assert.equal(members.find((m) => m.role === role).name, '');
  const changed = structuredClone(company);
  changed.company.manager = '測試總管';
  changed.departments[0].leader = '測試部門長';
  changed.departments[0].name = '測試部';
  const other = castMembers(changed);
  assert.equal(other.find((m) => m.role === 'manager').name, '測試總管');
  const first = other.find((m) => m.role === changed.departments[0].id);
  assert.equal(first.name, '測試部門長');
  assert.equal(dialogueContent(first, changed).subtitle, '測試部｜部門長');
});

test('對話內容：部門長說 job；總管說「使命」＋ mission', () => {
  const members = castMembers(company);
  for (const d of company.departments) {
    const content = dialogueContent(members.find((m) => m.role === d.id), company);
    assert.deepEqual([content.name, content.subtitle, content.label, content.text, content.color], [d.leader, `${d.name}｜部門長`, '', d.job, d.color]);
  }
  const manager = dialogueContent(members.find((m) => m.role === 'manager'), company);
  assert.equal(manager.label, '使命');
  assert.equal(manager.text, company.company.mission);
  assert.equal(manager.name, company.company.manager);
});

function makeCast() {
  const scene = new THREE.Scene();
  return { scene, cast: createCast(scene, castMembers(company)) };
}

test('分批建立：一次一位、離出生點近的先建；影子是同一個網格（1 次繪製）', () => {
  const { scene, cast } = makeCast();
  assert.equal(cast.remaining, 9);
  assert.equal(cast.shadows.count, 0);
  const order = [];
  let actor;
  while ((actor = cast.buildNext())) {
    order.push(actor.member.role);
    assert.equal(cast.shadows.count, order.length);
  }
  assert.ok(cast.ready && cast.remaining === 0 && cast.buildNext() === null);
  assert.equal(order[0], 'manager');
  const d = (role) => Math.hypot(spotOf(role).wx - SPAWN.x, spotOf(role).wz - SPAWN.z);
  for (let i = 1; i < order.length; i += 1) assert.ok(d(order[i]) >= d(order[i - 1]));
  let shadowMeshes = 0;
  scene.traverse((o) => { if (o.isInstancedMesh) shadowMeshes += 1; });
  assert.equal(shadowMeshes, 1);
  cast.dispose();
});

test('遠近切換：總覽用簡化模型；跟隨時附近用完整模型，縮小有緩衝（36 進、32 出）', () => {
  const { cast } = makeCast();
  while (cast.buildNext());
  const at = spotOf('data');
  const view = (follow, scale) => cast.update(1 / 30, { x: at.wx - 1, z: at.wz, follow, scale, rest: 0 });
  view(false, 48);
  assert.deepEqual(cast.stats().levels, { near: 0, far: 9 });
  view(true, 48);
  const near = cast.actors.filter((a) => a.model.lod === 'near').map((a) => a.member.role);
  assert.ok(near.includes('data'));
  for (const a of cast.actors) {
    const dist = Math.hypot(a.member.wx - (at.wx - 1), a.member.wz - at.wz);
    assert.equal(a.model.lod, dist <= CAST.nearDistance ? 'near' : 'far', a.member.role);
  }
  view(true, 34);
  assert.equal(cast.get('data').model.lod, 'near', '34 px/m 仍維持完整模型');
  view(true, 30);
  assert.equal(cast.get('data').model.lod, 'far');
  view(true, 34);
  assert.equal(cast.get('data').model.lod, 'far', '34 px/m 還不夠換回完整模型');
  cast.dispose();
});

test('省電：總覽、離太遠、待機超過 20 秒都不播動作；附近才播', () => {
  const { cast } = makeCast();
  while (cast.buildNext());
  const at = spotOf('social');
  let r = cast.update(1 / 30, { x: at.wx - 1, z: at.wz, follow: false, scale: 10, rest: 0 });
  assert.ok(!r.animating && cast.actors.every((a) => !a.live));
  r = cast.update(1 / 30, { x: at.wx - 1, z: at.wz, follow: true, scale: 48, rest: 0 });
  assert.ok(r.animating);
  for (const a of cast.actors) {
    const dist = Math.hypot(a.member.wx - (at.wx - 1), a.member.wz - at.wz);
    assert.equal(a.live, dist <= CAST.activeDistance, a.member.role);
  }
  r = cast.update(1 / 30, { x: at.wx - 1, z: at.wz, follow: true, scale: 48, rest: 1 });
  r = cast.update(1 / 30, { x: at.wx - 1, z: at.wz, follow: true, scale: 48, rest: 1 });
  assert.ok(!r.animating && cast.actors.every((a) => !a.live));
  cast.dispose();
});

test('減少動態效果：附近的 NPC 也停在基本姿勢、不需要持續重畫', () => {
  const scene = new THREE.Scene();
  const cast = createCast(scene, castMembers(company), { reducedMotion: true });
  while (cast.buildNext());
  const at = spotOf('social');
  cast.wave('social');
  let r = cast.update(1 / 30, { x: at.wx - 1, z: at.wz, follow: true, scale: 48, rest: 0 });
  r = cast.update(1 / 30, { x: at.wx - 1, z: at.wz, follow: true, scale: 48, rest: 0 });
  assert.ok(!r.animating && !r.changed && cast.actors.every((a) => !a.live));
  cast.dispose();
});

// ---- 4B 補強：揮手「觸發」、「實際播放」與「減少動態的靜態回饋」要分開、而且不能不同步 ----
const view = (spot, extra = {}) => ({ x: spot.wx - 1.2, z: spot.wz, follow: true, scale: 48, rest: 0, ...extra });
const runFor = (cast, seconds, v) => { for (let t = 0; t < seconds; t += 1 / 30) cast.update(1 / 30, v); };

test('揮手（正常模式）：觸發後實際播放動畫、約 2.2 秒結束；再觸發會再播；播放次數與觸發次數相符', () => {
  const { cast } = makeCast();
  while (cast.buildNext());
  const at = spotOf('staff-c');
  assert.equal(cast.wavesPlayed, 0);
  assert.equal(cast.wave('staff-c'), 'played');
  cast.update(1 / 30, view(at));
  assert.equal(cast.wavesPlayed, 1);
  assert.ok(cast.get('staff-c').animator.waving, '正在揮手');
  assert.ok(cast.get('staff-c').live, '實際在播動作');
  runFor(cast, 2.6, view(at));
  assert.ok(!cast.get('staff-c').animator.waving, '揮完了');
  assert.equal(cast.wavesPlayed, 1, '同一次揮手只算一次播放');
  assert.equal(cast.wave('staff-c'), 'played');
  runFor(cast, 0.2, view(at));
  assert.equal(cast.wavesPlayed, 2);
  cast.dispose();
});

test('揮手（減少動態效果）：不播動畫、回傳 static 讓畫面改顯示文字提示；不會卡在「揮手中」；播放次數維持 0', () => {
  const scene = new THREE.Scene();
  const cast = createCast(scene, castMembers(company), { reducedMotion: true });
  while (cast.buildNext());
  const at = spotOf('staff-c');
  assert.equal(cast.wave('staff-c'), 'static');
  runFor(cast, 3, view(at));
  assert.equal(cast.wavesPlayed, 0);
  assert.ok(!cast.get('staff-c').animator.waving, '不會卡在揮手狀態');
  assert.ok(cast.actors.every((a) => !a.live));
  assert.equal(cast.wave('nobody'), 'skipped');
  cast.dispose();
});

test('揮手中途切換「減少動態效果」：立刻取消；關閉後不會冒出舊的揮手', () => {
  const { cast } = makeCast();
  while (cast.buildNext());
  const at = spotOf('staff-c');
  cast.wave('staff-c');
  cast.update(1 / 30, view(at));
  assert.ok(cast.get('staff-c').animator.waving);
  cast.setReducedMotion(true);
  assert.ok(!cast.get('staff-c').animator.waving);
  assert.equal(cast.reducedMotion, true);
  cast.setReducedMotion(false);
  runFor(cast, 1, view(at));
  assert.equal(cast.wavesPlayed, 1, '只有取消前播的那一次');
  assert.ok(!cast.get('staff-c').animator.waving);
  cast.dispose();
});

test('揮手的條件：總覽（非跟隨）不播；12 m 外不播；閒置休息中被觸發仍會喚醒並播完（不會被凍結）', () => {
  const { cast } = makeCast();
  while (cast.buildNext());
  const at = spotOf('staff-c');
  cast.wave('staff-c');
  runFor(cast, 0.5, view(at, { follow: false }));
  assert.equal(cast.wavesPlayed, 0, '總覽不播');
  runFor(cast, 0.5, view(at, { x: at.wx - 20 }));
  assert.equal(cast.wavesPlayed, 0, '離太遠不播');
  runFor(cast, 0.1, view(at, { rest: 1 }));
  assert.equal(cast.wavesPlayed, 1, 'rest=1（閒置休息）時揮手中仍然播放');
  const r = cast.update(1 / 30, view(at, { rest: 1 }));
  assert.ok(r.animating, '回報需要繼續畫，主迴圈才不會停下');
  cast.dispose();
});

test('打招呼提示：播動畫（正常）與不播（減少動態）都顯示；還沒建好的不顯示；兩種模式的揮手與提示計數各自獨立', () => {
  const normal = makeCast().cast;
  const reduced = createCast(new THREE.Scene(), castMembers(company), { reducedMotion: true });
  while (normal.buildNext());
  while (reduced.buildNext());
  const at = spotOf('staff-c');
  const n = normal.wave('staff-c');
  const r = reduced.wave('staff-c');
  assert.equal(n, 'played');
  assert.equal(r, 'static');
  assert.ok(shouldShowHello(n) && shouldShowHello(r), '兩種模式都顯示提示');
  assert.ok(!shouldShowHello(normal.wave('nobody')), '沒有這位 NPC 不顯示');
  normal.update(1 / 30, view(at));
  reduced.update(1 / 30, view(at));
  assert.equal(normal.wavesPlayed, 1, '正常模式：提示不影響「實際播放」計數');
  assert.equal(reduced.wavesPlayed, 0, '減少動態：沒有播放');
  normal.dispose();
  reduced.dispose();
});

test('接近／離開／再接近：進入 2.5 m 揮一次；離開再進入在冷卻內不重複，冷卻後再揮；離開時不重複', () => {
  const staff = getNpcSpots().filter((s) => s.talk === 'wave');
  const prox = createProximity(staff);
  const c = spotOf('staff-c');
  const room = c.roomId;
  const waves = (x, z, now) => prox.update(x, z, room, now).waves.map((w) => w.role);
  assert.deepEqual(waves(c.wx - 4, c.wz, 0), []);
  assert.ok(waves(c.wx - 1.5, c.wz, 1).includes('staff-c'), '進入範圍揮手');
  assert.deepEqual(waves(c.wx - 1.4, c.wz, 2), [], '站著不動不重複');
  assert.deepEqual(waves(c.wx - 4, c.wz, 3), [], '離開');
  assert.deepEqual(waves(c.wx - 1.5, c.wz, 4), [], '冷卻內再接近：不重複');
  waves(c.wx - 4, c.wz, 5);
  assert.ok(waves(c.wx - 1.5, c.wz, 10).includes('staff-c'), '冷卻 8 秒後再接近：再揮');
});

test('聊天轉身：轉向球球，但最多轉 60°；結束後轉回原方向', () => {
  const { cast } = makeCast();
  while (cast.buildNext());
  const spot = spotOf('design');
  const actor = cast.get('design');
  // 球球站在 NPC 正後方：只能轉 60°
  const bx = spot.wx - Math.sin(spot.yaw) * 1.2;
  const bz = spot.wz - Math.cos(spot.yaw) * 1.2;
  cast.setTalking('design', true);
  for (let i = 0; i < 120; i += 1) cast.update(1 / 30, { x: bx, z: bz, follow: true, scale: 48, rest: 0 });
  assert.ok(Math.abs(Math.abs(actor.yaw - spot.yaw) - CHAT_TURN_LIMIT) < 1e-3, `轉了 ${actor.yaw - spot.yaw}`);
  assert.ok(actor.animator.talking);
  cast.setTalking('design', false);
  for (let i = 0; i < 120; i += 1) cast.update(1 / 30, { x: bx, z: bz, follow: true, scale: 48, rest: 0 });
  assert.ok(Math.abs(actor.yaw - spot.yaw) < 1e-3);
  cast.dispose();
});

test('點擊判定：視線打到 NPC 的範圍才算', () => {
  const { cast } = makeCast();
  while (cast.buildNext());
  const spot = spotOf('video');
  const dir = new THREE.Vector3(-1, -1, -1).normalize();
  const hit = cast.pick(new THREE.Ray(new THREE.Vector3(spot.wx, 0.6, spot.wz).addScaledVector(dir, -30), dir));
  assert.equal(hit?.actor.member.role, 'video');
  const miss = cast.pick(new THREE.Ray(new THREE.Vector3(spot.wx + 2, 0.6, spot.wz - 2).addScaledVector(dir, -30), dir));
  assert.equal(miss, null);
  cast.dispose();
});

// ---------- 接近 ----------

test('接近：同一間房 1.6 m 內出現聊天對象，2 m 外才消失；別的房間不算；工作人員不能聊天', () => {
  const p = createProximity(spots);
  const data = spotOf('data');
  assert.equal(p.update(data.wx + 1.7, data.wz, 'data', 0).current, null);
  let r = p.update(data.wx + 1.5, data.wz, 'data', 0.1);
  assert.equal(r.current?.role, 'data');
  assert.ok(r.changed);
  r = p.update(data.wx + 1.9, data.wz, 'data', 0.2);
  assert.equal(r.current?.role, 'data', '1.9 m 仍保留');
  assert.ok(!r.changed);
  assert.equal(p.update(data.wx + 2.1, data.wz, 'data', 0.3).current, null);
  assert.equal(p.update(data.wx + 1, data.wz, 'schedule', 0.4).current, null, '不同房間');
  const staff = spotOf('staff-c');
  assert.equal(p.update(staff.wx + 1, staff.wz, 'schedule', 0.5).current?.talk ?? 'chat', 'chat');
  assert.notEqual(p.update(staff.wx + 1, staff.wz, 'schedule', 0.6).current?.role, 'staff-c');
});

test('揮手：走進 2.5 m 揮一次，站著不重複；8 秒內回來不再揮，之後回來會再揮', () => {
  const p = createProximity(spots.filter((s) => s.role === 'staff-a'));
  const s = spotOf('staff-a');
  const at = (d, t) => p.update(s.wx, s.wz + d, 'schedule', t).waves.map((w) => w.role);
  assert.deepEqual(at(3, 0), []);
  assert.deepEqual(at(2.4, 1), ['staff-a']);
  assert.deepEqual(at(2.0, 2), []);
  assert.deepEqual(at(3, 3), []);
  assert.deepEqual(at(2.4, 5), [], '8 秒冷卻');
  assert.deepEqual(at(3, 6), []);
  assert.deepEqual(at(2.4, 9.5), ['staff-a']);
  p.reset();
  assert.equal(p.current, null);
});

// ---------- 打字機 ----------

test('打字機：每秒 30 字、以字形切字（表情與組合字不切壞）、可略過；減少動態效果直接顯示全文', () => {
  assert.deepEqual(splitGraphemes('IG👍🏽é'), ['I', 'G', '👍🏽', 'é']);
  const job = company.departments[0].job;
  const t = createTypewriter(job);
  assert.equal(t.text, '');
  assert.ok(t.update(0.1));
  assert.equal(t.shown, 3);
  assert.ok(!t.update(0.001), '沒多出字時回報沒有改變');
  t.update(0.9);
  assert.equal(t.shown, 30);
  assert.ok(!t.done);
  t.skip();
  assert.ok(t.done && t.text === job);
  assert.ok(!t.update(1));
  const reduced = createTypewriter(job, { reducedMotion: true });
  assert.ok(reduced.done && reduced.text === job);
  assert.equal(createTypewriter('').done, true);
});

// ---------- 名牌避開 NPC ----------

test('名牌避開 NPC：有空間就不蓋到；真的放不下時仍放得出來、盡量少蓋', () => {
  const item = { id: 'a', anchor: { x: 200, y: 200 }, full: { w: 80, h: 30 }, compact: { w: 60, h: 24 } };
  const npc = { x: 180, y: 185, w: 40, h: 30 };
  const result = placeLabels({ items: [item], viewport: { width: 400, height: 400 }, avoidRects: [npc], modes: ['full'] });
  const rect = result.placements.get('a').rect;
  const overlap = rect.x < npc.x + npc.w && rect.x + rect.w > npc.x && rect.y < npc.y + npc.h && rect.y + rect.h > npc.y;
  assert.ok(result.ok && result.avoided && !overlap);
  // 整個畫面都是 NPC：改成軟性規則，仍放得出來
  const full = { x: 0, y: 0, w: 400, h: 400 };
  const crowded = placeLabels({ items: [item], viewport: { width: 400, height: 400 }, avoidRects: [full], modes: ['full'] });
  assert.ok(crowded.ok && crowded.avoided === false);
});

// ---------- 效能判定 ----------

test('效能判定：平均 ≥ 30、每秒最低 ≥ 24、p95 ≤ 50 ms 才算達標', () => {
  assert.deepEqual(TARGET, { avgFps: 30, minFps: 24, p95: 50 });
  assert.ok(judge({ avgFps: 30, minFps: 24, p95: 50 }).pass);
  assert.deepEqual(judge({ avgFps: 29.9, minFps: 24, p95: 40 }).misses.length, 1);
  assert.deepEqual(judge({ avgFps: 45, minFps: 23, p95: 51 }).misses.length, 2);
  assert.ok(!judge({ avgFps: NaN, minFps: 0, p95: 0 }).pass);
});

test('房間資料沒有被 NPC 改動（ROOMS 家具數量與 3B 相同）', () => {
  // NPC 是另外的資料（NPC_SPOTS），不寫進房間家具清單
  assert.ok(ROOMS.every((room) => room.furniture.every((f) => !String(f.id).startsWith('npc-'))));
});

test('打招呼提示文字：播動畫維持原文；減少動態（不播）加註原因，且不會太長', async () => {
  const { CHAT_TEXT } = await import('../src/ui/chatUi.js');
  assert.equal(helloText('played'), CHAT_TEXT.hello);
  assert.equal(helloText('static'), CHAT_TEXT.helloReduced);
  assert.notEqual(helloText('static'), helloText('played'));
  assert.match(CHAT_TEXT.helloReduced, /減少動態/);
  assert.match(CHAT_TEXT.helloReduced, /不揮手/);
  assert.ok([...CHAT_TEXT.helloReduced].length <= 20, '手機直式一行放得下');
});
