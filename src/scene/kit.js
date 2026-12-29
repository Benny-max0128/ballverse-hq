// 建模共用工具：材質與幾何快取、基本零件。所有道具都以這些零件組成，
// 最後由 bakeStatic 依材質合併，減少手機的繪製次數。
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const materials = new Map();
const geometries = new Map();

/** 共用的受光材質（low-poly 平面著色）。 */
export function mat(color, { flat = true } = {}) {
  const key = `lambert:${color}:${flat}`;
  if (!materials.has(key)) {
    materials.set(key, new THREE.MeshLambertMaterial({ color, flatShading: flat }));
  }
  return materials.get(key);
}

/** 不受光的發亮材質（螢幕、燈）。 */
export function glow(color) {
  const key = `basic:${color}`;
  if (!materials.has(key)) materials.set(key, new THREE.MeshBasicMaterial({ color }));
  return materials.get(key);
}

/** 貼圖材質：每張貼圖各自一份。 */
export function textured(texture, { lit = false } = {}) {
  return lit
    ? new THREE.MeshLambertMaterial({ map: texture })
    : new THREE.MeshBasicMaterial({ map: texture });
}

function cached(key, create) {
  if (!geometries.has(key)) geometries.set(key, create());
  return geometries.get(key);
}

const r2 = (value) => Math.round(value * 1000) / 1000;

function mesh(geometry, material, { cast = true, receive = true } = {}) {
  const m = new THREE.Mesh(geometry, material);
  m.castShadow = cast;
  m.receiveShadow = receive;
  return m;
}

/** 方塊，y 為底面高度。 */
export function box(parent, w, h, d, color, x = 0, y = 0, z = 0, options = {}) {
  const geometry = cached(`box:${r2(w)}:${r2(h)}:${r2(d)}`, () => new THREE.BoxGeometry(w, h, d));
  const material = typeof color === 'string' ? mat(color) : color;
  const m = mesh(geometry, material, options);
  m.position.set(x, y + h / 2, z);
  parent.add(m);
  return m;
}

/** 圓角方塊：用在沙發、椅墊、手機等需要柔和輪廓的地方。 */
export function soft(parent, w, h, d, color, x = 0, y = 0, z = 0, radius = 0.06, options = {}) {
  const r = Math.min(radius, w / 2.01, h / 2.01, d / 2.01);
  const geometry = cached(`soft:${r2(w)}:${r2(h)}:${r2(d)}:${r2(r)}`, () => new RoundedBoxGeometry(w, h, d, 1, r));
  const material = typeof color === 'string' ? mat(color) : color;
  const m = mesh(geometry, material, options);
  m.position.set(x, y + h / 2, z);
  parent.add(m);
  return m;
}

/** 圓柱或圓錐，y 為底面高度。 */
export function cyl(parent, rTop, rBottom, h, color, x = 0, y = 0, z = 0, segments = 8, options = {}) {
  const geometry = cached(`cyl:${r2(rTop)}:${r2(rBottom)}:${r2(h)}:${segments}`, () =>
    new THREE.CylinderGeometry(rTop, rBottom, h, segments));
  const material = typeof color === 'string' ? mat(color) : color;
  const m = mesh(geometry, material, options);
  m.position.set(x, y + h / 2, z);
  parent.add(m);
  return m;
}

/** 低面數球體（樹叢、籃球、扭蛋）。 */
export function ball(parent, radius, color, x = 0, y = 0, z = 0, detail = 0, options = {}) {
  const geometry = cached(`ico:${r2(radius)}:${detail}`, () => new THREE.IcosahedronGeometry(radius, detail));
  const material = typeof color === 'string' ? mat(color) : color;
  const m = mesh(geometry, material, options);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

/** 圓環（環形燈、籃框）。 */
export function ring(parent, radius, tube, color, x = 0, y = 0, z = 0, segments = 16, options = {}) {
  const geometry = cached(`torus:${r2(radius)}:${r2(tube)}:${segments}`, () =>
    new THREE.TorusGeometry(radius, tube, 4, segments));
  const material = typeof color === 'string' ? mat(color) : color;
  const m = mesh(geometry, material, options);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

/** 平面（貼圖螢幕、地面線條）。預設朝 +z。 */
export function plane(parent, w, h, material, x = 0, y = 0, z = 0, options = { cast: false, receive: false }) {
  const geometry = cached(`plane:${r2(w)}:${r2(h)}`, () => new THREE.PlaneGeometry(w, h));
  const m = mesh(geometry, material, options);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

/** 由 2D 形狀擠出的立體（愛心、對話框）。 */
export function extrude(parent, shape, depth, color, options = {}) {
  const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 6 });
  const material = typeof color === 'string' ? mat(color) : color;
  const m = mesh(geometry, material, options);
  parent.add(m);
  return m;
}

/** 低面數盆栽：花盆＋層疊葉叢。 */
export function plantPot(parent, x, z, scale = 1, potColor = '#c97b4a') {
  cyl(parent, 0.22 * scale, 0.17 * scale, 0.42 * scale, potColor, x, 0, z, 7);
  cyl(parent, 0.2 * scale, 0.2 * scale, 0.04 * scale, '#5a3a22', x, 0.4 * scale, z, 7);
  const leaves = ['#3f8f4e', '#4fa35c', '#367a43'];
  ball(parent, 0.34 * scale, leaves[0], x, 0.78 * scale, z, 0);
  ball(parent, 0.26 * scale, leaves[1], x + 0.14 * scale, 1.02 * scale, z - 0.05 * scale, 0);
  ball(parent, 0.22 * scale, leaves[2], x - 0.12 * scale, 1.12 * scale, z + 0.08 * scale, 0);
}

/**
 * 把群組內所有靜態網格依材質合併成少數幾個網格，並釋放原本的零件。
 * 帶有 userData.dynamic 的物件會保留原樣。
 */
const sharedMaterials = new Map();

/** 合併後共用的材質：同一種類、同一張貼圖只留一份，顏色改由頂點提供。 */
function sharedMaterial(source) {
  const lambert = source.isMeshLambertMaterial;
  const key = `${lambert ? 'lambert' : 'basic'}:${source.map?.uuid ?? ''}:${source.flatShading}`;
  if (!sharedMaterials.has(key)) {
    const options = { vertexColors: true, map: source.map ?? null };
    sharedMaterials.set(key, lambert
      ? new THREE.MeshLambertMaterial({ ...options, flatShading: source.flatShading })
      : new THREE.MeshBasicMaterial(options));
  }
  return sharedMaterials.get(key);
}

/** 透明或線框材質保留原樣，其餘都能改用頂點顏色合併。 */
const canShare = (material) =>
  (material.isMeshLambertMaterial || material.isMeshBasicMaterial) && !material.transparent && !material.wireframe;

export function bakeStatic(root) {
  root.updateMatrixWorld(true);
  const buckets = new Map();
  const keep = [];
  root.traverse((object) => {
    if (!object.isMesh) return;
    if (object.userData.dynamic) {
      keep.push(object);
      return;
    }
    const shared = canShare(object.material);
    const material = shared ? sharedMaterial(object.material) : object.material;
    const key = `${material.uuid}:${object.castShadow}:${object.receiveShadow}`;
    if (!buckets.has(key)) {
      buckets.set(key, { material, cast: object.castShadow, receive: object.receiveShadow, parts: [] });
    }
    const geometry = object.geometry.index ? object.geometry.toNonIndexed() : object.geometry.clone();
    for (const name of Object.keys(geometry.attributes)) {
      if (!['position', 'normal', 'uv'].includes(name)) geometry.deleteAttribute(name);
    }
    if (!geometry.attributes.uv) {
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(geometry.attributes.position.count * 2), 2));
    }
    if (shared) {
      const { r, g, b } = object.material.color;
      const count = geometry.attributes.position.count;
      const colors = new Float32Array(count * 3);
      for (let i = 0; i < count; i += 1) colors.set([r, g, b], i * 3);
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    }
    geometry.clearGroups();
    geometry.applyMatrix4(object.matrixWorld);
    buckets.get(key).parts.push(geometry);
  });

  const baked = new THREE.Group();
  baked.name = 'baked-static';
  for (const { material, cast, receive, parts } of buckets.values()) {
    const merged = mergeGeometries(parts, false);
    for (const part of parts) part.dispose();
    const m = new THREE.Mesh(merged, material);
    m.castShadow = cast;
    m.receiveShadow = receive;
    m.matrixAutoUpdate = false;
    baked.add(m);
  }
  for (const object of keep) {
    object.updateMatrixWorld(true);
    const clone = object.clone();
    clone.matrix.copy(object.matrixWorld);
    clone.matrix.decompose(clone.position, clone.quaternion, clone.scale);
    baked.add(clone);
  }
  for (const geometry of geometries.values()) geometry.dispose();
  geometries.clear();
  return baked;
}
