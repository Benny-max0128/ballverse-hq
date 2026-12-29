// 第 3A 階段：球球模型與動作的自動檢查
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { applyPose, createBallAnimator, footDrop, hopsPerSecond, MOTION, staticPose } from '../src/characters/ballAnimator.js';
import { BALL_RADIUS, FACE, HEADBAND, LIMITS, PALETTE, SEAMS } from '../src/characters/ballDesign.js';
import { createBallModel } from '../src/characters/ballModel.js';
import {
  FACE_EXTENT_DEG,
  faceFrame,
  paintBallTextures,
  seamDistance,
  texelDirection,
  visitFaceShapes,
} from '../src/characters/ballTexture.js';
import { CHARACTER_RADIUS } from '../src/scene/layout.js';

const R = BALL_RADIUS;
const SMALL = { width: 256, height: 128 };
const rad = (deg) => (deg * Math.PI) / 180;

function hexToRgb(hex) {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** 臉部平面座標 → 球面方向（toFacePlane 的反函式）。 */
function faceDirection(x, y) {
  const { forward: f, right: r, up: u } = faceFrame();
  const a = Math.tan(x / R);
  const b = Math.tan(y / R);
  const d = [f[0] + r[0] * a + u[0] * b, f[1] + r[1] * a + u[1] * b, f[2] + r[2] * a + u[2] * b];
  const len = Math.hypot(...d);
  return d.map((v) => v / len);
}

function texelOf([dx, dy, dz], width, height) {
  let phi = Math.atan2(dz, -dx);
  if (phi < 0) phi += 2 * Math.PI;
  const theta = Math.acos(dy);
  return {
    i: Math.min(width - 1, Math.floor((phi / (2 * Math.PI)) * width)),
    j: Math.min(height - 1, Math.floor((1 - theta / Math.PI) * height)),
  };
}

function inkAt(x, y) {
  let inside = false;
  visitFaceShapes(x, y, 'open', (kind, sd) => {
    if (sd < 0) inside = true;
  });
  return inside;
}

/** 模型所有網格（不含地面影子）的世界座標頂點範圍。 */
function extents(model) {
  model.root.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  let horizontal = 0;
  let minY = Infinity;
  let maxY = -Infinity;
  model.root.traverse((object) => {
    if (!object.isMesh || object === model.blob) return;
    const pos = object.geometry.attributes.position;
    for (let i = 0; i < pos.count; i += 1) {
      v.fromBufferAttribute(pos, i).applyMatrix4(object.matrixWorld);
      horizontal = Math.max(horizontal, Math.hypot(v.x, v.z));
      minY = Math.min(minY, v.y);
      maxY = Math.max(maxY, v.y);
    }
  });
  return { horizontal, minY, maxY };
}

test('貼圖座標和 THREE.SphereGeometry 的 UV 一致', () => {
  const sphere = new THREE.SphereGeometry(R, 40, 28);
  const pos = sphere.attributes.position;
  const uv = sphere.attributes.uv;
  const W = 1024;
  const H = 512;
  for (let k = 41; k < pos.count - 41; k += 37) {
    const d = new THREE.Vector3().fromBufferAttribute(pos, k).normalize();
    const u = uv.getX(k);
    const v = uv.getY(k);
    const [x, y, z] = texelDirection(u * W - 0.5, v * H - 0.5, W, H);
    assert.ok(Math.hypot(x - d.x, y - d.y, z - d.z) < 1e-6, `頂點 ${k} 的方向和貼圖座標不一致`);
  }
});

test('五官畫在球的正面（+z），眼睛是深色、背面是球皮', () => {
  const tex = paintBallTextures(SMALL);
  const ink = hexToRgb(PALETTE.ink);
  const body = hexToRgb(PALETTE.body);
  const pixel = (d) => {
    const { i, j } = texelOf(d, tex.width, tex.height);
    const k = (j * tex.width + i) * 4;
    return [tex.open[k], tex.open[k + 1], tex.open[k + 2]];
  };
  const close = (a, b, tol) => a.every((value, index) => Math.abs(value - b[index]) <= tol);
  const eye = faceDirection(FACE.eyes.offsetX, FACE.eyes.y - 0.02);
  assert.ok(eye[2] > 0.9, '眼睛應在正面');
  assert.ok(close(pixel(eye), ink, 40), `眼睛位置應為深色，實際 ${pixel(eye)}`);
  const back = [0.2, 0.05, -0.97];
  assert.ok(seamDistance(back.map((v) => v / Math.hypot(...back))) > 0.03);
  assert.ok(close(pixel(back.map((v) => v / Math.hypot(...back))), body, 45), '背面應為球皮顏色');
  // 閉眼貼圖：同一位置不再是深色瞳孔
  const { i, j } = texelOf(faceDirection(FACE.eyes.offsetX, FACE.eyes.y - 0.02), tex.width, tex.height);
  const k = (j * tex.width + i) * 4;
  assert.ok(!close([tex.closed[k], tex.closed[k + 1], tex.closed[k + 2]], ink, 40), '閉眼時眼睛中央不應是深色');
});

test('球線不會切過五官，五官都在臉部範圍內', () => {
  const margin = 0.01; // 球線與五官至少保持 1 cm
  const step = 0.004;
  const extent = R * rad(FACE_EXTENT_DEG + 6);
  const forward = faceFrame().forward;
  let featureSamples = 0;
  for (let x = -extent; x <= extent; x += step) {
    for (let y = -extent; y <= extent; y += step) {
      if (!inkAt(x, y)) continue;
      const d = faceDirection(x, y);
      const angle = Math.acos(d[0] * forward[0] + d[1] * forward[1] + d[2] * forward[2]) * (180 / Math.PI);
      assert.ok(angle < FACE_EXTENT_DEG, `五官超出臉部範圍：(${x.toFixed(3)}, ${y.toFixed(3)}) 在 ${angle.toFixed(1)}°`);
      featureSamples += 1;
      const gap = seamDistance(faceDirection(x, y)) - SEAMS.halfWidth;
      assert.ok(gap > margin, `球線離五官太近：(${x.toFixed(3)}, ${y.toFixed(3)}) 只差 ${gap.toFixed(3)} m`);
    }
  }
  assert.ok(featureSamples > 100, '應取樣到五官');
});

test('頭帶在眉毛上方，不遮住五官', () => {
  const model = createBallModel({ textureSize: SMALL });
  // 眉毛最高點（臉部平面 y）→ 緯度
  let browTop = -Infinity;
  for (let x = -0.2; x <= 0.2; x += 0.002) {
    for (let y = 0.08; y <= 0.25; y += 0.001) {
      let brow = false;
      visitFaceShapes(x, y, 'open', (kind, sd) => {
        if (kind === 'ink' && sd < 0 && y > FACE.eyes.y + FACE.eyes.ry) brow = true;
      });
      if (brow) browTop = Math.max(browTop, y);
    }
  }
  const browLat = FACE.latitude + (browTop / R) * (180 / Math.PI);
  const pos = model.headband.geometry.attributes.position;
  let bandLow = Infinity;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (z <= 0 || Math.abs(Math.atan2(x, z)) > rad(35)) continue;
    bandLow = Math.min(bandLow, (Math.atan2(y, Math.hypot(x, z)) * 180) / Math.PI);
  }
  assert.ok(bandLow > browLat + 0.5, `頭帶下緣（${bandLow.toFixed(1)}°）應高於眉毛（${browLat.toFixed(1)}°）`);
  assert.ok(HEADBAND.thickness <= 0.03, '頭帶厚度應保持在 3 cm 以內');
  model.dispose();
});

test('模型規格：身高約 1.05 m、繪製次數與三角形在預算內', () => {
  const model = createBallModel({ textureSize: SMALL });
  applyPose(model, staticPose('idle'));
  const { minY, maxY } = extents(model);
  assert.ok(Math.abs(minY) < 0.002, `鞋底應貼地，實際 ${minY.toFixed(3)}`);
  assert.ok(maxY >= LIMITS.height.min && maxY <= LIMITS.height.max, `身高 ${maxY.toFixed(3)} m 超出範圍`);
  const stats = model.stats();
  assert.ok(stats.meshes <= LIMITS.maxMeshes, `網格 ${stats.meshes} 個`);
  assert.ok(stats.triangles <= LIMITS.maxTriangles, `三角形 ${stats.triangles}`);
  assert.equal(LIMITS.collisionRadius, CHARACTER_RADIUS, '碰撞半徑應與 layout.js 一致');
  let castShadow = false;
  model.root.traverse((object) => {
    if (object.isMesh && object.castShadow) castShadow = true;
  });
  assert.equal(castShadow, false, '球球不畫進靜態陰影貼圖');
  model.dispose();
});

test('任何姿勢與走路動畫中，頭帶、手腳和鞋子都不明顯超出碰撞半徑，也不插進地板', () => {
  const model = createBallModel({ textureSize: SMALL });
  const limit = CHARACTER_RADIUS + LIMITS.horizontalTolerance;
  for (const name of ['idle', 'inhale', 'air', 'land', 'rebound']) {
    applyPose(model, staticPose(name));
    const { horizontal, minY } = extents(model);
    assert.ok(horizontal <= limit, `${name} 姿勢水平範圍 ${horizontal.toFixed(3)} m`);
    assert.ok(minY > -0.002, `${name} 姿勢鞋子插進地板 ${minY.toFixed(3)} m`);
  }
  for (const fps of [60, 15]) {
    const animator = createBallAnimator();
    for (let f = 0; f < fps * 4; f += 1) {
      const t = f / fps;
      applyPose(model, animator.update(1 / fps, { speed: t < 2.5 ? MOTION.walkSpeed : 0 }));
      if (f % (fps >= 60 ? 2 : 1)) continue;
      const { horizontal, minY } = extents(model);
      assert.ok(horizontal <= limit, `${fps} FPS 第 ${f} 格水平範圍 ${horizontal.toFixed(3)} m`);
      assert.ok(minY > -0.002, `${fps} FPS 第 ${f} 格鞋子插進地板 ${minY.toFixed(3)} m`);
    }
  }
  model.dispose();
});

function sample(animator, seconds, speed, dt = 1 / 240) {
  const out = [];
  for (let t = 0; t < seconds; t += dt) {
    const pose = animator.update(dt, { speed });
    out.push({ t: animator.state.time, mode: animator.state.mode, hop: animator.state.hop, ...pose, legs: [...pose.legs] });
  }
  return out;
}

test('待機：像呼吸一樣緩慢起伏，週期約 2.4 秒', () => {
  const frames = sample(createBallAnimator(), 4.8, 0);
  const sy = frames.map((f) => f.sy);
  assert.ok(Math.max(...sy) <= 1 + MOTION.breathAmount + 1e-6);
  assert.ok(Math.min(...sy) >= 1 - MOTION.breathAmount - 1e-6);
  assert.ok(Math.max(...sy) - Math.min(...sy) > MOTION.breathAmount * 1.8, '呼吸幅度應看得出來');
  const peaks = frames.filter((f, i) => i > 0 && i < frames.length - 1 && f.sy > frames[i - 1].sy && f.sy >= frames[i + 1].sy);
  assert.equal(peaks.length, 2, '4.8 秒內應有 2 次吸氣高點');
  assert.ok(frames.every((f) => f.lift === 0), '待機時不離地');
});

test('走路：像運球一樣彈跳，落地壓扁，雙腳交替', () => {
  const animator = createBallAnimator();
  const frames = sample(animator, 2, MOTION.walkSpeed);
  const hops = Math.floor(animator.state.hop);
  assert.ok(Math.abs(hops - 2 * MOTION.hopsPerSecondAtFullSpeed) <= 1, `2 秒彈跳 ${hops} 次`);
  assert.ok(hopsPerSecond(1) < hopsPerSecond(MOTION.walkSpeed), '走得慢時彈跳也較慢');
  const maxLift = Math.max(...frames.map((f) => f.lift));
  assert.ok(maxLift > 0.1 && maxLift <= MOTION.hopHeight + 0.01, `彈跳高度 ${maxLift.toFixed(3)} m`);
  const minSy = Math.min(...frames.map((f) => f.sy));
  assert.ok(Math.abs(minSy - (1 - MOTION.landSquash)) < 0.01, `落地壓扁到 ${minSy.toFixed(3)}`);
  // 每次彈跳換另一隻腳在前；貼地時腳回到正下方
  const leadSigns = new Map();
  for (const f of frames) {
    const n = Math.floor(f.hop);
    const p = f.hop - n;
    if (p < MOTION.contactShare) assert.ok(Math.abs(f.legs[0]) < 1e-9, '貼地時腳應在正下方');
    if (Math.abs(p - 0.58) < 0.02) leadSigns.set(n, Math.sign(f.legs[0]));
    assert.ok(f.lift >= footDrop(f.legs[0]) - 1e-9 && f.lift >= footDrop(f.legs[1]) - 1e-9, '擺腳時身體要抬高，鞋子才不會插進地板');
  }
  const signs = [...leadSigns.values()];
  for (let i = 1; i < signs.length; i += 1) assert.notEqual(signs[i], signs[i - 1], '雙腳應交替');
});

test('停下：先落地，再壓扁回彈，0.5 秒內穩定回到待機', () => {
  const animator = createBallAnimator();
  sample(animator, 1.03, MOTION.walkSpeed);
  const after = sample(animator, 1.2, 0);
  const landed = after.findIndex((f) => f.lift < 0.01);
  assert.ok(landed >= 0 && after[landed].t - after[0].t < 0.15, '停下後應很快落地');
  const settle = after.slice(landed);
  const minSy = Math.min(...settle.slice(0, 40).map((f) => f.sy));
  assert.ok(minSy < 0.95, `停下時應先壓扁，實際最低 ${minSy.toFixed(3)}`);
  const overshoot = Math.max(...settle.slice(0, 120).map((f) => f.sy));
  assert.ok(overshoot > 1.03, `應回彈超過原狀，實際最高 ${overshoot.toFixed(3)}`);
  const half = settle.find((f) => f.t - settle[0].t >= 0.5);
  assert.ok(Math.abs(half.sy - 1) <= MOTION.breathAmount + 0.012, `0.5 秒後應接近原狀，實際 ${half.sy.toFixed(3)}`);
  assert.equal(after.at(-1).mode, 'idle');
  assert.ok(after.at(-1).legs.every((a) => Math.abs(a) < 0.01), '停下後雙腳回到原位');
});

test('減少動態效果：不呼吸、不壓扁，彈跳降低', () => {
  const idle = sample(createBallAnimator({ reducedMotion: true }), 3, 0);
  assert.ok(idle.every((f) => Math.abs(f.sy - 1) < 1e-9), '待機不呼吸');
  const animator = createBallAnimator({ reducedMotion: true });
  const walk = sample(animator, 2, MOTION.walkSpeed);
  assert.ok(walk.every((f) => Math.abs(f.sy - 1) < 1e-9), '走路不壓扁、不拉長');
  const maxLift = Math.max(...walk.map((f) => Math.max(0, f.lift - Math.max(footDrop(f.legs[0]), footDrop(f.legs[1])))));
  assert.ok(maxLift <= MOTION.hopHeight * 0.3 + 1e-6, `彈跳高度 ${maxLift.toFixed(3)} m`);
  const stop = sample(animator, 1, 0);
  assert.ok(stop.every((f) => Math.abs(f.sy - 1) < 1e-9), '停下不回彈');
});

test('眨眼：間隔 3–6 秒、每次約 0.12 秒，結果固定；每格重用同一個姿勢物件', () => {
  const runs = [createBallAnimator(), createBallAnimator()].map((a) => {
    const blinks = [];
    let last = false;
    let first = null;
    for (let i = 0; i < 20 * 120; i += 1) {
      const pose = a.update(1 / 120, { speed: 0 });
      first ??= pose;
      assert.equal(pose, first, '不應每格產生新的姿勢物件');
      if (pose.blink && !last) blinks.push({ start: a.state.time, end: null });
      if (!pose.blink && last) blinks.at(-1).end = a.state.time;
      last = pose.blink;
    }
    return blinks;
  });
  assert.deepEqual(runs[0], runs[1], '同樣的輸入應得到同樣的眨眼時間');
  const blinks = runs[0];
  assert.ok(blinks.length >= 3, `20 秒內眨眼 ${blinks.length} 次`);
  assert.ok(blinks[0].start >= MOTION.blink.minGap && blinks[0].start <= MOTION.blink.maxGap + 0.01);
  for (let i = 1; i < blinks.length; i += 1) {
    const gap = blinks[i].start - blinks[i - 1].end;
    assert.ok(gap >= MOTION.blink.minGap - 0.01 && gap <= MOTION.blink.maxGap + 0.01, `眨眼間隔 ${gap.toFixed(2)} 秒`);
  }
  for (const b of blinks.filter((x) => x.end)) assert.ok(Math.abs(b.end - b.start - MOTION.blink.duration) < 0.02);
});

test('貼圖產生結果固定', () => {
  const a = paintBallTextures(SMALL);
  const b = paintBallTextures(SMALL);
  assert.deepEqual(a.open, b.open);
  assert.deepEqual(a.closed, b.closed);
});

test('等角鏡頭從上往下看時，看不到頭帶背面（不會像游泳圈或光環）', () => {
  const model = createBallModel({ textureSize: SMALL });
  const pos = model.headband.geometry.attributes.position;
  const e = Math.asin(1 / Math.sqrt(3)); // 等角鏡頭俯角 35.26°
  const p = new THREE.Vector3();
  const tilt = new THREE.Matrix4();
  // 待機後仰、直立與走路前傾三種姿勢；鏡頭從正面、斜前方與側面看
  for (const lean of [MOTION.idleLean, 0, MOTION.lean]) {
    tilt.makeRotationX(lean);
    for (const yawDeg of [0, 45, 90]) {
      const yaw = rad(yawDeg);
      const view = new THREE.Vector3(Math.sin(yaw) * Math.cos(e), Math.sin(e), Math.cos(yaw) * Math.cos(e));
      let backVisible = 0;
      for (let i = 0; i < pos.count; i += 1) {
        p.fromBufferAttribute(pos, i).applyMatrix4(tilt);
        // 只看離鏡頭最遠的一段頭帶（最遠點左右約 35° 內）；側面繞過去的部分本來就該看得到
        const far = -(p.x * view.x + p.z * view.z) / Math.hypot(view.x, view.z);
        if (far < R * 0.72) continue;
        // 光線從頂點射向鏡頭：若往球心方向前進（b < 0），看它離球心最近的距離。
        // 比球面高不到 3 mm（手機 8 m 鏡頭下約 0.15 px）只是擦邊，不算看得到。
        const b = p.dot(view);
        const clearance = b >= 0 ? Infinity : Math.sqrt(p.lengthSq() - b * b) - R;
        if (clearance > 0.003) backVisible += 1;
      }
      assert.equal(backVisible, 0, `前傾 ${lean.toFixed(2)}、鏡頭 ${yawDeg}° 時看得到頭帶背面 ${backVisible} 個頂點`);
    }
  }
  assert.ok(HEADBAND.thickness <= 0.012, '頭帶要貼著球面');
  model.dispose();
});
