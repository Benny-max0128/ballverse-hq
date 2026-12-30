// 測試用：NPC 在所有動作（工作循環、揮手、聊天轉身）中，每個頂點和家具零件、牆、球球的重疊檢查。
// 家具用實際建出來的零件（每個網格的區域方框，含旋轉），比碰撞方框精細；只做幾何，不需要 WebGL。
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.mjs';

installFakeDom();

const { createCastModel } = await import('../../src/characters/castModel.js');
const { createCastAnimator, sampleClip, clipPeriod } = await import('../../src/characters/castAnimator.js');
const { CHAT_TURN_LIMIT } = await import('../../src/characters/cast.js');
const { buildItem } = await import('../../src/scene/furniture.js');
const L = await import('../../src/scene/layout.js');

/** 球球的身體（球）：中心離地 0.61 m、半徑 0.42 m（ballDesign 的尺寸，取整）。 */
export const BALL_BODY = { y: 0.61, r: 0.42 };

/** 一位 NPC 附近的家具零件與牆（世界座標的方框＋反矩陣）。 */
function nearbyParts(spot, reach = 2.2) {
  const parts = [];
  const near = ([x1, z1, x2, z2]) => Math.max(x1 - spot.wx, 0, spot.wx - x2) < reach && Math.max(z1 - spot.wz, 0, spot.wz - z2) < reach;
  for (const item of L.getPlacedItems()) {
    if (item.type === 'floor' || !near(item.worldRect)) continue;
    const group = buildItem(item, { color: '#888888', screen: () => null });
    group.updateMatrixWorld(true);
    group.traverse((object) => {
      if (!object.isMesh) return;
      object.geometry.computeBoundingBox();
      const box = object.geometry.boundingBox.clone();
      parts.push({ id: item.id, box, inverse: object.matrixWorld.clone().invert(), world: box.clone().applyMatrix4(object.matrixWorld) });
    });
  }
  for (const wall of [...L.getWalls(), ...L.getDoorPosts()]) {
    if (!near(wall.rect)) continue;
    const [x1, z1, x2, z2] = wall.rect;
    const box = new THREE.Box3(new THREE.Vector3(x1, 0, z1), new THREE.Vector3(x2, wall.h + L.GROUND.floor, z2));
    parts.push({ id: wall.id, box, inverse: new THREE.Matrix4(), world: box });
  }
  return parts;
}

/**
 * @param {object} spot getNpcSpots() 的一筆
 * @param {{ step?: number, every?: number, collision?: object }} options
 * @returns {{ reach: number, furniture: Map<string, number>, floor: number, ball: number }}
 *   furniture：每件家具最深的重疊（m）；floor：最低點（負值表示插進地板）；ball：插進球球的最深距離
 */
export function sweepNpc(spot, { step = 0.1, every = 2, collision = null, debug = false } = {}) {
  const model = createCastModel(spot.role, { color: '#2F80ED', shadow: false });
  const { mesh } = model;
  const skeleton = mesh.skeleton;
  const position = mesh.geometry.attributes.position.array;
  const skin = mesh.geometry.attributes.skinIndex.array;
  const count = position.length / 3;
  const matrices = skeleton.bones.map(() => new THREE.Matrix4());
  const parts = nearbyParts(spot);
  const p = new THREE.Vector3();
  const q = new THREE.Vector3();
  const result = { reach: 0, furniture: new Map(), floor: Infinity, ball: 0, details: debug ? new Map() : null };
  // 球球可以站的位置：NPC 周圍、碰撞世界允許的地方（沒有提供碰撞世界時只檢查家具）
  const ballSpots = [];
  if (collision) {
    for (let dx = -1.4; dx <= 1.4; dx += 0.05) {
      for (let dz = -1.4; dz <= 1.4; dz += 0.05) {
        const x = spot.wx + dx;
        const z = spot.wz + dz;
        if (Math.hypot(dx, dz) > 1.4 || collision.penetration(x, z, L.CHARACTER_RADIUS) > 1e-3) continue;
        ballSpots.push([x, z]);
      }
    }
  }
  // 球球離 NPC 最近只能到碰撞圓外 0.45 m；只檢查最靠近的一圈位置，以及伸得比身體遠的頂點
  const ring = (spot.r || 0.3) + L.CHARACTER_RADIUS;
  const nearBall = ballSpots.filter(([x, z]) => Math.hypot(x - spot.wx, z - spot.wz) < ring + 0.2);
  const ballReach = ring - BALL_BODY.r;

  function sample(pose, yawOffset) {
    model.applyPose(pose);
    model.root.position.set(spot.wx, L.GROUND.floor, spot.wz);
    model.root.rotation.y = spot.yaw + yawOffset;
    model.root.updateMatrixWorld(true);
    for (let b = 0; b < skeleton.bones.length; b += 1) matrices[b].multiplyMatrices(skeleton.bones[b].matrixWorld, skeleton.boneInverses[b]);
    for (let i = 0; i < count; i += every) {
      p.set(position[i * 3], position[i * 3 + 1], position[i * 3 + 2]).applyMatrix4(matrices[skin[i * 4]]);
      result.reach = Math.max(result.reach, Math.hypot(p.x - spot.wx, p.z - spot.wz));
      result.floor = Math.min(result.floor, p.y - L.GROUND.floor);
      for (const part of parts) {
        const w = part.world;
        if (p.x < w.min.x || p.x > w.max.x || p.y < w.min.y || p.y > w.max.y || p.z < w.min.z || p.z > w.max.z) continue;
        q.copy(p).applyMatrix4(part.inverse);
        const { min, max } = part.box;
        const depth = Math.min(q.x - min.x, max.x - q.x, q.y - min.y, max.y - q.y, q.z - min.z, max.z - q.z);
        if (depth > 0 && depth > (result.furniture.get(part.id) ?? 0)) {
          result.furniture.set(part.id, depth);
          if (result.details) result.details.set(part.id, { bone: skeleton.bones[skin[i * 4]].name, y: +p.y.toFixed(3), part: part.world });
        }
      }
      if (nearBall.length === 0 || Math.hypot(p.x - spot.wx, p.z - spot.wz) < ballReach) continue;
      for (const [x, z] of nearBall) {
        const d = BALL_BODY.r - Math.hypot(p.x - x, p.y - L.GROUND.floor - BALL_BODY.y, p.z - z);
        if (d > result.ball) result.ball = d;
      }
    }
  }

  const period = clipPeriod(spot.role);
  for (let t = 0; t < period; t += step) sample(sampleClip(spot.role, t), 0);
  const waving = createCastAnimator(spot.role, { phase: 0 });
  waving.wave();
  for (let t = 0; t < 2.3; t += step) sample(waving.update(step), 0);
  // 聊天：轉向球球（限制在 CHAT_TURN_LIMIT 內），維持基本姿勢並輕輕上下
  if (spot.talk === 'chat') {
    const talking = createCastAnimator(spot.role, {});
    talking.setTalking(true);
    for (let t = 0; t < 3; t += 0.25) {
      const pose = talking.update(0.25);
      for (let a = -CHAT_TURN_LIMIT; a <= CHAT_TURN_LIMIT + 1e-6; a += CHAT_TURN_LIMIT / 3) sample(pose, a);
    }
  }
  model.dispose();
  return result;
}
