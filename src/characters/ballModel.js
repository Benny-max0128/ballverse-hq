// 球球模型：全部用 Three.js 幾何體組裝，不使用外部模型或外部材質。
//
// 階層：
//   root（位置、朝向）
//   ├─ bounce（彈跳高度）
//   │   ├─ bodyBase（腳下的縮放基準點，壓扁時底部不離地）
//   │   │   └─ bodyTilt（球心，前傾）→ 球身、頭帶
//   │   ├─ arms[左, 右]（肩膀樞紐）
//   │   └─ legs[左, 右]（髖部樞紐，含球鞋）
//   └─ blob（地面圓形影子，不進陰影貼圖）
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ARM, BODY, HEADBAND, LEG, PALETTE, SHOE } from './ballDesign.js';
import { paintBallTextures, paintBlobShadow } from './ballTexture.js';

const R = BODY.radius;
const BODY_BOTTOM = BODY.centerY - R;

function dataTexture(pixels, width, height) {
  const texture = new THREE.DataTexture(pixels, width, height, THREE.RGBAFormat);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

/** 幾何體加上單一頂點色，方便多個零件合併成一次繪製。 */
function painted(geometry, color) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  if (g !== geometry) geometry.dispose();
  g.deleteAttribute('uv');
  const c = new THREE.Color(color);
  const colors = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < colors.length; i += 3) {
    colors[i] = c.r;
    colors[i + 1] = c.g;
    colors[i + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

function placed(geometry, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1 } = {}) {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(sx, sy, sz),
  );
  geometry.applyMatrix4(m);
  return geometry;
}

function merge(parts) {
  const merged = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  return merged;
}

/** 頭帶：沿球面的厚環，邊緣圓潤，中間兩道較深的羅紋。 */
function headbandGeometry() {
  const { fromLatitude: a, toLatitude: b, thickness: t, radialSegments } = HEADBAND;
  const rad = (deg) => (deg * Math.PI) / 180;
  const point = (latDeg, radius) => new THREE.Vector2(radius * Math.cos(rad(latDeg)), radius * Math.sin(rad(latDeg)));
  const profile = [point(a, R - 0.006), point(a - 0.4, R + t * 0.55), point(a + 0.8, R + t * 0.92)];
  const steps = 12;
  for (let s = 1; s < steps; s += 1) profile.push(point(a + 0.8 + ((b - a - 1.6) * s) / steps, R + t));
  profile.push(point(b - 0.8, R + t * 0.92), point(b + 0.4, R + t * 0.55), point(b, R - 0.006));
  const geometry = new THREE.LatheGeometry(profile, radialSegments);
  geometry.deleteAttribute('uv');
  const base = new THREE.Color(PALETTE.headband);
  const rib = new THREE.Color(PALETTE.headbandRib);
  const positions = geometry.attributes.position;
  const colors = new Float32Array(positions.count * 3);
  const ribs = [a + (b - a) / 3, a + ((b - a) * 2) / 3];
  for (let i = 0; i < positions.count; i += 1) {
    const x = positions.getX(i);
    const y = positions.getY(i);
    const z = positions.getZ(i);
    const lat = (Math.atan2(y, Math.hypot(x, z)) * 180) / Math.PI;
    const c = ribs.some((r) => Math.abs(lat - r) < 0.9) ? rib : base;
    colors.set([c.r, c.g, c.b], i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.rotateX(rad(HEADBAND.tiltDeg)); // 前低後高
  return geometry;
}

/** 手臂：從肩膀伸出的短膠囊，加上圓手套。座標相對肩膀。 */
function armGeometry(side) {
  const hand = new THREE.Vector3(side * ARM.hand.x, ARM.hand.y, ARM.hand.z);
  const dir = hand.clone().normalize();
  const arm = new THREE.CapsuleGeometry(ARM.radius, ARM.length, 4, 10);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  arm.applyQuaternion(q);
  arm.translate(...hand.clone().multiplyScalar(0.42).toArray());
  const palm = new THREE.SphereGeometry(ARM.handRadius, 14, 10);
  palm.translate(hand.x, hand.y, hand.z);
  const t = ARM.thumb;
  const thumb = new THREE.SphereGeometry(t.r, 10, 8);
  thumb.translate(hand.x + side * t.x, hand.y + t.y, hand.z + t.z);
  return merge([painted(arm, PALETTE.limb), painted(palm, PALETTE.limb), painted(thumb, PALETTE.limb)]);
}

/** 短腿＋厚底籃球鞋（黑色鞋面、米白鞋頭與鞋底）。座標相對髖部，鞋底在 y = −hipY。 */
function legGeometry() {
  const floor = -LEG.hipY;
  const { width: w, length: l, soleHeight: sh, upperHeight: uh, forward: f } = SHOE;
  const parts = [];
  const leg = new THREE.CapsuleGeometry(LEG.radius, 0.05, 4, 10);
  parts.push(painted(placed(leg, { y: -0.05 }), PALETTE.limb));
  parts.push(painted(placed(new RoundedBoxGeometry(w + 0.012, sh, l, 2, 0.024), { y: floor + sh / 2, z: f }), PALETTE.shoeSole));
  parts.push(painted(placed(new THREE.BoxGeometry(w + 0.016, 0.014, l + 0.004), { y: floor + 0.007, z: f }), PALETTE.shoeRubber));
  parts.push(painted(placed(new RoundedBoxGeometry(w, uh, l * 0.8, 2, 0.04), { y: floor + sh + uh / 2 - 0.006, z: f - 0.022 }), PALETTE.shoeUpper));
  parts.push(painted(placed(new RoundedBoxGeometry(w * 0.94, uh * 0.45, l * 0.28, 2, 0.026), { y: floor + sh + uh * 0.2, z: f + l * 0.35 }), PALETTE.shoeCream));
  parts.push(painted(placed(new THREE.TorusGeometry(0.062, 0.016, 6, 18), { y: floor + sh + uh - 0.004, z: f - 0.05, rx: Math.PI / 2 }), PALETTE.shoeCream));
  for (const dz of [0.02, 0.065]) {
    parts.push(painted(placed(new RoundedBoxGeometry(w * 0.62, 0.014, 0.022, 1, 0.006), { y: floor + sh + uh - 0.002, z: f + dz }), PALETTE.shoeCream));
  }
  return merge(parts);
}

/**
 * 建立球球模型。
 * @param {{ textureSize?: { width: number, height: number } }} [options]
 */
export function createBallModel({ textureSize = { width: 1024, height: 512 } } = {}) {
  const paint = paintBallTextures(textureSize);
  const textures = {
    open: dataTexture(paint.open, paint.width, paint.height),
    closed: dataTexture(paint.closed, paint.width, paint.height),
  };
  const bodyMaterial = new THREE.MeshLambertMaterial({ map: textures.open });
  const partMaterial = new THREE.MeshLambertMaterial({ vertexColors: true });

  const root = new THREE.Group();
  root.name = 'ball-character';
  const bounce = new THREE.Group();
  root.add(bounce);

  const bodyBase = new THREE.Group();
  bodyBase.position.y = BODY_BOTTOM;
  bounce.add(bodyBase);
  const bodyTilt = new THREE.Group();
  bodyTilt.position.y = R;
  bodyBase.add(bodyTilt);
  const body = new THREE.Mesh(new THREE.SphereGeometry(R, BODY.widthSegments, BODY.heightSegments), bodyMaterial);
  body.name = 'ball-body';
  const headband = new THREE.Mesh(headbandGeometry(), partMaterial);
  headband.name = 'ball-headband';
  bodyTilt.add(body, headband);

  const arms = [-1, 1].map((side) => {
    const pivot = new THREE.Group();
    pivot.add(Object.assign(new THREE.Mesh(armGeometry(side), partMaterial), { name: `ball-arm-${side < 0 ? 'left' : 'right'}` }));
    pivot.position.set(side * ARM.shoulder.x, BODY_BOTTOM + R + ARM.shoulder.y, ARM.shoulder.z);
    bounce.add(pivot);
    return pivot;
  });
  const legGeom = legGeometry();
  const legs = [-1, 1].map((side) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * LEG.hipX, LEG.hipY, 0);
    pivot.add(Object.assign(new THREE.Mesh(legGeom, partMaterial), { name: `ball-leg-${side < 0 ? 'left' : 'right'}` }));
    bounce.add(pivot);
    return pivot;
  });

  const blobTexture = dataTexture(paintBlobShadow(64), 64, 64);
  blobTexture.colorSpace = THREE.NoColorSpace;
  const blob = new THREE.Mesh(
    new THREE.PlaneGeometry(1.1, 1.1),
    new THREE.MeshBasicMaterial({ map: blobTexture, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  );
  blob.name = 'ball-shadow';
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.012;
  blob.renderOrder = 1;
  root.add(blob);

  // 場景陰影是靜態貼圖：球球不投影，但會接收場景陰影。
  root.traverse((object) => {
    if (object.isMesh) {
      object.castShadow = false;
      object.receiveShadow = object !== blob;
    }
  });

  let blinking = false;
  const model = {
    root,
    bounce,
    bodyBase,
    bodyTilt,
    body,
    headband,
    arms,
    legs,
    blob,
    setBlink(closed) {
      if (closed === blinking) return;
      blinking = closed;
      bodyMaterial.map = closed ? textures.closed : textures.open;
    },
    /** 繪製呼叫與三角形數（每個網格一次繪製）。 */
    stats() {
      let meshes = 0;
      let triangles = 0;
      root.traverse((object) => {
        if (!object.isMesh) return;
        meshes += 1;
        const g = object.geometry;
        triangles += (g.index ? g.index.count : g.attributes.position.count) / 3;
      });
      return { meshes, triangles: Math.round(triangles) };
    },
    dispose() {
      const geometries = new Set();
      root.traverse((object) => object.isMesh && geometries.add(object.geometry));
      for (const g of geometries) g.dispose();
      textures.open.dispose();
      textures.closed.dispose();
      blobTexture.dispose();
      bodyMaterial.dispose();
      partMaterial.dispose();
      blob.material.dispose();
    },
  };
  return model;
}

export const BODY_LAYOUT = { bottom: BODY_BOTTOM, radius: R };
