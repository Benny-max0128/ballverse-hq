// 第 4 階段角色模型：五位部門長、總管（球族）與schedule 部門三位工作人員（Q 版人形）。
// 全部用 Three.js 幾何體組裝，不使用外部模型或外部材質。
//
// 每個角色只有一個蒙皮網格（SkinnedMesh）＋一片地面影子：
// - 球身或頭部用自己的貼圖（五官畫在上面）；衣服、配件、道具用頂點色，UV 指到貼圖南極的白色區域，
//   所以同一個材質就能畫完整個角色（一次繪製）。
// - 每個零件只跟著一根骨頭動（剛體蒙皮），手肘、膝蓋、道具的活動部位都是骨頭。
// - 零件先在「基本姿勢」下組好（例如坐姿、拿著道具的手），再綁定骨架；動作只改骨頭角度。
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ARM, LEG, SHOE } from './ballDesign.js';
import { dataTexture } from './ballModel.js';
import { paintBlobShadow } from './ballTexture.js';
import {
  BASE_POSES,
  CH,
  castKind,
  COMMON,
  LEFT,
  MASCOT_BASE,
  MASCOTS,
  RIGHT,
  STAFF,
  STAFF_BODY,
  STAFF_COMMON,
} from './castDesign.js';
import { mascotTones, paintCastTexture, shadeOf, WHITE_UV } from './castTexture.js';

const DEG = Math.PI / 180;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// ---------- 細緻度（遠距離簡化模型） ----------

/**
 * 建模細緻度：1 = 近距離完整模型；小於 1 = 遠距離簡化模型（總覽時用）：
 * 分段數乘上這個比例（保留下限），並省略很小的零件（鈕扣、鞋帶、縫線等，遠看看不到）。
 * 建模是同步執行的，只在 createCastModel 裡暫時改變。
 */
let detail = 1;
export const FAR_DETAIL = 0.4;
/** 遠距離模型省略的零件大小（外接球半徑，m）。 */
export const FAR_MIN_PART = 0.022;
const seg = (n, min) => (detail >= 1 ? n : Math.max(min, Math.round(n * detail)));
const G = {
  sphere: (r, w = 32, h = 16, ...rest) => new THREE.SphereGeometry(r, seg(w, 6), seg(h, 4), ...rest),
  cylinder: (rt, rb, h, radial = 32, hs = 1, ...rest) => new THREE.CylinderGeometry(rt, rb, h, seg(radial, 5), hs, ...rest),
  cone: (r, h, radial = 32, ...rest) => new THREE.ConeGeometry(r, h, seg(radial, 3), ...rest),
  torus: (r, t, radial = 12, tubular = 48, ...rest) => new THREE.TorusGeometry(r, t, seg(radial, 3), seg(tubular, 6), ...rest),
  capsule: (r, l, cap = 4, radial = 8) => new THREE.CapsuleGeometry(r, l, seg(cap, 1), seg(radial, 4)),
  lathe: (points, segments = 12, ...rest) => new THREE.LatheGeometry(points, seg(segments, 5), ...rest),
  circle: (r, segments = 32) => new THREE.CircleGeometry(r, seg(segments, 5)),
  roundedBox: (w, h, d, segments = 2, radius = 0.1) =>
    (detail >= 1 ? new RoundedBoxGeometry(w, h, d, segments, radius) : new THREE.BoxGeometry(w, h, d)),
};

// ---------- 骨架 ----------

/** defs：[{ name, parent, at: 相對父骨頭的位置 }]，第一根是根骨頭。 */
function createSkeleton(defs) {
  const bones = {};
  const list = [];
  for (const def of defs) {
    const bone = new THREE.Bone();
    bone.name = def.name;
    bone.position.copy(def.at ?? V());
    if (def.parent) bones[def.parent].add(bone);
    bones[def.name] = bone;
    list.push(bone);
  }
  const index = Object.fromEntries(list.map((bone, i) => [bone.name, i]));
  return { bones, list, index };
}

// ---------- 零件 ----------

/**
 * 收集零件：每個零件是一個幾何體＋顏色＋所屬骨頭。
 * add()：幾何體座標相對骨頭（骨頭的基本姿勢會套上去）；addWorld()：已經是模型座標（道具直接擺在手的位置）。
 */
function createKit(skeleton) {
  const parts = [];
  const color = new THREE.Color();
  function push(geometry, hex, boneName, { textured = false, shade = null } = {}) {
    if (detail < 1 && !textured) {
      geometry.computeBoundingSphere();
      if (geometry.boundingSphere.radius < FAR_MIN_PART) {
        geometry.dispose();
        return;
      }
    }
    let g = geometry.index ? geometry.toNonIndexed() : geometry;
    if (g !== geometry) geometry.dispose();
    if (!g.attributes.normal) g.computeVertexNormals();
    const n = g.attributes.position.count;
    const pos = g.attributes.position.array;
    const colors = new Float32Array(n * 3);
    const uv = textured ? g.attributes.uv.array.slice() : new Float32Array(n * 2);
    const skinIndex = new Uint16Array(n * 4);
    const skinWeight = new Float32Array(n * 4);
    color.set(textured ? COMMON.white : hex);
    const bone = skeleton.index[boneName];
    if (bone === undefined) throw new Error(`沒有這根骨頭：${boneName}`);
    for (let i = 0; i < n; i += 1) {
      const k = shade ? shade(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]) : 1;
      colors[i * 3] = color.r * k;
      colors[i * 3 + 1] = color.g * k;
      colors[i * 3 + 2] = color.b * k;
      if (!textured) {
        uv[i * 2] = WHITE_UV[0];
        uv[i * 2 + 1] = WHITE_UV[1];
      }
      skinIndex[i * 4] = bone;
      skinWeight[i * 4] = 1;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', g.attributes.position);
    out.setAttribute('normal', g.attributes.normal);
    out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    out.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    out.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
    out.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeight, 4));
    parts.push(out);
  }
  return {
    parts,
    add(geometry, hex, boneName, options) {
      geometry.applyMatrix4(skeleton.bones[boneName].matrixWorld);
      push(geometry, hex, boneName, options);
    },
    addWorld(geometry, hex, boneName, options) {
      push(geometry, hex, boneName, options);
    },
  };
}

function place(geometry, { at = V(), rot = null, scale = null, quat = null } = {}) {
  const m = new THREE.Matrix4().compose(
    at,
    quat ?? new THREE.Quaternion().setFromEuler(new THREE.Euler(...(rot ?? [0, 0, 0]))),
    scale ? V(...scale) : V(1, 1, 1),
  );
  return geometry.applyMatrix4(m);
}

/** 讓幾何體的 +z 對齊 normal，並繞 normal 轉 spin。 */
function orient(geometry, at, normal, spin = 0) {
  const q = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), normal.clone().normalize());
  if (spin) q.multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), spin));
  return place(geometry, { at, quat: q });
}

function tube(points, radius, { tubular = 16, radial = 5, closed = false } = {}) {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, closed, 'catmullrom', 0.5), seg(tubular, 4), radius, seg(radial, 3), closed);
}

/** 從 a 到 b 的圓柱（膠囊）。 */
function segment(a, b, radius, { radial = 8, cap = 3, capsule = true } = {}) {
  const dir = b.clone().sub(a);
  const len = dir.length();
  const g = capsule
    ? G.capsule(radius, Math.max(0.001, len), cap, radial)
    : G.cylinder(radius, radius, len, radial, 1);
  const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir.normalize());
  return place(g, { at: a.clone().add(b).multiplyScalar(0.5), quat: q });
}

/**
 * 貼著球面（或橢球面）的布料：緯度 lat 範圍、經度 lon（0 = 正面，90 = +x），可隨緯度改變。
 * 邊緣往內收進球面，看起來像有厚度的布邊。surf(lat, lon, offset) 回傳表面點。
 */
function shell(surf, { lat: [a, b], lon, off, rows: fullRows = 10, cols: fullCols = 24, wrap = false, tuck = -0.004 }) {
  const rows = seg(fullRows, 1);
  const cols = seg(fullCols, wrap ? 8 : 2);
  const lonAt = typeof lon === 'function' ? lon : () => lon;
  const offAt = typeof off === 'function' ? off : () => off;
  const us = [0, ...Array.from({ length: rows + 1 }, (_, i) => i / rows), 1];
  const vs = wrap ? Array.from({ length: cols + 1 }, (_, i) => i / cols) : [0, ...Array.from({ length: cols + 1 }, (_, i) => i / cols), 1];
  const positions = [];
  for (let iu = 0; iu < us.length; iu += 1) {
    const u = us[iu];
    const lt = a + (b - a) * u;
    const [from, to] = lonAt(lt);
    for (let iv = 0; iv < vs.length; iv += 1) {
      const v = vs[iv];
      const ln = from + (to - from) * v;
      const edge = iu === 0 || iu === us.length - 1 || (!wrap && (iv === 0 || iv === vs.length - 1));
      const p = surf(lt, ln, edge ? tuck : offAt(lt, ln, u, v));
      positions.push(p.x, p.y, p.z);
    }
  }
  const index = [];
  const w = vs.length;
  for (let iu = 0; iu < us.length - 1; iu += 1) {
    for (let iv = 0; iv < w - 1; iv += 1) {
      const p = iu * w + iv;
      index.push(p, p + 1, p + w, p + 1, p + w + 1, p + w);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** 橢球面上的點與法線（相對球心）。 */
function ellipsoid(radius, [sx, sy, sz]) {
  const dir = (lat, lon) => V(Math.cos(lat * DEG) * Math.sin(lon * DEG), Math.sin(lat * DEG), Math.cos(lat * DEG) * Math.cos(lon * DEG));
  return {
    dir,
    surf(lat, lon, off = 0) {
      const d = dir(lat, lon).multiplyScalar(radius + off);
      return V(d.x * sx, d.y * sy, d.z * sz);
    },
    normal(lat, lon) {
      const d = dir(lat, lon);
      return V(d.x / sx, d.y / sy, d.z / sz).normalize();
    },
  };
}

// ---------- 共用：球族的手腳 ----------

/** 手臂：從肩膀往下的短膠囊與手套（骨頭座標）。回傳手掌中心（骨頭座標）。 */
function mascotArm(kit, bone, side, { sleeve, hand: handColor, cuff, length }) {
  const rest = V(side * ARM.hand.x, ARM.hand.y, ARM.hand.z);
  const dir = rest.clone().normalize();
  const hand = dir.clone().multiplyScalar(rest.length() + (length - ARM.length));
  kit.add(segment(V(), hand.clone().multiplyScalar(0.84), ARM.radius, { radial: 10, cap: 3 }), sleeve, bone);
  kit.add(place(G.sphere(ARM.handRadius, 12, 9), { at: hand }), handColor, bone);
  const t = ARM.thumb;
  kit.add(place(G.sphere(t.r, 8, 6), { at: hand.clone().add(V(side * t.x, t.y, t.z)) }), handColor, bone);
  if (cuff) {
    const ring = G.torus(ARM.radius + 0.004, 0.017, 5, 12);
    kit.add(place(ring, { at: hand.clone().addScaledVector(dir, -0.07), quat: new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), dir) }), cuff, bone);
  }
  return hand;
}

/** 短腿＋厚底籃球鞋（骨頭座標，原點在髖部，鞋底在 y = −hipY）。 */
function mascotLeg(kit, bone, hipY, limb, s) {
  const floor = -hipY;
  const { width: w, length: l, forward: f } = SHOE;
  const sh = s.soleHeight ?? SHOE.soleHeight;
  const uh = s.upperHeight ?? SHOE.upperHeight;
  kit.add(segment(V(0, 0.02, 0), V(0, floor + sh + uh * 0.6, 0), LEG.radius, { radial: 9, cap: 2 }), limb, bone);
  kit.add(place(G.roundedBox(w + 0.012, sh, l, 1, 0.024), { at: V(0, floor + sh / 2, f) }), s.sole, bone);
  kit.add(place(new THREE.BoxGeometry(w + 0.016, 0.014, l + 0.004), { at: V(0, floor + 0.007, f) }), s.rubber, bone);
  kit.add(place(G.roundedBox(w, uh, l * 0.8, 2, 0.04), { at: V(0, floor + sh + uh / 2 - 0.006, f - 0.022) }), s.upper, bone);
  kit.add(place(G.roundedBox(w * 0.94, 0.054, l * 0.28, 1, 0.026), { at: V(0, floor + sh + 0.024, f + l * 0.35) }), s.toe, bone);
  kit.add(place(G.torus(0.062, 0.016, 5, 14), { at: V(0, floor + sh + uh - 0.004, f - 0.05), rot: [Math.PI / 2, 0, 0] }), s.collar, bone);
  for (const dz of [0.02, 0.065]) {
    kit.add(place(new THREE.BoxGeometry(w * 0.62, 0.014, 0.022), { at: V(0, floor + sh + uh - 0.002, f + dz) }), s.lace, bone);
  }
}

// ---------- 球族角色 ----------

function buildMascot(role, design, departmentColor, textureSize) {
  const d = design;
  const tones = d.tones === 'department' ? mascotTones(departmentColor) : d.tones;
  const R = d.body.radius;
  const scale = d.body.scale;
  const [sx, sy, sz] = scale;
  const lift = (d.shoes.soleHeight ?? SHOE.soleHeight) - SHOE.soleHeight;
  const bottom = MASCOT_BASE.bottom + lift;
  const hipY = LEG.hipY + lift;
  const k = R / MASCOT_BASE.ballRadius;
  const base = BASE_POSES[role];
  const skeleton = createSkeleton([
    { name: 'root' },
    { name: 'bounce', parent: 'root' },
    { name: 'base', parent: 'bounce', at: V(0, bottom, 0) },
    { name: 'body', parent: 'base', at: V(0, R * sy, 0) },
    { name: 'armR', parent: 'body', at: V(RIGHT * ARM.shoulder.x * k * sx, ARM.shoulder.y * k * sy, ARM.shoulder.z * k * sz) },
    { name: 'armL', parent: 'body', at: V(LEFT * ARM.shoulder.x * k * sx, ARM.shoulder.y * k * sy, ARM.shoulder.z * k * sz) },
    { name: 'aux', parent: d.prop.hand === LEFT ? 'armL' : 'armR' },
    { name: 'fx', parent: 'body' },
    { name: 'legR', parent: 'bounce', at: V(RIGHT * LEG.hipX, hipY, 0) },
    { name: 'legL', parent: 'bounce', at: V(LEFT * LEG.hipX, hipY, 0) },
  ]);
  const { bones } = skeleton;
  bones.body.rotation.x = base.lean ?? 0;
  bones.armR.rotation.set(base.armRx ?? 0, base.armRy ?? 0, base.armRz ?? 0);
  bones.armL.rotation.set(base.armLx ?? 0, base.armLy ?? 0, base.armLz ?? 0);
  bones.root.updateMatrixWorld(true);

  const kit = createKit(skeleton);
  const e = ellipsoid(R, scale);
  // 衣服下緣較暗：越靠近球身底部越暗，讓布料有層次
  const cyWorld = bottom + R * sy;
  const garmentShade = (amount = 0.16) => (x, y) => 1 - amount * smooth(cyWorld - R * 0.1, cyWorld - R * sy, y);

  kit.add(place(G.sphere(R, 32, 24), { scale }), null, 'body', { textured: true });

  const limb = tones.limb;
  const armColors = { ...d.arms, sleeve: d.arms.sleeve === 'limb' ? limb : d.arms.sleeve, hand: d.arms.hand === 'limb' ? limb : d.arms.hand };
  const handR = mascotArm(kit, 'armR', RIGHT, armColors);
  const handL = mascotArm(kit, 'armL', LEFT, armColors);
  for (const side of ['legR', 'legL']) mascotLeg(kit, side, hipY, limb, d.shoes);

  const ctx = {
    kit, e, R, scale, tones, design: d, departmentColor, garmentShade, skeleton,
    hand: { R: bones.armR.localToWorld(handR.clone()), L: bones.armL.localToWorld(handL.clone()) },
    toBody: (p) => bones.body.worldToLocal(p.clone()),
  };
  const extras = MASCOT_PARTS[role](ctx) ?? {};
  return {
    role,
    kind: 'mascot',
    skeleton,
    kit,
    texture: {
      kind: 'mascot', radius: R, body: tones.body, seam: tones.seam, grain: tones.grain, stitches: tones.stitches,
      face: d.face, size: textureSize,
    },
    shadowSize: 1.05,
    bounds: { center: V(0, 0.75, 0), radius: 1.05 },
    auxAxis: extras.auxAxis ?? null,
  };
}

/** 把模型座標的道具指定給某根骨頭。 */
function addProp(ctx, geometry, color, bone) {
  ctx.kit.addWorld(geometry, color, bone);
}

/** 臉部平面座標（x, y）→ 球面方向的經緯度（度）。 */
function faceLatLon(R, x, y) {
  return { lat: Math.atan2(y, R) / DEG, lon: Math.atan2(x, R) / DEG };
}

const MASCOT_PARTS = {
  manager(ctx) {
    const { kit, e, design: d, garmentShade } = ctx;
    const o = d.outfit;
    // 背心：前面 V 領，−46° 以下扣起來
    const gap = (lat) => (lat > -46 ? 3 + ((lat + 46) / 26) * 24 : 3);
    kit.add(shell(e.surf, { lat: [-50, -15], lon: [-30, 30], off: 0.007, rows: 6, cols: 10 }), o.shirt, 'body');
    kit.add(shell(e.surf, { lat: [-78, -19], lon: (lat) => [gap(lat), 360 - gap(lat)], off: 0.015, rows: 10, cols: 28 }), o.vest, 'body', { shade: garmentShade() });
    // 背心下緣的滾邊
    kit.add(shell(e.surf, { lat: [-79, -73], lon: [3, 357], off: 0.019, rows: 1, cols: 28 }), o.vestEdge, 'body');
    for (const lat of [-52, -61, -70]) {
      kit.add(orient(G.sphere(0.012, 8, 6), e.surf(lat, 0, 0.024), e.normal(lat, 0)), o.button, 'body');
    }
    // 襯衫領尖
    for (const s of [-1, 1]) {
      const p = e.surf(-17, s * 9, 0.016);
      kit.add(orient(place(G.cone(0.03, 0.06, 3), { rot: [0, 0, Math.PI + s * 0.55], scale: [1, 1, 0.25] }), p, e.normal(-17, s * 9)), o.shirt, 'body');
    }
    // 金色領結
    const bowAt = e.surf(-21, 0, 0.03);
    const n = e.normal(-21, 0);
    for (const s of [-1, 1]) {
      kit.add(orient(place(G.cone(0.036, 0.07, 8), { at: V(s * 0.034, 0, 0), rot: [0, 0, s * Math.PI / 2], scale: [1, 1, 0.45] }), bowAt, n), o.bow, 'body');
    }
    kit.add(orient(place(G.sphere(0.019, 10, 8), { scale: [1, 1, 0.7] }), bowAt, n), o.bowKnot, 'body');
    // 胸前口袋巾（角色左胸）
    const pk = e.surf(-36, 34, 0.02);
    kit.add(orient(place(G.cone(0.026, 0.05, 3), { at: V(0, 0.012, 0), scale: [1, 1, 0.3] }), pk, e.normal(-36, 34)), o.pocket, 'body');
    // 平板：左手托著，畫面朝上微微朝前
    const p = d.prop;
    const hand = ctx.hand.L;
    const tq = new THREE.Quaternion().setFromEuler(new THREE.Euler(-1.05, 0.35, 0.15));
    const center = hand.clone().add(V(-0.07, 0.035, 0.05));
    addProp(ctx, place(G.roundedBox(0.17, 0.22, 0.016, 1, 0.008), { at: center, quat: tq }), p.case, 'armL');
    addProp(ctx, place(new THREE.BoxGeometry(0.144, 0.19, 0.004), { at: center.clone().add(V(0, 0, 0.009).applyQuaternion(tq)), quat: tq }), p.screen, 'armL');
    addProp(ctx, place(new THREE.BoxGeometry(0.17, 0.012, 0.018), { at: center.clone().add(V(0, 0.104, 0.002).applyQuaternion(tq)), quat: tq }), p.trim, 'armL');
  },

  data(ctx) {
    const { kit, e, R, design: d, garmentShade } = ctx;
    const o = d.outfit;
    const h = d.head;
    // Polo 衫：整圈包住下半身，領口一圈深色、前襟兩顆扣子
    kit.add(shell(e.surf, { lat: [-78, -22], lon: [-180, 180], off: 0.014, rows: 9, cols: 28, wrap: true }), o.polo, 'body', { shade: garmentShade() });
    kit.add(shell(e.surf, { lat: [-27, -19], lon: (lat) => [12, 12 + 68 * (1 - (lat + 27) / 16)], off: 0.022, rows: 2, cols: 6 }), o.collar, 'body');
    kit.add(shell(e.surf, { lat: [-27, -19], lon: (lat) => [-12 - 68 * (1 - (lat + 27) / 16), -12], off: 0.022, rows: 2, cols: 6 }), o.collar, 'body');
    kit.add(shell(e.surf, { lat: [-24, -19], lon: [80, 280], off: 0.02, rows: 1, cols: 12 }), o.poloShade, 'body');
    for (const s of [-1, 1]) {
      const p = e.surf(-21, s * 11, 0.02);
      kit.add(orient(place(G.cone(0.032, 0.06, 3), { rot: [0, 0, Math.PI + s * 0.5], scale: [1, 1, 0.25] }), p, e.normal(-21, s * 11)), o.collar, 'body');
    }
    kit.add(shell(e.surf, { lat: [-40, -23], lon: [-4, 4], off: 0.019, rows: 2, cols: 2 }), o.poloShade, 'body');
    for (const lat of [-29, -36]) kit.add(orient(G.sphere(0.008, 6, 5), e.surf(lat, 0, 0.024), e.normal(lat, 0)), o.button, 'body');
    // 黑框圓眼鏡（鏡框圍住眼睛）
    const face = d.face.open.find((s) => s.s === 'ellipse');
    const lens = [];
    for (const s of [-1, 1]) {
      const { lat, lon } = faceLatLon(R, s * Math.abs(face.cx), face.cy);
      const at = e.surf(lat, lon, 0.024);
      lens.push({ at, lat, lon });
      kit.add(orient(G.torus(0.07, 0.0105, 6, 20), at, e.normal(lat, lon)), h.glasses, 'body');
    }
    kit.add(segment(lens[0].at.clone().lerp(lens[1].at, 0.3).add(V(0, 0.012, 0.006)), lens[1].at.clone().lerp(lens[0].at, 0.3).add(V(0, 0.012, 0.006)), 0.008, { radial: 6, cap: 1 }), h.glasses, 'body');
    for (const s of [-1, 1]) {
      const lon = Math.abs(lens[0].lon) + 9.5;
      kit.add(tube([e.surf(lens[0].lat + 2, s * lon, 0.022), e.surf(lens[0].lat + 6, s * (lon + 18), 0.016), e.surf(lens[0].lat + 8, s * 72, 0.024)], 0.007, { tubular: 6, radial: 4 }), h.glasses, 'body');
    }
    // 頭戴式耳麥：頭頂的弧形頭帶、兩側耳罩、一支麥克風
    const band = [];
    for (let i = 0; i <= 10; i += 1) {
      const t = i / 10;
      band.push(e.surf(8 + 80 * Math.sin(Math.PI * t), (t < 0.5 ? -1 : 1) * 90, 0.03));
    }
    band[5] = e.surf(90, 0, 0.03);
    kit.add(tube(band.map((p) => p.applyAxisAngle(V(1, 0, 0), -0.14)), 0.017, { tubular: 20, radial: 6 }), h.band, 'body');
    for (const s of [-1, 1]) {
      const at = e.surf(6, s * 90, 0.03).applyAxisAngle(V(1, 0, 0), -0.14);
      kit.add(place(G.cylinder(0.078, 0.078, 0.05, 16), { at, rot: [0, 0, Math.PI / 2] }), h.cup, 'body');
      kit.add(place(G.cylinder(0.05, 0.05, 0.054, 12), { at: at.clone().add(V(s * 0.004, 0, 0)), rot: [0, 0, Math.PI / 2] }), h.cushion, 'body');
    }
    const cup = e.surf(6, 90, 0.07).applyAxisAngle(V(1, 0, 0), -0.14);
    const mouth = e.surf(-14, 14, 0.05);
    kit.add(tube([cup.clone().add(V(0, -0.03, 0.04)), e.surf(-8, 58, 0.05), e.surf(-14, 32, 0.05), mouth], 0.008, { tubular: 10, radial: 4 }), h.mic, 'body');
    kit.add(place(G.sphere(0.02, 8, 6), { at: mouth }), h.micTip, 'body');
    // 長條圖平板：畫面朝上、朝前，鏡頭看得到
    const p = d.prop;
    const tq = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.95, 0.4, 0.2));
    const center = ctx.hand.L.clone().add(V(-0.075, 0.04, 0.05));
    addProp(ctx, place(G.roundedBox(0.2, 0.15, 0.016, 1, 0.008), { at: center, quat: tq }), p.case, 'armL');
    addProp(ctx, place(new THREE.BoxGeometry(0.178, 0.128, 0.004), { at: center.clone().add(V(0, 0, 0.009).applyQuaternion(tq)), quat: tq }), p.screen, 'armL');
    p.bars.forEach((c, i) => {
      const hgt = [0.05, 0.085, 0.065][i];
      const at = center.clone().add(V(-0.05 + i * 0.05, -0.05 + hgt / 2, 0.013).applyQuaternion(tq));
      addProp(ctx, place(new THREE.BoxGeometry(0.03, hgt, 0.005), { at, quat: tq }), c, 'armL');
    });
  },

  schedule(ctx) {
    const { kit, e, design: d, departmentColor, garmentShade } = ctx;
    const o = d.outfit;
    const h = d.head;
    // 開襟針織外套：前面敞開，下襬與門襟有較深的羅紋
    // 開襟的寬度隨高度變寬：下面 14°、領口 46°，前面的領口比後面低，像 V 領
    const half = (lat) => 14 + 32 * smooth(-62, -16, lat);
    kit.add(shell(e.surf, { lat: [-78, -16], lon: (lat) => [half(lat), 360 - half(lat)], off: 0.016, rows: 10, cols: 28 }), o.cardigan, 'body', { shade: garmentShade() });
    kit.add(shell(e.surf, { lat: [-79, -71], lon: [half(-75), 360 - half(-75)], off: 0.021, rows: 1, cols: 28 }), o.rib, 'body');
    // 圍住後頸的粗針織翻領，從兩側一路接到前襟
    const collar = [];
    for (let i = 0; i <= 12; i += 1) {
      const t = i / 12;
      const lon = half(-17) + (360 - 2 * half(-17)) * t;
      collar.push(e.surf(-17 - 6 * Math.abs(Math.cos(Math.PI * t)) ** 3, lon, 0.026));
    }
    kit.add(tube(collar, 0.02, { tubular: 24, radial: 6 }), o.rib, 'body');
    for (const s of [-1, 1]) {
      kit.add(shell(e.surf, { lat: [-78, -16], lon: (lat) => (s < 0 ? [-half(lat) - 7, -half(lat) + 1] : [half(lat) - 1, half(lat) + 7]), off: 0.021, rows: 10, cols: 2 }), o.rib, 'body');
      for (const lat of [-46, -60]) {
        kit.add(orient(place(G.capsule(0.011, 0.03, 2, 6), { rot: [0, 0, Math.PI / 2] }), e.surf(lat, s * (half(lat) + 3), 0.03), e.normal(lat, s * (half(lat) + 3))), o.toggle, 'body');
      }
    }
    // 碼錶掛繩與碼錶
    const cord = [];
    for (let lon = -180; lon < 180; lon += 30) {
      const front = Math.max(0, 1 - Math.abs(lon) / 45);
      cord.push(e.surf(-17 - front * 20, lon, 0.026 + front * 0.008));
    }
    kit.add(tube(cord, 0.0055, { tubular: 36, radial: 4, closed: true }), o.cord, 'body');
    const wAt = e.surf(-42, 0, 0.04);
    const wn = e.normal(-42, 0);
    kit.add(orient(place(G.cylinder(0.046, 0.046, 0.02, 16), { rot: [Math.PI / 2, 0, 0] }), wAt, wn), o.watch, 'body');
    kit.add(orient(place(G.cylinder(0.037, 0.037, 0.004, 16), { at: V(0, 0, 0.011), rot: [Math.PI / 2, 0, 0] }), wAt, wn), o.watchFace, 'body');
    kit.add(orient(place(new THREE.BoxGeometry(0.004, 0.026, 0.003), { at: V(0.006, 0.009, 0.014), rot: [0, 0, -0.5] }), wAt, wn), '#2a2a2a', 'body');
    kit.add(orient(place(G.cylinder(0.01, 0.01, 0.018, 8), { at: V(0, 0.054, 0) }), wAt, wn), o.watch, 'body');
    // 夾在右側的鉛筆（「耳後」的位置），筆尖朝前下方
    const pAt = e.surf(26, -84, 0.03);
    const pq = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0)).setFromUnitVectors(V(0, 1, 0), V(0.18, -0.3, 1).normalize());
    const pencil = (g, y, color) => kit.add(place(g, { at: pAt.clone().add(V(0, y, 0).applyQuaternion(pq)), quat: pq }), color, 'body');
    pencil(G.cylinder(0.016, 0.016, 0.17, 6), 0, h.pencil);
    pencil(G.cylinder(0.0165, 0.0165, 0.02, 6), -0.095, h.ferrule);
    pencil(G.cylinder(0.016, 0.016, 0.022, 6), -0.115, h.eraser);
    pencil(G.cone(0.016, 0.04, 6), 0.105, h.wood);
    pencil(G.cone(0.006, 0.014, 6), 0.12, h.lead);
    // 月曆夾板：抬頭是部門色
    const p = d.prop;
    const tq = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.95, 0.4, 0.18));
    const c = ctx.hand.L.clone().add(V(-0.075, 0.045, 0.05));
    const at = (x, y, z) => c.clone().add(V(x, y, z).applyQuaternion(tq));
    addProp(ctx, place(G.roundedBox(0.18, 0.23, 0.012, 1, 0.01), { at: c, quat: tq }), p.board, 'armL');
    addProp(ctx, place(new THREE.BoxGeometry(0.158, 0.19, 0.003), { at: at(0, -0.012, 0.008), quat: tq }), p.paper, 'armL');
    addProp(ctx, place(new THREE.BoxGeometry(0.158, 0.034, 0.004), { at: at(0, 0.066, 0.009), quat: tq }), departmentColor, 'armL');
    for (let r = 0; r < 4; r += 1) {
      for (let q = 0; q < 4; q += 1) {
        const mark = (r * 4 + q) % 5 === 2;
        addProp(ctx, place(new THREE.BoxGeometry(0.03, 0.026, 0.003), { at: at(-0.054 + q * 0.036, 0.026 - r * 0.034, 0.0105), quat: tq }), mark ? departmentColor : p.grid, 'armL');
      }
    }
    addProp(ctx, place(G.roundedBox(0.07, 0.03, 0.02, 1, 0.006), { at: at(0, 0.112, 0.01), quat: tq }), p.clip, 'armL');
  },

  design(ctx) {
    const { kit, e, R, design: d, departmentColor, garmentShade } = ctx;
    const o = d.outfit;
    const h = d.head;
    // 畫家圍裙：只蓋前面，有顏料點與口袋（插著兩支筆），腰帶繞一圈、背後打結
    const apronHalf = (lat) => 54 - 26 * smooth(-50, -22, lat);
    kit.add(shell(e.surf, { lat: [-78, -22], lon: (lat) => [-apronHalf(lat), apronHalf(lat)], off: 0.016, rows: 10, cols: 14 }), o.apron, 'body', { shade: garmentShade(0.12) });
    for (const s of [-1, 1]) {
      kit.add(tube([e.surf(-23, s * 26, 0.018), e.surf(-14, s * 48, 0.02), e.surf(-6, s * 80, 0.02), e.surf(-4, s * 130, 0.02), e.surf(-2, 180, 0.02)], 0.0075, { tubular: 12, radial: 4 }), o.tie, 'body');
    }
    kit.add(shell(e.surf, { lat: [-56, -50], lon: [-180, 180], off: 0.02, rows: 1, cols: 30, wrap: true }), o.tie, 'body');
    for (const s of [-1, 1]) {
      kit.add(orient(place(G.sphere(0.04, 8, 6), { at: V(s * 0.035, 0, 0), scale: [1.2, 0.6, 0.5] }), e.surf(-53, 180, 0.03), e.normal(-53, 180)), o.tie, 'body');
    }
    const splats = [[-60, -22, 0], [-44, 24, 1], [-66, 30, 2], [-38, -30, 3], [-52, 8, 1]];
    for (const [lat, lon, ci] of splats) {
      const color = ci === 3 ? departmentColor : o.splats[ci];
      kit.add(orient(place(G.circle(0.02 + (Math.abs(lon) % 3) * 0.004, 7)), e.surf(lat, lon, 0.0185), e.normal(lat, lon), lon), color, 'body');
    }
    kit.add(shell(e.surf, { lat: [-70, -58], lon: [-30, -6], off: 0.022, rows: 2, cols: 3 }), o.pocket, 'body');
    for (const [lon, tip] of [[-24, o.splats[0]], [-14, departmentColor]]) {
      const base = e.surf(-62, lon, 0.026);
      const top = e.surf(-46, lon - 3, 0.05);
      kit.add(segment(base, top, 0.008, { radial: 6, cap: 1 }), '#8a5a36', 'body');
      kit.add(place(G.sphere(0.013, 6, 5), { at: top, scale: [1, 1.4, 1] }), tip, 'body');
    }
    // 貝雷帽：斜戴在頭頂（往角色右邊、往後傾）
    const bq = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.22, 0, 0.3));
    const top = V(0, R * 0.78 * ctx.scale[1], -0.02).applyQuaternion(bq);
    kit.add(place(G.sphere(0.29, 20, 10), { at: top, quat: bq, scale: [1, 0.36, 1] }), h.beret, 'body');
    kit.add(place(G.torus(0.255, 0.014, 6, 24), { at: top.clone().add(V(0, -0.045, 0).applyQuaternion(bq)), quat: bq.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0))) }), h.beretRim, 'body');
    kit.add(place(G.cylinder(0.01, 0.014, 0.04, 6), { at: top.clone().add(V(0, 0.115, 0).applyQuaternion(bq)), quat: bq }), h.beret, 'body');
    // 左手調色盤、右手畫筆
    const p = d.prop;
    const pq = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.75, 0.2, -0.35));
    const pc = ctx.hand.L.clone().add(V(0.03, 0.04, 0.05));
    addProp(ctx, place(G.cylinder(0.1, 0.1, 0.014, 14), { at: pc, quat: pq, scale: [1.3, 1, 1] }), p.wood, 'armL');
    p.dabs.forEach((c, i) => {
      const a = -0.6 + i * 0.55;
      addProp(ctx, place(G.sphere(0.022, 7, 5), { at: pc.clone().add(V(Math.cos(a) * 0.085, 0.01, Math.sin(a) * 0.05 - 0.01).applyQuaternion(pq)), quat: pq, scale: [1, 0.45, 1] }), i === 3 ? departmentColor : c, 'armL');
    });
    // 畫筆往外上方伸出球身輪廓，淺色木柄在深色背景與球身前都看得到
    const bdir = V(-0.5, 0.68, 0.53).normalize();
    const b0 = ctx.hand.R.clone().add(V(0, -0.01, 0)).addScaledVector(bdir, -0.06);
    const b1 = b0.clone().addScaledVector(bdir, 0.3);
    addProp(ctx, segment(b0, b1, 0.015, { radial: 6, cap: 1 }), p.brush, 'armR');
    addProp(ctx, segment(b1, b1.clone().addScaledVector(bdir, 0.035), 0.018, { radial: 6, cap: 1, capsule: false }), p.ferrule, 'armR');
    addProp(ctx, place(G.cone(0.022, 0.075, 6), { at: b1.clone().addScaledVector(bdir, 0.072), quat: new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), bdir) }), departmentColor, 'armR');
  },

  video(ctx) {
    const { kit, e, design: d, departmentColor, garmentShade } = ctx;
    const o = d.outfit;
    // 連帽外套：整圈包住下半身；帽子放下堆在背後；前面有口袋與兩條帽繩
    kit.add(shell(e.surf, { lat: [-78, -20], lon: [-180, 180], off: 0.017, rows: 10, cols: 30, wrap: true }), o.hoodie, 'body', { shade: garmentShade() });
    kit.add(shell(e.surf, { lat: [-79, -71], lon: [-180, 180], off: 0.022, rows: 1, cols: 30, wrap: true }), o.hoodieShade, 'body');
    kit.add(shell(e.surf, { lat: [-66, -42], lon: (lat) => [-34 + (lat + 66) * 0.25, 34 - (lat + 66) * 0.25], off: 0.026, rows: 3, cols: 6 }), o.hoodieShade, 'body');
    const hoodOff = (lat, lon, u, v) => 0.02 + 0.05 * Math.sin(Math.PI * u) ** 0.7 * Math.sin(Math.PI * v) ** 0.5;
    kit.add(shell(e.surf, { lat: [-26, 12], lon: [100, 260], off: hoodOff, rows: 8, cols: 18 }), o.hoodie, 'body', { shade: garmentShade(0.1) });
    kit.add(shell(e.surf, { lat: [-24, -12], lon: [100, 260], off: (lat, lon, u, v) => 0.03 + 0.03 * Math.sin(Math.PI * v), rows: 2, cols: 14 }), o.hoodInner, 'body');
    kit.add(shell(e.surf, { lat: [-24, -17], lon: [-100, 100], off: 0.026, rows: 1, cols: 16 }), o.hoodieShade, 'body');
    for (const s of [-1, 1]) {
      const a = e.surf(-21, s * 11, 0.03);
      const b = e.surf(-36, s * 12, 0.032);
      kit.add(segment(a, b, 0.0055, { radial: 5, cap: 1 }), o.string, 'body');
      kit.add(place(G.cylinder(0.008, 0.008, 0.02, 6), { at: b.clone().add(V(0, -0.012, 0.002)) }), o.string, 'body');
    }
    // 掛在脖子上的耳機：兩個耳罩在前方兩側、頭帶繞在背後
    const band = [];
    for (let i = 0; i <= 10; i += 1) band.push(e.surf(-12 + Math.sin((Math.PI * i) / 10) * 22, 66 + (228 * i) / 10, 0.05 + 0.045 * Math.sin((Math.PI * i) / 10)));
    kit.add(tube(band, 0.014, { tubular: 18, radial: 5 }), o.phones, 'body');
    for (const s of [-1, 1]) {
      const at = e.surf(-14, s * 62, 0.06);
      const n = e.normal(-14, s * 62);
      kit.add(orient(place(G.cylinder(0.068, 0.068, 0.045, 14), { rot: [Math.PI / 2, 0, 0] }), at, n), o.phoneCup, 'body');
      kit.add(orient(place(G.torus(0.05, 0.008, 4, 14), { at: V(0, 0, 0.024) }), at, n), departmentColor, 'body');
    }
    // 場記板：左手拿在身體外側前方（球族手臂很短，拿在胸前會陷進球身），上方的拍板可以拍下（aux 骨頭）
    const p = d.prop;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.12, 0.7, -0.1));
    const c = ctx.hand.L.clone().add(V(0.035, 0.085, 0.075));
    const at = (x, y, z) => c.clone().add(V(x, y, z).applyQuaternion(q));
    addProp(ctx, place(G.roundedBox(0.2, 0.15, 0.018, 1, 0.006), { at: c, quat: q }), p.board, 'armL');
    for (const y of [0.02, -0.025]) addProp(ctx, place(new THREE.BoxGeometry(0.17, 0.006, 0.004), { at: at(0, y, 0.01), quat: q }), p.stripe, 'armL');
    addProp(ctx, place(new THREE.BoxGeometry(0.2, 0.034, 0.018), { at: at(0, 0.094, 0), quat: q }), p.sticks, 'armL');
    const hinge = at(-0.1, 0.11, 0);
    ctx.skeleton.bones.aux.position.copy(ctx.skeleton.bones.armL.worldToLocal(hinge.clone()));
    ctx.skeleton.bones.aux.updateMatrixWorld(true);
    addProp(ctx, place(new THREE.BoxGeometry(0.2, 0.034, 0.018), { at: at(0, 0.132, 0), quat: q }), p.sticks, 'aux');
    for (let i = 0; i < 4; i += 1) {
      const sq = q.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0.6)));
      addProp(ctx, place(new THREE.BoxGeometry(0.016, 0.05, 0.004), { at: at(-0.07 + i * 0.048, 0.132, 0.01), quat: sq }), p.stickStripe, 'aux');
      addProp(ctx, place(new THREE.BoxGeometry(0.016, 0.05, 0.004), { at: at(-0.046 + i * 0.048, 0.094, 0.01), quat: sq }), p.stickStripe, 'armL');
    }
    // 拍板繞「垂直於板面」的軸轉動：換算成 aux 骨頭自己的座標軸
    const normal = V(0, 0, 1).applyQuaternion(q);
    const inv = ctx.skeleton.bones.aux.getWorldQuaternion(new THREE.Quaternion()).invert();
    return { auxAxis: normal.applyQuaternion(inv).normalize() };
  },

  social(ctx) {
    const { kit, e, R, design: d, garmentShade } = ctx;
    const o = d.outfit;
    const h = d.head;
    // 小角髮箍
    const band = [];
    for (let i = 0; i <= 10; i += 1) {
      const t = i / 10;
      band.push(e.surf(14 + 76 * Math.sin(Math.PI * t), (t < 0.5 ? -1 : 1) * 90, 0.012));
    }
    band[5] = e.surf(90, 0, 0.012);
    const tilt = 0.32;
    kit.add(tube(band.map((p) => p.applyAxisAngle(V(1, 0, 0), tilt)), 0.0095, { tubular: 20, radial: 5 }), h.band, 'body');
    for (const s of [-1, 1]) {
      const lat = 60;
      const lon = s * 90;
      const at = e.surf(lat, lon, 0.004).applyAxisAngle(V(1, 0, 0), tilt);
      const n = e.normal(lat, lon).applyAxisAngle(V(1, 0, 0), tilt);
      const profile = [[0.042, 0], [0.041, 0.016], [0.034, 0.036], [0.023, 0.054], [0.012, 0.068], [0.004, 0.076], [0, 0.078]].map(([r, y]) => new THREE.Vector2(r, y));
      const horn = G.lathe(profile, 10);
      const pos = horn.attributes.position;
      for (let i = 0; i < pos.count; i += 1) {
        const y = pos.getY(i);
        pos.setX(i, pos.getX(i) + s * 2.2 * y * y);
        pos.setZ(i, pos.getZ(i) + 1.2 * y * y);
      }
      horn.computeVertexNormals();
      const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), n.clone().add(V(0, 0.35, 0)).normalize());
      kit.add(place(horn, { at, quat: q }), h.horn, 'body', { shade: (x, y) => 1 + 0.18 * smooth(at.y + 0.02, at.y + 0.1, y) });
    }
    // 頸巾：前面一片三角形，角色左側打結
    kit.add(shell(e.surf, { lat: [-50, -18], lon: (lat) => [-((lat + 50) / 32) * 38, ((lat + 50) / 32) * 38], off: 0.016, rows: 6, cols: 8 }), o.scarf, 'body', { shade: garmentShade(0.1) });
    kit.add(shell(e.surf, { lat: [-24, -17], lon: [-180, 180], off: 0.016, rows: 1, cols: 30, wrap: true }), o.scarfShade, 'body');
    const knot = e.surf(-22, 52, 0.035);
    const kn = e.normal(-22, 52);
    kit.add(orient(place(G.sphere(0.026, 8, 6), { scale: [1, 1, 0.8] }), knot, kn), o.scarfShade, 'body');
    for (const s of [-1, 1]) {
      kit.add(orient(place(G.cone(0.024, 0.07, 5), { at: V(s * 0.022, -0.04, 0.004), rot: [0, 0, s * 0.45], scale: [1, 1, 0.35] }), knot, kn), o.scarf, 'body');
    }
    // 自拍棒與手機（右手），手機背面朝外、螢幕朝向角色
    const p = d.prop;
    const sdir = V(-0.25, 0.92, 0.3).normalize();
    const s0 = ctx.hand.R.clone().addScaledVector(sdir, -0.05);
    const s1 = s0.clone().addScaledVector(sdir, 0.34);
    addProp(ctx, segment(s0, s0.clone().addScaledVector(sdir, 0.09), 0.016, { radial: 8, cap: 2 }), p.grip, 'armR');
    addProp(ctx, segment(s0, s1, 0.008, { radial: 6, cap: 1, capsule: false }), p.stick, 'armR');
    const face = V(0, R * 0.2, 0).sub(s1).normalize();
    const pq = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), face);
    const pc = s1.clone().addScaledVector(sdir, 0.07);
    addProp(ctx, place(G.roundedBox(0.085, 0.155, 0.014, 1, 0.012), { at: pc, quat: pq }), p.phone, 'armR');
    addProp(ctx, place(new THREE.BoxGeometry(0.072, 0.135, 0.004), { at: pc.clone().addScaledVector(face, 0.0075), quat: pq }), p.screen, 'armR');
    addProp(ctx, place(G.cylinder(0.012, 0.012, 0.006, 8), { at: pc.clone().addScaledVector(face, -0.009).add(V(0.02, 0.05, 0).applyQuaternion(pq)), quat: pq.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0))) }), '#2a2a2e', 'armR');
    // 自拍時彈出的愛心（fx 骨頭，平常縮成 0）
    const heart = new THREE.Shape();
    heart.moveTo(0, -0.05);
    heart.bezierCurveTo(-0.06, -0.01, -0.06, 0.045, -0.028, 0.048);
    heart.bezierCurveTo(-0.01, 0.05, 0, 0.035, 0, 0.026);
    heart.bezierCurveTo(0, 0.035, 0.01, 0.05, 0.028, 0.048);
    heart.bezierCurveTo(0.06, 0.045, 0.06, -0.01, 0, -0.05);
    const hg = new THREE.ExtrudeGeometry(heart, { depth: 0.016, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 1, curveSegments: seg(5, 2) });
    hg.translate(0, 0, -0.008);
    const fxAt = V(0.3, ctx.scale[1] * R + 0.16, 0.12);
    const fxBone = ctx.skeleton.bones.fx;
    fxBone.position.copy(fxAt);
    fxBone.updateMatrixWorld(true);
    kit.add(place(hg, { rot: [0, -0.4, 0.2], scale: [1.2, 1.2, 1.2] }), p.heart, 'fx');
  },
};

// ---------- 工作人員 ----------

/** 髖關節到大腿骨頭起點、腳踝到鞋底的距離（m）。 */
const SOLE_BELOW_KNEE_OFFSET = 0.02;
const SOLE_BELOW_ANKLE = 0.053;

function buildStaff(role, d, departmentColor, textureSize) {
  const B = STAFF_BODY;
  const w = d.build.width;
  const hs = d.build.height;
  const base = BASE_POSES[role];
  // 腳長決定髖部高度，鞋底剛好貼地；上半身的高度以 STAFF_BODY 為準（髖部 0.62 m 時的數值），依身高比例縮放
  const thigh = B.thigh * hs;
  const shin = B.shin * hs;
  const hipY = SOLE_BELOW_KNEE_OFFSET + thigh + shin + SOLE_BELOW_ANKLE;
  const up = (y) => hipY + (y - B.hipY) * hs;
  const shoulderY = up(B.shoulderY);
  const neckY = up(B.neckY);
  const skeleton = createSkeleton([
    { name: 'root' },
    { name: 'pelvis', parent: 'root', at: V(0, hipY, 0) },
    { name: 'spine', parent: 'pelvis', at: V(0, 0.04, 0) },
    { name: 'head', parent: 'spine', at: V(0, neckY - hipY - 0.04, 0) },
    { name: 'armR', parent: 'spine', at: V(RIGHT * B.shoulderX * w, shoulderY - hipY - 0.04, 0) },
    { name: 'foreR', parent: 'armR', at: V(0, -B.upperArm, 0) },
    { name: 'armL', parent: 'spine', at: V(LEFT * B.shoulderX * w, shoulderY - hipY - 0.04, 0) },
    { name: 'foreL', parent: 'armL', at: V(0, -B.upperArm, 0) },
    { name: 'thighR', parent: 'pelvis', at: V(RIGHT * 0.085 * w, -SOLE_BELOW_KNEE_OFFSET, 0) },
    { name: 'shinR', parent: 'thighR', at: V(0, -thigh, 0) },
    { name: 'thighL', parent: 'pelvis', at: V(LEFT * 0.085 * w, -SOLE_BELOW_KNEE_OFFSET, 0) },
    { name: 'shinL', parent: 'thighL', at: V(0, -thigh, 0) },
  ]);
  const { bones } = skeleton;
  applyStaffBones(bones, (name) => base[name] ?? 0, hipY);
  bones.root.updateMatrixWorld(true);
  const kit = createKit(skeleton);
  const lanyard = departmentColor;
  const top = d.top;
  const r = B.headRadius;
  const headC = V(0, up(B.headY) - neckY, 0);

  // 頭（貼圖畫五官）、耳朵、頭髮
  kit.add(place(G.sphere(r, 26, 18), { at: headC, scale: [1, 0.96, 0.98] }), null, 'head', { textured: true });
  for (const s of [-1, 1]) kit.add(place(G.sphere(0.038, 8, 6), { at: headC.clone().add(V(s * r * 0.97, -0.012, -0.005)), scale: [0.55, 1, 0.8] }), d.skin, 'head');
  const he = ellipsoid(r, [1, 0.96, 0.98]);
  const headSurf = (lat, lon, off) => he.surf(lat, lon, off).add(headC);
  STAFF_HAIR[d.hair.style](kit, headSurf, he, headC, r, d.hair.color);
  if (d.glasses) staffGlasses(kit, headSurf, he, headC, r, d);
  if (d.headset) staffHeadset(kit, headSurf, headC, r, d.headset);
  kit.add(segment(V(0, -0.03, 0), V(0, 0.06, 0), 0.052 * w, { radial: 10, cap: 1, capsule: false }), d.skin, 'head');

  // 上半身：襯衫（或外套），寬度與身高依體型
  const torsoY = (y) => up(y) - hipY - 0.04;
  const profile = [[0.0, 0.6], [0.15, 0.62], [0.162, 0.7], [0.172, 0.8], [0.17, 0.86], [0.148, 0.91], [0.1, 0.94], [0.058, 0.955]].map(([rr, y]) => new THREE.Vector2(rr, torsoY(y)));
  const torsoScale = [1.12 * w, 1, 0.8];
  kit.add(place(G.lathe(profile, 18), { scale: torsoScale }), d.shirt, 'spine', { shade: (x, y) => 1 - 0.1 * smooth(0.8, 0.6, y) });
  if (top.kind === 'cardigan') {
    const outer = profile.slice(1, 7).map((p) => new THREE.Vector2(p.x + 0.012, p.y));
    kit.add(place(G.lathe(outer, 18, 0.42, Math.PI * 2 - 0.84), { scale: torsoScale }), top.color, 'spine', { shade: (x, y) => 1 - 0.12 * smooth(0.8, 0.6, y) });
    for (const s of [-1, 1]) {
      kit.add(place(new THREE.BoxGeometry(0.018, (0.91 - 0.62) * hs, 0.02), { at: V(s * Math.sin(0.42) * 0.17 * torsoScale[0], torsoY(0.765), Math.cos(0.42) * 0.17 * torsoScale[2] + 0.004), rot: [0.1, 0, 0] }), top.shade, 'spine');
    }
    for (const y of [0.7, 0.78]) kit.add(place(G.sphere(0.009, 6, 5), { at: V(0.04, torsoY(y), 0.17 * 0.8 + 0.006) }), top.shade, 'spine');
  } else {
    // 襯衫領子與前襟扣子
    for (const s of [-1, 1]) {
      kit.add(place(G.cone(0.03, 0.05, 3), { at: V(s * 0.03, torsoY(0.93), 0.085), rot: [-0.5, 0, Math.PI + s * 0.6], scale: [1, 1, 0.3] }), top.shade, 'spine');
    }
    for (const y of [0.72, 0.8, 0.87]) kit.add(place(G.sphere(0.007, 6, 5), { at: V(0, torsoY(y), (y > 0.85 ? 0.155 : 0.172) * 0.8 + 0.006) }), top.shade, 'spine');
  }
  // 識別證掛繩（部門色）與識別證
  for (const s of [-1, 1]) {
    kit.add(tube([V(s * 0.06, torsoY(0.955), -0.03), V(s * 0.068, torsoY(0.93), 0.07), V(s * 0.04, torsoY(0.86), 0.135), V(s * 0.008, torsoY(0.8), 0.142)], 0.006, { tubular: 8, radial: 4 }), lanyard, 'spine');
  }
  kit.add(place(G.roundedBox(0.07, 0.092, 0.008, 1, 0.006), { at: V(0, torsoY(0.745), 0.146), rot: [-0.08, 0, 0] }), STAFF_COMMON.card, 'spine');
  kit.add(place(new THREE.BoxGeometry(0.07, 0.018, 0.009), { at: V(0, torsoY(0.783), 0.147), rot: [-0.08, 0, 0] }), lanyard, 'spine');
  kit.add(place(new THREE.BoxGeometry(0.04, 0.026, 0.009), { at: V(0, torsoY(0.738), 0.1495), rot: [-0.08, 0, 0] }), '#d9d4c8', 'spine');

  // 下半身：骨盆、皮帶、大腿、小腿、鞋子
  const hipProfile = [[0.0, 0.54], [0.08, 0.545], [0.125, 0.565], [0.142, 0.6], [0.148, 0.665]].map(([rr, y]) => new THREE.Vector2(rr, up(y) - hipY));
  kit.add(place(G.lathe(hipProfile, 16), { scale: [1.1 * w, 1, 0.84] }), d.trousers, 'pelvis');
  kit.add(place(G.torus(0.149, 0.012, 4, 18), { at: V(0, up(0.65) - hipY, 0), rot: [Math.PI / 2, 0, 0], scale: [1.1 * w, 0.84, 1] }), shadeOf(d.trousers, 0.6), 'pelvis');
  for (const side of ['R', 'L']) {
    kit.add(segment(V(0, 0.01, 0), V(0, -thigh, 0), 0.068 * w, { radial: 9, cap: 2 }), d.trousers, `thigh${side}`);
    kit.add(segment(V(0, 0, 0), V(0, -shin + 0.02, 0), 0.058 * w, { radial: 9, cap: 2 }), d.trousers, `shin${side}`);
    const ankle = -shin;
    kit.add(place(G.roundedBox(0.11, 0.075, 0.21, 1, 0.032), { at: V(0, ankle - SOLE_BELOW_ANKLE + 0.0415, 0.035) }), d.shoes, `shin${side}`);
    kit.add(place(new THREE.BoxGeometry(0.114, 0.014, 0.214), { at: V(0, ankle - SOLE_BELOW_ANKLE + 0.007, 0.035) }), shadeOf(d.shoes, 0.55), `shin${side}`);
  }

  // 手臂：上臂（袖子）、前臂（袖子或捲起袖子露出皮膚）、手
  const sleeve = top.kind === 'cardigan' ? top.color : d.shirt;
  const foreColor = top.kind === 'rolled' ? d.skin : sleeve;
  for (const [side, s] of [['R', RIGHT], ['L', LEFT]]) {
    kit.add(segment(V(0, -0.012, 0), V(0, -B.upperArm, 0), 0.05 * w, { radial: 9, cap: 2 }), sleeve, `arm${side}`);
    kit.add(segment(V(0, 0, 0), V(0, -B.forearm, 0), 0.045 * w, { radial: 9, cap: 2 }), foreColor, `fore${side}`);
    if (top.kind === 'rolled') kit.add(place(G.torus(0.05 * w, 0.017, 6, 12), { at: V(0, -0.015, 0), rot: [Math.PI / 2, 0, 0] }), top.shade, `fore${side}`);
    if (top.kind === 'cardigan') kit.add(place(G.torus(0.046 * w, 0.012, 5, 12), { at: V(0, -B.forearm + 0.02, 0), rot: [Math.PI / 2, 0, 0] }), top.shade, `fore${side}`);
    kit.add(place(G.sphere(0.05, 10, 8), { at: V(0, -B.forearm - 0.035, 0.004), scale: [0.85, 1, 0.75] }), d.skin, `fore${side}`);
    kit.add(place(G.sphere(0.02, 7, 5), { at: V(-s * 0.03, -B.forearm - 0.02, 0.028) }), d.skin, `fore${side}`);
  }
  STAFF_PROPS[role]?.({ kit, bones, d, departmentColor });

  return {
    role,
    kind: 'staff',
    skeleton,
    kit,
    texture: { kind: 'staff', radius: r, body: d.skin, face: d.face, size: textureSize },
    shadowSize: 0.9,
    bounds: { center: V(0, 0.7, 0), radius: 0.95 },
    auxAxis: null,
    hipY,
  };
}

/** 工作人員骨架的角度（基本姿勢與每格動作共用）。get(name) 回傳通道值。 */
function applyStaffBones(bones, get, hipY) {
  bones.pelvis.position.y = hipY + get('hipY');
  bones.spine.rotation.set(get('spineX'), get('spineY'), get('spineZ'));
  bones.head.rotation.set(get('headX'), get('headY'), get('headZ'));
  bones.armR.rotation.set(get('armRx'), get('armRy'), get('armRz'));
  bones.armL.rotation.set(get('armLx'), get('armLy'), get('armLz'));
  bones.foreR.rotation.x = get('foreR');
  bones.foreL.rotation.x = get('foreL');
  bones.thighR.rotation.set(get('thighRx'), 0, get('thighRz'));
  bones.thighL.rotation.set(get('thighLx'), 0, get('thighLz'));
  bones.shinR.rotation.x = get('shinR');
  bones.shinL.rotation.x = get('shinL');
}

const STAFF_HAIR = {
  short(kit, surf, he, c, r, color) {
    // 短髮旁分：前額髮際較高、兩側到耳上、後面蓋到後腦
    const line = (lon) => {
      const a = Math.abs(lon);
      const front = 30 + 7 * Math.sin(lon * DEG);
      return a < 60 ? front - (front - 10) * (a / 60) ** 2 : a < 110 ? 10 - ((a - 60) / 50) * 18 : -8 - ((a - 110) / 70) * 30;
    };
    kit.add(hairCap(surf, line, (u) => 0.014 + 0.03 * Math.sin(u * Math.PI * 0.55)), color, 'head');
  },
  ponytail(kit, surf, he, c, r, color) {
    const line = (lon) => {
      const a = Math.abs(lon);
      return a < 70 ? 34 - 20 * (a / 70) ** 1.5 : a < 120 ? 14 - ((a - 70) / 50) * 40 : -26 - ((a - 120) / 60) * 10;
    };
    kit.add(hairCap(surf, line, (u) => 0.01 + 0.024 * Math.sin(u * Math.PI * 0.55)), color, 'head');
    // 中分的髮線
    kit.add(segment(surf(40, 0, 0.02), surf(80, 0, 0.032), 0.004, { radial: 4, cap: 1 }), shadeOf(color, 0.65), 'head');
    const tie = surf(8, 180, 0.03);
    kit.add(place(G.torus(0.03, 0.012, 5, 10), { at: tie, rot: [0.6, 0, 0] }), '#c9a43a', 'head');
    const tail = G.sphere(0.06, 10, 8);
    kit.add(place(tail, { at: tie.clone().add(V(0, -0.1, -0.035)), rot: [-0.35, 0, 0], scale: [0.9, 2.1, 0.8] }), color, 'head');
  },
  curly(kit, surf, he, c, r, color) {
    const line = (lon) => {
      const a = Math.abs(lon);
      return a < 70 ? 30 - 22 * (a / 70) ** 1.5 : a < 120 ? 8 - ((a - 70) / 50) * 20 : -12 - ((a - 120) / 60) * 14;
    };
    kit.add(hairCap(surf, line, () => 0.02), color, 'head');
    // 捲髮：用低面數的小球堆出蓬鬆的輪廓（位置固定，不使用亂數）
    const n = 30;
    for (let i = 0; i < n; i += 1) {
      const t = (i + 0.5) / n;
      const lon = ((i * 137.508) % 360) - 180;
      const lat = Math.max(line(lon) + 6, 90 - Math.acos(1 - t) / DEG * 1.15);
      const size = 0.048 + ((i * 7) % 5) * 0.004;
      const ico = new THREE.IcosahedronGeometry(size, 0);
      kit.add(place(ico, { at: surf(lat, lon, 0.022), rot: [i * 0.7, i * 1.3, 0] }), i % 3 === 0 ? shadeOf(color, 1.25) : color, 'head');
    }
  },
};

/** 頭髮的帽子形狀：從髮際線（隨經度變化）一路蓋到頭頂。 */
function hairCap(surf, line, thick) {
  const rows = 7;
  const cols = 28;
  const positions = [];
  for (let iu = 0; iu <= rows + 1; iu += 1) {
    const u = iu === 0 ? 0 : (iu - 1) / rows;
    for (let iv = 0; iv <= cols; iv += 1) {
      const lon = -180 + (360 * iv) / cols;
      const l0 = line(lon);
      const lat = l0 + (89.5 - l0) * u;
      const p = surf(lat, lon, iu === 0 ? -0.003 : thick(u));
      positions.push(p.x, p.y, p.z);
    }
  }
  const index = [];
  const w = cols + 1;
  for (let iu = 0; iu < rows + 1; iu += 1) {
    for (let iv = 0; iv < cols; iv += 1) {
      const p = iu * w + iv;
      index.push(p, p + 1, p + w, p + 1, p + w + 1, p + w);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

function staffGlasses(kit, surf, he, c, r, d) {
  const eye = d.face.open.find((s) => s.s === 'ellipse');
  const lens = [];
  for (const s of [-1, 1]) {
    const lat = Math.atan2(eye.cy, r) / DEG;
    const lon = (Math.atan2(s * Math.abs(eye.cx), r) / DEG);
    const at = surf(lat, lon, 0.016);
    lens.push(at);
    kit.add(orient(place(G.torus(0.032, 0.0055, 4, 14), { scale: [1.2, 0.82, 1] }), at, he.normal(lat, lon)), d.glasses, 'head');
    kit.add(tube([at.clone().add(V(s * 0.038, 0.004, -0.006)), surf(lat + 3, s * 60, 0.012), surf(lat + 4, s * 86, 0.01)], 0.004, { tubular: 6, radial: 3 }), d.glasses, 'head');
  }
  kit.add(segment(lens[0].clone().lerp(lens[1], 0.32).add(V(0, 0.006, 0.004)), lens[1].clone().lerp(lens[0], 0.32).add(V(0, 0.006, 0.004)), 0.004, { radial: 4, cap: 1 }), d.glasses, 'head');
}

function staffHeadset(kit, surf, c, r, h) {
  const band = [];
  for (let i = 0; i <= 8; i += 1) {
    const t = i / 8;
    band.push(surf(10 + 80 * Math.sin(Math.PI * t), (t < 0.5 ? -1 : 1) * 90, 0.045));
  }
  band[4] = surf(90, 0, 0.045);
  kit.add(tube(band, 0.008, { tubular: 16, radial: 4 }), h.band, 'head');
  // 單耳耳罩在角色右側（−x），麥克風伸到嘴邊
  const cup = surf(4, -90, 0.04);
  kit.add(place(G.cylinder(0.042, 0.042, 0.03, 12), { at: cup, rot: [0, 0, Math.PI / 2] }), h.cup, 'head');
  const mouth = surf(-26, -14, 0.02);
  kit.add(tube([cup.clone().add(V(-0.01, -0.02, 0.02)), surf(-18, -60, 0.03), surf(-26, -30, 0.026), mouth], 0.005, { tubular: 8, radial: 3 }), h.mic, 'head');
  kit.add(place(G.sphere(0.012, 6, 5), { at: mouth }), h.mic, 'head');
}

const STAFF_PROPS = {
  'staff-b'({ kit, bones, d }) {
    // 左手壓著一張文件（在桌上，跟著手移動）
    const hand = bones.foreL.localToWorld(V(0, -STAFF_BODY.forearm - 0.04, 0.01));
    kit.addWorld(place(new THREE.BoxGeometry(0.16, 0.004, 0.21), { at: hand.clone().add(V(-0.03, -0.035, 0.02)), rot: [0.05, 0.25, 0] }), '#fbf8f1', 'foreL');
    kit.addWorld(place(new THREE.BoxGeometry(0.12, 0.005, 0.012), { at: hand.clone().add(V(-0.03, -0.032, -0.05)), rot: [0.05, 0.25, 0] }), '#0e9594', 'foreL');
  },
  'staff-c'({ kit, bones }) {
    // 左手抱著一疊文件
    const hand = bones.foreL.localToWorld(V(0, -STAFF_BODY.forearm - 0.03, 0.02));
    const q = bones.foreL.getWorldQuaternion(new THREE.Quaternion());
    for (let i = 0; i < 3; i += 1) {
      kit.addWorld(place(new THREE.BoxGeometry(0.17, 0.22, 0.006), { at: hand.clone().add(V(-0.05, 0.02, 0.04 + i * 0.008).applyQuaternion(q)), quat: q.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2 - 0.2, 0, 0.1 * i))) }), i === 1 ? '#e8f4f3' : '#fbf8f1', 'foreL');
    }
  },
};

// ---------- 組合 ----------

let blobTexture = null;
export function sharedBlobTexture() {
  if (!blobTexture) {
    blobTexture = dataTexture(paintBlobShadow(64), 64, 64);
    blobTexture.colorSpace = THREE.NoColorSpace;
  }
  return blobTexture;
}

/** 每位角色的貼圖大小：球族 512×256；工作人員的臉比較小，256×128 就夠（省 3/4 記憶體）。 */
export const TEXTURE_SIZE = {
  mascot: { width: 512, height: 256 },
  staff: { width: 256, height: 128 },
};

function finish({ role, kind, skeleton, kit, texture, shadowSize, bounds, auxAxis, hipY }, far, { shadow = true } = {}) {
  const geometry = mergeGeometries(kit.parts, false);
  for (const g of kit.parts) g.dispose();
  const size = texture.size ?? TEXTURE_SIZE[kind];
  const paint = (face) => paintCastTexture({ ...texture, width: size.width, height: size.height, face });
  const textures = { open: dataTexture(paint(texture.face.open), size.width, size.height) };
  textures.closed = texture.face.closed ? dataTexture(paint(texture.face.closed), size.width, size.height) : textures.open;
  for (const t of new Set(Object.values(textures))) t.anisotropy = 4;
  const material = new THREE.MeshLambertMaterial({ map: textures.open, vertexColors: true });
  const mesh = new THREE.SkinnedMesh(geometry, material);
  mesh.name = `cast-${role}`;
  mesh.add(skeleton.list[0]);
  mesh.bind(new THREE.Skeleton(skeleton.list));
  mesh.boundingSphere = new THREE.Sphere(bounds.center, bounds.radius);
  mesh.castShadow = false;
  mesh.receiveShadow = true;

  const root = new THREE.Group();
  root.name = `cast-${role}-root`;
  root.add(mesh);

  // 遠距離簡化模型：同一副骨架、同一個材質（眨眼一起換），只換網格
  let farMesh = null;
  let farGeometry = null;
  if (far) {
    farGeometry = mergeGeometries(far.kit.parts, false);
    for (const g of far.kit.parts) g.dispose();
    farMesh = new THREE.SkinnedMesh(farGeometry, material);
    farMesh.name = `cast-${role}-far`;
    farMesh.bind(mesh.skeleton, mesh.bindMatrix);
    farMesh.boundingSphere = mesh.boundingSphere;
    farMesh.castShadow = false;
    farMesh.receiveShadow = true;
    farMesh.visible = false;
    root.add(farMesh);
  }

  let blob = null;
  if (shadow) {
    blob = new THREE.Mesh(
      new THREE.PlaneGeometry(shadowSize, shadowSize),
      new THREE.MeshBasicMaterial({ map: sharedBlobTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    );
    blob.name = `cast-${role}-shadow`;
    blob.rotation.x = -Math.PI / 2;
    blob.position.y = 0.012;
    blob.renderOrder = 1;
    root.add(blob);
  }

  const { bones } = skeleton;
  const auxQ = new THREE.Quaternion();
  let blinking = false;
  let lod = 'near';
  const textureBytes = new Set(Object.values(textures)).size * size.width * size.height * 4 * (4 / 3);
  const trianglesOf = (g) => Math.round(g.attributes.position.count / 3);
  return {
    role,
    kind,
    root,
    mesh,
    farMesh,
    bones,
    blob,
    shadowSize,
    textures,
    material,
    setBlink(closed) {
      if (closed === blinking) return;
      blinking = closed;
      material.map = closed ? textures.closed : textures.open;
    },
    /** 'near'：完整模型；'far'：簡化模型（沒有簡化模型時維持完整模型）。 */
    setLod(level) {
      if (!farMesh || level === lod) return;
      lod = level;
      mesh.visible = level === 'near';
      farMesh.visible = level === 'far';
    },
    get lod() {
      return farMesh ? lod : 'near';
    },
    /** 把通道陣列（castAnimator 的 pose）套到骨架上。 */
    applyPose(pose) {
      if (kind === 'mascot') {
        bones.bounce.position.y = pose[CH.lift];
        bones.base.scale.set(pose[CH.sxz], pose[CH.sy], pose[CH.sxz]);
        bones.body.rotation.set(pose[CH.lean], pose[CH.yaw], pose[CH.roll]);
        bones.armR.rotation.set(pose[CH.armRx], pose[CH.armRy], pose[CH.armRz]);
        bones.armL.rotation.set(pose[CH.armLx], pose[CH.armLy], pose[CH.armLz]);
        bones.legR.rotation.x = pose[CH.legR];
        bones.legL.rotation.x = pose[CH.legL];
        if (auxAxis) bones.aux.quaternion.copy(auxQ.setFromAxisAngle(auxAxis, pose[CH.aux]));
        bones.fx.scale.setScalar(Math.max(0.001, pose[CH.fx]));
      } else {
        applyStaffBones(bones, (name) => pose[CH[name]], hipY);
      }
    },
    stats() {
      return {
        meshes: blob ? 2 : 1,
        triangles: trianglesOf(geometry) + (blob ? 2 : 0),
        farTriangles: farGeometry ? trianglesOf(farGeometry) + (blob ? 2 : 0) : null,
        vertices: geometry.attributes.position.count,
        bones: skeleton.list.length,
        textureMB: Math.round((textureBytes / 1024 / 1024) * 100) / 100,
        geometryMB: Math.round((((geometry.attributes.position.count + (farGeometry?.attributes.position.count ?? 0)) * 4 * (3 + 3 + 2 + 3 + 4)
          + (geometry.attributes.position.count + (farGeometry?.attributes.position.count ?? 0)) * 2 * 4) / 1024 / 1024) * 100) / 100,
      };
    },
    dispose() {
      geometry.dispose();
      farGeometry?.dispose();
      for (const t of new Set(Object.values(textures))) t.dispose();
      material.dispose();
      blob?.geometry.dispose();
      blob?.material.dispose();
      mesh.skeleton.dispose();
    },
  };
}

/**
 * 建立一個角色模型。
 * @param {string} role 角色鍵：manager、部門 ID（data、schedule…）、staff-a/b/c
 * @param {{ color?: string, textureSize?: { width: number, height: number }, lod?: 'near' | 'both', shadow?: boolean }} options
 *   color：部門長用該部門、工作人員用schedule 部門在 company.json 的顏色（總管不需要）
 *   lod：'both' 另外建一個遠距離簡化模型（共用骨架與材質），用 setLod() 切換
 *   shadow：false 時不建立自己的地面影子（遊戲裡所有 NPC 共用一個影子網格）
 */
export function createCastModel(role, { color, textureSize, lod = 'near', shadow = true } = {}) {
  const kind = castKind(role);
  if (kind === 'mascot' && MASCOTS[role].tones === 'department' && !color) throw new Error(`${role} 需要部門色`);
  if (kind === 'staff' && !color) throw new Error(`${role} 需要部門色（識別證掛繩）`);
  const build = () => (kind === 'mascot'
    ? buildMascot(role, MASCOTS[role], color, textureSize)
    : buildStaff(role, STAFF[role], color, textureSize));
  const near = build();
  let far = null;
  if (lod === 'both') {
    detail = FAR_DETAIL;
    try {
      far = build();
    } finally {
      detail = 1;
    }
  }
  return finish(near, far, { shadow });
}
