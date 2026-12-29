// 建築本體：地基、地板、牆、門框、入口與室外球場。
import * as THREE from 'three';
import { box, cyl, ball, glow, mat, plane, soft, textured } from './kit.js';
import {
  AREAS, BUILDING, COURT, COURT_BORDER, DIORAMA, ENTRANCE, GROUND, HEDGES, PATH, RAMP, RAMP_CURBS, ROOMS, TREES, WALL,
  getDoorPosts, getWalls,
} from './layout.js';
import { COLORS, FLOORS } from './theme.js';
import { entranceTexture, planksTexture, tilesTexture } from './textures.js';

const FLOOR_Y = GROUND.floor;

function floorMaterial(kind, cache) {
  const spec = FLOORS[kind];
  if (!spec.texture) return mat(spec.color, { flat: false });
  if (!cache[spec.texture]) cache[spec.texture] = spec.texture === 'planks' ? planksTexture() : tilesTexture();
  cache[`material:${kind}`] ??= new THREE.MeshLambertMaterial({ color: spec.color, map: cache[spec.texture] });
  return cache[`material:${kind}`];
}

/** 地板平面，UV 以公尺換算，讓紋理在大小房間的比例一致。 */
function floor(parent, x, z, w, d, material, tile = 2) {
  const geometry = new THREE.PlaneGeometry(w, d);
  const uv = geometry.attributes.uv;
  for (let i = 0; i < uv.count; i += 1) uv.setXY(i, (uv.getX(i) * w) / tile, (uv.getY(i) * d) / tile);
  const m = new THREE.Mesh(geometry, material);
  m.rotation.x = -Math.PI / 2;
  m.position.set(x + w / 2, FLOOR_Y, z + d / 2);
  m.receiveShadow = true;
  parent.add(m);
}

function wallPiece(parent, [x1, z1, x2, z2], h, color, trimColor) {
  const w = x2 - x1;
  const d = z2 - z1;
  const cx = (x1 + x2) / 2;
  const cz = (z1 + z2) / 2;
  box(parent, w, h, d, color, cx, 0, cz);
  box(parent, w + 0.02, 0.12, d + 0.02, COLORS.baseboard, cx, 0, cz);
  if (trimColor) box(parent, w + 0.04, 0.07, d + 0.04, trimColor, cx, h, cz);
}

export function buildBuilding(data, colorOf) {
  const group = new THREE.Group();
  group.name = 'building';
  const textureCache = {};
  const { width: W, depth: D } = BUILDING;

  // 地基
  box(group, W + 1.2, 0.3, D + 1.2, COLORS.plinth, W / 2, -0.3, D / 2, { cast: false });
  box(group, W + 0.8, 0.02, D + 0.8, '#8a6243', W / 2, -0.02, D / 2, { cast: false });

  // 地板：房間、走道、大廳
  for (const room of ROOMS) {
    const spec = FLOORS[room.floor];
    floor(group, room.x, room.z, room.w, room.d, floorMaterial(room.floor, textureCache), spec.tile);
  }
  for (const area of AREAS) {
    const kind = area.kind === 'lobby' ? 'lobby' : 'corridor';
    floor(group, area.x, area.z, area.w, area.d, floorMaterial(kind, textureCache), FLOORS[kind].tile);
  }

  // 牆
  for (const wall of getWalls()) {
    const trim = wall.roomId ? colorOf(wall.roomId) : wall.kind === 'tall' ? '#8a5a3a' : null;
    const color = wall.kind === 'tall' ? COLORS.wall : COLORS.wallSide;
    wallPiece(group, wall.rect, wall.h, color, trim);
  }
  // 高外牆頂部的木飾條
  box(group, W + 0.6, 0.1, 0.4, COLORS.baseboard, W / 2, WALL.tall, -0.15);
  box(group, 0.4, 0.1, D + 0.3, COLORS.baseboard, -0.15, WALL.tall, D / 2);

  // 門框立柱（部門主色頂蓋）
  for (const post of getDoorPosts()) {
    const [x1, z1, x2, z2] = post.rect;
    const cx = (x1 + x2) / 2;
    const cz = (z1 + z2) / 2;
    box(group, x2 - x1, post.h, z2 - z1, '#efe6d8', cx, 0, cz);
    box(group, x2 - x1 + 0.06, 0.12, z2 - z1 + 0.06, colorOf(post.roomId), cx, post.h, cz);
  }

  buildEntrance(group, data);
  buildOutdoor(group);
  return group;
}

function buildEntrance(group, data) {
  const cx = (ENTRANCE.from + ENTRANCE.to) / 2;
  const z = BUILDING.depth + 0.2;
  const width = ENTRANCE.to - ENTRANCE.from + 1.6;
  box(group, width, 0.12, 1.4, '#4a2c1d', cx, 2.4, z + 0.3);
  const sign = plane(group, width - 0.2, (width - 0.2) / 5.33, textured(entranceTexture(`${data.company.name} 總部`)), cx, 2.0, z + 1.0);
  sign.rotation.x = -0.12;
  box(group, width - 0.1, 0.06, 0.08, '#4a2c1d', cx, 1.62, z + 0.97);
}

function buildOutdoor(group) {
  const { x1, z1, x2, z2 } = COURT;
  // 草地底座：做成有厚度的模型台，畫面邊緣看起來是刻意的立體透視模型
  const base = DIORAMA;
  const bw = base.x2 - base.x1;
  const bd = base.z2 - base.z1;
  const bx = (base.x1 + base.x2) / 2;
  const bz = (base.z1 + base.z2) / 2;
  box(group, bw, 0.25, bd, COLORS.ground, bx, GROUND.grass - 0.25, bz, { cast: false });
  box(group, bw - 0.1, 1.1, bd - 0.1, COLORS.soil, bx, -1.66, bz, { cast: false });
  box(group, bw + 0.04, 0.06, bd + 0.04, COLORS.groundDark, bx, -0.62, bz, { cast: false });
  // 主入口到球場的步道
  box(group, PATH.x2 - PATH.x1, 0.05, PATH.z2 - PATH.z1 + 0.2, COLORS.path, (PATH.x1 + PATH.x2) / 2, GROUND.path - 0.05, (PATH.z1 + PATH.z2) / 2, { cast: false });
  buildRamp(group);

  // 球場地面與外框
  const b = COURT_BORDER;
  box(group, x2 - x1 + 2 * b, 0.08, z2 - z1 + 2 * b, COLORS.courtEdge, (x1 + x2) / 2, GROUND.courtEdge - 0.08, (z1 + z2) / 2, { cast: false });
  box(group, x2 - x1, 0.1, z2 - z1, COLORS.court, (x1 + x2) / 2, GROUND.court - 0.1, (z1 + z2) / 2, { cast: false });
  buildCourtLines(group);

  // 周邊樹木與標示「建築後方不開放」的矮樹籬
  for (const t of TREES) tree(group, t.x, t.z, t.s);
  for (const hedge of HEDGES) buildHedge(group, hedge);
}

/** 主入口緩坡：三角柱，頂面從地基頂面平順降到步道；兩側矮緣石。 */
function buildRamp(group) {
  const { x1, x2, z1, z2, top, bottom } = RAMP;
  const A = [x1, top, z1];
  const B = [x2, top, z1];
  const C = [x1, bottom, z2];
  const D = [x2, bottom, z2];
  const E = [x1, bottom, z1];
  const F = [x2, bottom, z1];
  const faces = [A, C, D, A, D, B, A, B, F, A, F, E, A, E, C, B, D, F];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(faces.flat(), 3));
  geometry.computeVertexNormals();
  const ramp = new THREE.Mesh(geometry, mat(COLORS.ramp));
  ramp.receiveShadow = true;
  group.add(ramp);
  for (const curb of RAMP_CURBS) {
    const [cx1, cz1, cx2, cz2] = curb.rect;
    box(group, cx2 - cx1, curb.h, cz2 - cz1, COLORS.curb, (cx1 + cx2) / 2, GROUND.grass, (cz1 + cz2) / 2);
  }
}

/** 矮樹籬：圓角綠色長條＋頂部一排低面數樹叢。 */
function buildHedge(group, { rect: [x1, z1, x2, z2], h }) {
  const w = x2 - x1;
  const d = z2 - z1;
  const cx = (x1 + x2) / 2;
  const cz = (z1 + z2) / 2;
  soft(group, w, h, d, COLORS.hedge, cx, GROUND.grass, cz, 0.18);
  const count = Math.max(2, Math.round(w / 0.8));
  for (let i = 0; i < count; i += 1) {
    const x = x1 + ((i + 0.5) * w) / count;
    ball(group, 0.3 + (i % 2) * 0.05, i % 2 ? COLORS.hedgeLight : COLORS.hedge, x, GROUND.grass + h - 0.02, cz, 0);
  }
}

/**
 * 半場：外框、中線半圓、禁區、罰球圈、三分線，全部是平貼地面的白線。
 * 底線在西側（x1），u 為離底線的距離，v 為沿底線方向、以球場中心為 0。
 */
function buildCourtLines(group) {
  const { x1, z1, x2, z2 } = COURT;
  const cz = (z1 + z2) / 2;
  const y = -0.17;
  const line = 0.08;
  const white = mat(COLORS.courtLine, { flat: false });
  const flat = (du, dv, u, v, material = white, lift = 0) => {
    const m = plane(group, du, dv, material, x1 + u, y + lift, cz + v, { cast: false, receive: true });
    m.rotation.x = -Math.PI / 2;
    return m;
  };
  // RingGeometry 平放後，角度 θ 指向世界方向 (cos θ, -sin θ)，也就是 (+u, -v)。
  const arc = (radius, u, v, start, length, material = white) => {
    const m = new THREE.Mesh(new THREE.RingGeometry(radius - line / 2, radius + line / 2, 48, 1, start, length), material);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x1 + u, y + 0.002, cz + v);
    m.receiveShadow = true;
    group.add(m);
  };
  const depth = x2 - x1;
  const width = z2 - z1;
  // 外框（底線、中線、兩側邊線）
  flat(line, width, line / 2, 0);
  flat(line, width, depth - line / 2, 0);
  flat(depth, line, depth / 2, -width / 2 + line / 2);
  flat(depth, line, depth / 2, width / 2 - line / 2);
  // 中圈（只畫在本半場內的半圈）
  arc(1.8, depth, 0, Math.PI / 2, Math.PI);
  // 禁區（著色）與罰球線
  const keyDepth = 5.8;
  const keyWidth = 4.9;
  flat(keyDepth, keyWidth, keyDepth / 2, 0, mat(COLORS.courtPaint, { flat: false }), -0.001);
  flat(line, keyWidth, keyDepth, 0);
  flat(keyDepth, line, keyDepth / 2, -keyWidth / 2);
  flat(keyDepth, line, keyDepth / 2, keyWidth / 2);
  // 罰球圈：禁區外的半圈為實線，禁區內的半圈用淺色區分
  arc(1.8, keyDepth, 0, -Math.PI / 2, Math.PI);
  arc(1.8, keyDepth, 0, Math.PI / 2, Math.PI, mat('#e7c3a8', { flat: false }));
  // 三分線：兩側直線＋弧線，以籃圈中心（距底線 1.575 m）為圓心
  const rimU = 1.575;
  const radius = 6.75;
  const side = 6.6;
  const straight = Math.sqrt(radius * radius - side * side);
  const cornerLength = rimU + straight;
  flat(cornerLength, line, cornerLength / 2, -side);
  flat(cornerLength, line, cornerLength / 2, side);
  const half = Math.asin(side / radius);
  arc(radius, rimU, 0, -half, half * 2);
  // 籃下禁區半圓（無衝撞區）
  arc(1.25, rimU, 0, -Math.PI / 2, Math.PI);
}

function tree(group, x, z, s) {
  cyl(group, 0.12 * s, 0.18 * s, 1.0 * s, '#7a5232', x, -0.3, z, 6);
  ball(group, 0.9 * s, '#4f9a55', x, 1.2 * s, z, 0);
  ball(group, 0.65 * s, '#5fae63', x + 0.3 * s, 1.75 * s, z - 0.2 * s, 0);
  ball(group, 0.5 * s, '#438a4a', x - 0.3 * s, 1.9 * s, z + 0.25 * s, 0);
}

export { glow };
