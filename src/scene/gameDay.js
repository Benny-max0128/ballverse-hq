// 第 6C 階段：比賽日的球場燈。今天（台灣日期）在 gameDays 裡時，兩盞場邊路燈亮起：
// 不受光的發亮燈面、燈頭旁的光暈，加上地面與光束的貼片。全部是發光材質，不增加任何真實光源，也不影響陰影。
// 兩盞燈合成一個網格、共用一張小貼圖；材質是半透明雙面，Three.js 會分正反面各畫一次，所以亮燈時多兩次繪製呼叫。
// 不是比賽日時 visible 為 false，和原本完全一樣。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { VIEW_DIRECTION } from './camera.js';
import { GROUND, OUTDOOR } from './layout.js';

/** 路燈燈面相對立柱的位置（和 props/outdoor.js 的 streetLamp 一致：燈頭在正面 0.7 m、離地 3.92 m）。 */
export const LAMP_HEAD = { forward: 0.7, height: 3.92, width: 0.34, depth: 0.5 };
const FORWARD = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] };

/** 兩盞路燈燈面中心的位置（建築座標）；直接讀 layout.js 的路燈，搬動路燈時跟著走。 */
export function lampHeads() {
  return OUTDOOR.filter((item) => item.prop === 'streetLamp').map((item) => {
    const [x1, z1, x2, z2] = item.rect;
    const [dx, dz] = FORWARD[item.face];
    return {
      id: item.id,
      x: (x1 + x2) / 2 + dx * LAMP_HEAD.forward,
      y: (item.y ?? 0) + LAMP_HEAD.height,
      z: (z1 + z2) / 2 + dz * LAMP_HEAD.forward,
    };
  });
}

const TEXTURE = 256;
/** 貼圖分成三塊（px）：左上全白（燈面）、左下光暈、右半光束。 */
const CELLS = {
  solid: { x: 8, y: 8, w: 16, h: 16 },
  glow: { x: 0, y: 128, w: 128, h: 128 },
  beam: { x: 128, y: 0, w: 128, h: 256 },
};

function glowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = TEXTURE;
  canvas.height = TEXTURE;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, TEXTURE, TEXTURE);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 32, 32);
  const { glow, beam } = CELLS;
  const cx = glow.x + glow.w / 2;
  const cy = glow.y + glow.h / 2;
  const radial = ctx.createRadialGradient(cx, cy, 0, cx, cy, glow.w / 2 - 2);
  radial.addColorStop(0, 'rgba(255,255,255,0.95)');
  radial.addColorStop(0.35, 'rgba(255,255,255,0.5)');
  radial.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = radial;
  ctx.fillRect(glow.x, glow.y, glow.w, glow.h);
  // 光束：上亮下淡，左右邊緣柔和
  for (let i = 0; i < beam.w; i += 1) {
    const edge = Math.sin((i / (beam.w - 1)) * Math.PI);
    const line = ctx.createLinearGradient(0, beam.y, 0, beam.y + beam.h);
    line.addColorStop(0, `rgba(255,255,255,${(0.5 * edge).toFixed(3)})`);
    line.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = line;
    ctx.fillRect(beam.x + i, beam.y, 1, beam.h);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** 把整個幾何的 UV 對到貼圖上的一塊，並塗上顏色與透明度。 */
function dress(geometry, cell, color, alpha) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i += 1) {
    uv.setXY(i, (cell.x + uv.getX(i) * cell.w) / TEXTURE, 1 - (cell.y + (1 - uv.getY(i)) * cell.h) / TEXTURE);
  }
  const c = new THREE.Color(color);
  const colors = new Float32Array(uv.count * 4);
  for (let i = 0; i < uv.count; i += 1) colors.set([c.r, c.g, c.b, alpha], i * 4);
  g.setAttribute('color', new THREE.BufferAttribute(colors, 4));
  return g;
}

/** 面向固定等角鏡頭的平面（鏡頭方向不變，不需要每格轉向）。 */
function facing(width, height, x, y, z) {
  const g = new THREE.PlaneGeometry(width, height);
  const look = new THREE.Matrix4().lookAt(VIEW_DIRECTION, new THREE.Vector3(), new THREE.Vector3(0, 1, 0));
  g.applyMatrix4(look);
  g.translate(x, y, z);
  return g;
}

/** 立著的光束：上窄下寬的梯形，只繞垂直軸轉向鏡頭。 */
function beamShape(top, bottom, x, yTop, yBottom, z) {
  const g = new THREE.PlaneGeometry(1, 1);
  const pos = g.attributes.position;
  const side = new THREE.Vector3(1, 0, -1).normalize();
  for (let i = 0; i < pos.count; i += 1) {
    const upper = pos.getY(i) > 0;
    const half = (upper ? top : bottom) * Math.sign(pos.getX(i)) * 0.5;
    pos.setXYZ(i, x + side.x * half, upper ? yTop : yBottom, z + side.z * half);
  }
  return g;
}

const WARM = '#ffe08a';
const WHITE = '#fff8dc';

/** 建立比賽日的燈；預設不亮。 */
export function createGameDayLights() {
  const texture = glowTexture();
  const material = new THREE.MeshBasicMaterial({ map: texture, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const floor = GROUND.court + 0.02;
  const parts = [];
  for (const head of lampHeads()) {
    // 地面的光：在燈下方往球場內偏一點
    const pool = new THREE.PlaneGeometry(6.4, 5.4);
    pool.rotateX(-Math.PI / 2);
    pool.translate(head.x, floor, head.z - 2.1);
    parts.push(dress(pool, CELLS.glow, WARM, 0.55));
    parts.push(dress(beamShape(0.5, 3.4, head.x, head.y - 0.02, floor + 0.05, head.z - 0.5), CELLS.beam, WARM, 0.75));
    // 燈面：比原本的燈罩底面大一點，從鏡頭看得到側面
    const bulb = new THREE.BoxGeometry(LAMP_HEAD.width + 0.1, 0.1, LAMP_HEAD.depth + 0.12);
    bulb.translate(head.x, head.y - 0.03, head.z);
    parts.push(dress(bulb, CELLS.solid, WHITE, 1));
    // 光暈往鏡頭反方向退一點：燈罩整個在光暈前面，不會切出一條線
    const back = VIEW_DIRECTION.clone().multiplyScalar(-0.7);
    parts.push(dress(facing(2.7, 2.7, head.x + back.x, head.y + back.y, head.z + back.z), CELLS.glow, WARM, 0.95));
  }
  const mesh = new THREE.Mesh(mergeGeometries(parts, false), material);
  for (const part of parts) part.dispose();
  mesh.name = 'game-day-lights';
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.renderOrder = 3;
  mesh.visible = false;
  return {
    mesh,
    get on() {
      return mesh.visible;
    },
    set(on) {
      mesh.visible = Boolean(on);
    },
    dispose() {
      mesh.geometry.dispose();
      material.dispose();
      texture.dispose();
    },
  };
}
