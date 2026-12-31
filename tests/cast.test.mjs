// 第 4A 階段：六位主要角色與三位賽程部工作人員的模型、貼圖與動作檢查
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import { applyCastPose, clipPeriod, createCastAnimator, sampleClip } from '../src/characters/castAnimator.js';
import {
  basePose,
  BUDGET,
  CAST_ROLES,
  castKind,
  CH,
  CHANNELS,
  LEFT,
  MASCOTS,
  RIGHT,
  STAFF,
  STAFF_ROLES,
} from '../src/characters/castDesign.js';
import { createCastModel } from '../src/characters/castModel.js';
import { mascotTones, paintCastTexture, rgbToHsl, WHITE_CAP_DEG } from '../src/characters/castTexture.js';
import { ARM } from '../src/characters/ballDesign.js';
import { createBallModel } from '../src/characters/ballModel.js';
import { paintBallTextures, paintBlobShadow, paintHeadbandTexture } from '../src/characters/ballTexture.js';
import { DEPARTMENT_IDS } from '../src/data/validateCompany.js';

const company = JSON.parse(readFileSync(new URL('../public/company.json', import.meta.url), 'utf8'));
const COLOR = Object.fromEntries(company.departments.map((d) => [d.id, d.color]));
const colorOf = (role) => (role === 'manager' ? undefined : COLOR[STAFF_ROLES.includes(role) ? 'schedule' : role]);
const SMALL = { width: 256, height: 128 };
const build = (role, options = {}) => createCastModel(role, { color: colorOf(role), textureSize: SMALL, ...options });
const hash = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 16);

/** 蒙皮後的頂點範圍（套完姿勢後的實際位置）。 */
function skinnedExtent(model) {
  model.root.updateMatrixWorld(true);
  const pos = model.mesh.geometry.attributes.position;
  const v = new THREE.Vector3();
  const box = new THREE.Box3();
  let radius = 0;
  for (let i = 0; i < pos.count; i += 1) {
    model.mesh.getVertexPosition(i, v);
    v.applyMatrix4(model.mesh.matrixWorld);
    box.expandByPoint(v);
    radius = Math.max(radius, Math.hypot(v.x, v.z));
  }
  return { minY: box.min.y, maxY: box.max.y, radius };
}

test('角色清單：總管＋五位部門長（部門 ID 與資料契約一致）＋三位賽程部工作人員', () => {
  assert.deepEqual(CAST_ROLES, ['manager', ...DEPARTMENT_IDS, 'staff-a', 'staff-b', 'staff-c']);
  assert.deepEqual(Object.keys(MASCOTS).sort(), ['manager', ...DEPARTMENT_IDS].sort());
  assert.deepEqual(Object.keys(STAFF).sort(), [...STAFF_ROLES].sort());
  for (const role of CAST_ROLES) {
    assert.equal(castKind(role), STAFF_ROLES.includes(role) ? 'staff' : 'mascot');
    assert.equal(basePose(role).length, CHANNELS.length, role);
    assert.ok(clipPeriod(role) >= 6, `${role} 的動作循環太短`);
  }
});

test('程式裡沒有寫死公司名稱：部門名、部門長、總管名稱只能來自 company.json', () => {
  const names = [company.company.manager, company.company.owner, ...company.departments.flatMap((d) => [d.name, d.leader])].filter(Boolean);
  const files = ['castDesign.js', 'castModel.js', 'castTexture.js', 'castAnimator.js'].map((f) => `../src/characters/${f}`);
  files.push('../dev/castPreview.js');
  for (const file of files) {
    const source = readFileSync(new URL(file, import.meta.url), 'utf8');
    for (const name of names) assert.ok(!source.includes(name), `${file} 寫死了「${name}」`);
  }
});

test('球球（已定案）沒有被改動：貼圖、幾何與數量和第 4 階段開始前完全相同', () => {
  const t = paintBallTextures();
  assert.equal(hash(t.open), 'd1575e5a88639f4b');
  assert.equal(hash(t.closed), '9b6acc15cf6a7691');
  assert.equal(hash(paintHeadbandTexture().pixels), '4603ddda55c679bb');
  assert.equal(hash(paintBlobShadow(64)), 'acc27168cb50c6a5');
  const ball = createBallModel({ textureSize: SMALL });
  assert.deepEqual(ball.stats(), { meshes: 7, triangles: 7890 });
  const geometry = {};
  ball.root.traverse((o) => {
    if (o.isMesh) geometry[o.name] = hash(Buffer.from(o.geometry.attributes.position.array.buffer));
  });
  assert.deepEqual(geometry, {
    'ball-body': 'eb717cbc4d80bbff',
    'ball-headband': '93d7797c7c108bb1',
    'ball-arm-left': '72c4b0a1e3fdc5f1',
    'ball-arm-right': 'c4eac363e1acc507',
    'ball-leg-left': '4423ca65e14a4d94',
    'ball-leg-right': '4423ca65e14a4d94',
    'ball-shadow': '3e2755b8458934a1',
  });
});

test('部門色：由呼叫端傳入（company.json），部門長與工作人員沒有顏色就拒絕建立', () => {
  for (const role of [...DEPARTMENT_IDS, ...STAFF_ROLES]) assert.throws(() => createCastModel(role, { textureSize: SMALL }), /部門色/, role);
  assert.doesNotThrow(() => build('manager').dispose());
  // 換顏色只換球身色調，貼圖跟著變
  const a = paintCastTexture({ ...textureSpec('data', '#2563EB') });
  const b = paintCastTexture({ ...textureSpec('data', '#16A34A') });
  assert.notEqual(hash(a), hash(b));
});

function textureSpec(role, color) {
  const d = MASCOTS[role];
  const tones = mascotTones(color);
  return { width: 128, height: 64, radius: d.body.radius, kind: 'mascot', body: tones.body, seam: tones.seam, grain: tones.grain, face: d.face.open };
}

test('球身色調收斂：飽和度與亮度限制在有質感的範圍，避免過度鮮豔或廉價塑膠感，色相不變', () => {
  const samples = ['#ff0000', '#00ff00', '#0000ff', '#ffff00', '#ffffff', '#000000', '#808080', ...Object.values(COLOR)];
  for (const hex of samples) {
    const tones = mascotTones(hex);
    const [h, s, l] = rgbToHsl(hexRgb(tones.body));
    assert.ok(s >= 0.17 && s <= 0.61, `${hex} → 飽和度 ${s.toFixed(2)}`);
    assert.ok(l >= 0.39 && l <= 0.55, `${hex} → 亮度 ${l.toFixed(2)}`);
    const [h0, s0] = rgbToHsl(hexRgb(hex));
    // rgbToHsl 的色相以「度」表示
    if (s0 > 0.3) assert.ok(Math.min(Math.abs(h - h0), 360 - Math.abs(h - h0)) < 2, `${hex} 色相跑掉`);
    // 接縫比球身暗，手腳比球身暗一點
    assert.ok(rgbToHsl(hexRgb(tones.seam))[2] < l);
    assert.ok(rgbToHsl(hexRgb(tones.limb))[2] < l);
  }
});

function hexRgb(hex) {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

test('貼圖：南極白色區給衣服用（純白），臉部有深色線條與亮點', () => {
  // 第 4B 階段起工作人員正式貼圖縮小為 256×128（每位 0.33 MB），眼睛亮點每眼剩 1 個像素；
  // 512×256 仍要符合 4A 的設計（每眼數個像素）。
  const cases = [
    ['manager', undefined, 4],
    ['video', undefined, 4],
    ['staff-b', { width: 512, height: 256 }, 4],
    ['staff-a', undefined, 2],
    ['staff-b', undefined, 2],
    ['staff-c', undefined, 2],
  ];
  for (const [role, textureSize, minSparkle] of cases) {
    const model = createCastModel(role, { color: colorOf(role), textureSize });
    const { image } = model.textures.open;
    const { width, height, data } = image;
    // 最下面一列（緯度 −90°）到白色區邊界都是白色
    const capRows = Math.floor(((90 + WHITE_CAP_DEG) / 180) * height) - 1;
    for (let y = 0; y < capRows; y += 1) {
      for (let x = 0; x < width; x += 7) {
        // DataTexture 的第 0 列在 v = 0（南極）
        const j = (y * width + x) * 4;
        assert.deepEqual([data[j], data[j + 1], data[j + 2]], [255, 255, 255], `${role} 白色區 (${x},${y})`);
      }
    }
    let ink = 0;
    let sparkle = 0;
    for (let i = 0; i < data.length; i += 4) {
      const lum = data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11;
      if (lum < 60) ink += 1;
      if (lum > 240 && i > width * capRows * 4 * 2) sparkle += 1;
    }
    assert.ok(ink > 20, `${role} 臉上沒有深色線條`);
    assert.ok(sparkle >= minSparkle, `${role} 眼睛沒有亮點（${width}×${height}：${sparkle}）`);
    model.dispose();
  }
});

test('效能預算：每位角色 1 個蒙皮網格＋1 個影子；三角形與貼圖在預算內', () => {
  let total = 0;
  for (const role of CAST_ROLES) {
    const model = createCastModel(role, { color: colorOf(role) });
    const stats = model.stats();
    const budget = castKind(role) === 'staff' ? BUDGET.staff : BUDGET.mascot;
    assert.equal(stats.meshes, 2, role);
    assert.ok(stats.meshes <= budget.drawCalls, role);
    assert.ok(stats.triangles <= budget.triangles, `${role} 三角形 ${stats.triangles} > ${budget.triangles}`);
    assert.ok(stats.textureMB <= budget.textureMB, `${role} 貼圖 ${stats.textureMB} MB`);
    assert.ok(model.mesh.isSkinnedMesh, role);
    total += stats.triangles;
    model.dispose();
  }
  assert.ok(total <= 52000, `九位角色合計 ${total} 個三角形`);
});

test('站姿腳踩在地上、不穿地；坐姿坐在椅面（0.54 m）上；身高與占地合理', () => {
  for (const role of CAST_ROLES) {
    const model = build(role);
    model.applyPose(basePose(role));
    const e = skinnedExtent(model);
    const seated = basePose(role)[CH.thighRx] < -1;
    if (seated) {
      assert.ok(e.minY > 0.1, `${role} 坐姿的腳不應碰到地面以下`);
    } else {
      assert.ok(Math.abs(e.minY) < 0.006, `${role} 鞋底 y = ${e.minY.toFixed(3)}`);
    }
    if (castKind(role) === 'mascot') assert.ok(e.maxY > 0.95 && e.maxY < 1.3, `${role} 身高 ${e.maxY.toFixed(2)}`);
    else assert.ok(e.maxY > 1.2 && e.maxY < 1.5, `${role} 身高 ${e.maxY.toFixed(2)}`);
    // 含道具的最大水平半徑（畫筆、自拍棒、調色盤會伸出去，最大約 0.67 m）；第 4B 階段的碰撞半徑另外以身體為準
    assert.ok(e.radius < 0.7, `${role} 水平半徑 ${e.radius.toFixed(2)}`);
    model.dispose();
  }
  // 工作人員站姿（全部通道 0）也踩在地上
  for (const role of STAFF_ROLES) {
    const model = build(role);
    model.applyPose(new Float32Array(CHANNELS.length));
    assert.ok(Math.abs(skinnedExtent(model).minY) < 0.006, role);
    model.dispose();
  }
  // 坐姿：大腿底部在椅面上，不陷進坐墊超過 2 公分
  for (const role of ['staff-a', 'staff-b']) {
    const model = build(role);
    model.applyPose(basePose(role));
    model.root.updateMatrixWorld(true);
    const bones = model.mesh.skeleton.bones;
    const thighs = [bones.indexOf(model.bones.thighR), bones.indexOf(model.bones.thighL)];
    const pos = model.mesh.geometry.attributes.position;
    const si = model.mesh.geometry.attributes.skinIndex;
    const v = new THREE.Vector3();
    let low = Infinity;
    for (let i = 0; i < pos.count; i += 1) {
      if (!thighs.includes(si.getX(i))) continue;
      model.mesh.getVertexPosition(i, v);
      low = Math.min(low, v.applyMatrix4(model.mesh.matrixWorld).y);
    }
    assert.ok(low > 0.52 && low < 0.58, `${role} 大腿底部 ${low.toFixed(3)}`);
    model.dispose();
  }
});

test('球族的短手在所有動作（含揮手）中都留在球身外面，不會陷進去看不見', () => {
  for (const role of Object.keys(MASCOTS)) {
    const d = MASCOTS[role];
    const model = build(role);
    const R = d.body.radius;
    const [sx, sy, sz] = d.body.scale;
    const handOf = (side) => {
      const rest = new THREE.Vector3(side * ARM.hand.x, ARM.hand.y, ARM.hand.z);
      return rest.clone().normalize().multiplyScalar(rest.length() + (d.arms.length - ARM.length));
    };
    const hands = { R: handOf(RIGHT), L: handOf(LEFT) };
    const inv = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const check = (pose, when) => {
      model.applyPose(pose);
      model.root.updateMatrixWorld(true);
      inv.copy(model.bones.body.matrixWorld).invert();
      for (const side of ['R', 'L']) {
        p.copy(hands[side]);
        model.bones[`arm${side}`].localToWorld(p).applyMatrix4(inv);
        const q = Math.hypot(p.x / (R * sx), p.y / (R * sy), p.z / (R * sz));
        assert.ok(q > 0.97, `${role} ${side} 手在 ${when} 陷進球身（${q.toFixed(3)}）`);
      }
    };
    for (let t = 0; t < clipPeriod(role); t += 0.1) check(sampleClip(role, t), `${t.toFixed(1)} 秒`);
    const animator = createCastAnimator(role);
    animator.update(0.3);
    animator.wave();
    for (let t = 0; t < 2.3; t += 0.05) check(animator.update(0.05), `揮手 ${t.toFixed(2)} 秒`);
    model.dispose();
  }
});

test('動作可重現：同角色、同起點、同種子得到完全相同的姿勢與眨眼；循環首尾相接', () => {
  for (const role of CAST_ROLES) {
    const a = createCastAnimator(role, { phase: 1.3, seed: 4 });
    const b = createCastAnimator(role, { phase: 1.3, seed: 4 });
    const ref = a.pose;
    for (let i = 0; i < 400; i += 1) {
      const pa = a.update(1 / 30);
      const pb = b.update(1 / 30);
      assert.equal(pa, ref, `${role} 每格要重用同一個姿勢陣列`);
      assert.deepEqual(Array.from(pa), Array.from(pb));
      assert.equal(a.state.blink, b.state.blink);
      for (const value of pa) assert.ok(Number.isFinite(value), role);
    }
    const period = clipPeriod(role);
    const start = sampleClip(role, 0);
    const end = sampleClip(role, period - 1e-6);
    for (let k = 0; k < start.length; k += 1) assert.ok(Math.abs(start[k] - end[k]) < 0.02, `${role} 通道 ${CHANNELS[k]} 首尾不相接`);
  }
});

test('眨眼：3–6 秒眨一次、每次 0.12 秒；休息（rest）或減少動態效果時不眨眼', () => {
  const a = createCastAnimator('data', { seed: 2 });
  let blinks = 0;
  let last = false;
  for (let i = 0; i < 60 * 60; i += 1) {
    a.update(1 / 60);
    if (a.state.blink && !last) blinks += 1;
    last = a.state.blink;
  }
  assert.ok(blinks >= 9 && blinks <= 21, `一分鐘眨眼 ${blinks} 次`);
  const resting = createCastAnimator('data', { seed: 2 });
  const reduced = createCastAnimator('data', { seed: 2, reducedMotion: true });
  for (let i = 0; i < 60 * 20; i += 1) {
    resting.update(1 / 60, { rest: 1 });
    reduced.update(1 / 60);
    assert.equal(resting.state.blink, false);
    assert.equal(reduced.state.blink, false);
  }
});

test('減少動態效果與完全休息：維持基本姿勢不動，畫面可以停止重畫', () => {
  for (const role of CAST_ROLES) {
    const base = Array.from(basePose(role));
    const reduced = createCastAnimator(role, { reducedMotion: true });
    const resting = createCastAnimator(role);
    for (let i = 0; i < 90; i += 1) {
      assert.deepEqual(Array.from(reduced.update(1 / 30)), base, role);
      const pose = resting.update(1 / 30, { rest: 1 });
      for (let k = 0; k < base.length; k += 1) assert.ok(Math.abs(pose[k] - base[k]) < 1e-6, `${role} ${CHANNELS[k]}`);
    }
  }
});

test('揮手：只在呼叫時觸發一次、約 2.2 秒結束；社群部用沒拿自拍棒的左手', () => {
  const social = createCastAnimator('social');
  social.update(0.1);
  const before = social.pose[CH.armLz];
  social.wave();
  assert.ok(social.waving);
  social.update(0.6);
  assert.ok(Math.abs(social.pose[CH.armLz] - before) > 0.4, '左手要舉起來');
  for (let i = 0; i < 30; i += 1) social.update(0.1);
  assert.equal(social.waving, false);
  const staff = createCastAnimator('staff-c');
  staff.update(0.1);
  staff.wave();
  staff.update(0.6);
  assert.ok(staff.pose[CH.armRz] < -1.5, '工作人員右手往外上舉');
});

test('模型套姿勢與眨眼：applyCastPose 換閉眼貼圖、資源可以釋放', () => {
  const model = build('video');
  const animator = createCastAnimator('video', { seed: 1 });
  let sawClosed = false;
  for (let i = 0; i < 60 * 8; i += 1) {
    animator.update(1 / 60);
    applyCastPose(model, animator);
    if (model.mesh.material.map === model.textures.closed) sawClosed = true;
  }
  assert.ok(sawClosed, '8 秒內至少眨一次眼');
  assert.doesNotThrow(() => model.dispose());
});

test('工作人員揮手：手在手機畫面上要看得出來（持續階段擺動 ≥ 0.55 m）、不穿進頭（減少動態不揮手由 npc.test 的 cast.wave→static 涵蓋）', () => {
  for (const role of ['staff-a', 'staff-b', 'staff-c']) {
    const model = createCastModel(role, { color: '#27AE60' });
    const animator = createCastAnimator(role);
    animator.update(0.1);
    animator.wave();
    const pts = [];
    let nearest = Infinity;
    for (let i = 0; i < 132; i += 1) {
      animator.update(1 / 60);
      applyCastPose(model, animator);
      model.root.updateMatrixWorld(true);
      const hand = new THREE.Vector3(0, -0.25, 0);
      model.bones.foreR.localToWorld(hand);
      const head = new THREE.Vector3();
      model.bones.head.localToWorld(head);
      nearest = Math.min(nearest, hand.distanceTo(head));
      if (animator.state.waveTime > 0.45 && animator.state.waveTime < 1.75) pts.push(hand);
    }
    const ext = (k) => Math.max(...pts.map((p) => p[k])) - Math.min(...pts.map((p) => p[k]));
    const sweep = Math.hypot(ext('x'), ext('y'));
    assert.ok(sweep >= 0.55, `${role} 揮手擺動 ${sweep.toFixed(2)} m（修正前約 0.43 m，修正後約 0.58 m）`);
    assert.ok(nearest >= 0.3, `${role} 手離頭中心 ${nearest.toFixed(2)} m`);
    model.dispose();
  }
});
