// 球球球面貼圖：球皮顆粒、深咖啡球線與五官直接畫在球面上，眼睛不會凸出球身。
// 純計算，不依賴瀏覽器，測試可以直接在 Node 執行。
//
// 貼圖座標與 THREE.SphereGeometry 相同：第 j 列、第 i 欄的像素對應方向
//   φ = 2π·u，θ = π·(1 − v)，方向 = (−cos φ · sin θ, cos θ, sin φ · sin θ)
// 其中 u = (i + 0.5) / 寬，v = (j + 0.5) / 高（DataTexture 第 0 列是 v = 0，也就是球的底部）。
import { BALL_RADIUS, FACE, HEADBAND, PALETTE, SEAMS } from './ballDesign.js';

const R = BALL_RADIUS;

export function hexToRgb(hex) {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function normalize([x, y, z]) {
  const len = Math.hypot(x, y, z);
  return [x / len, y / len, z / len];
}

/** 像素中心在球面上的方向。 */
export function texelDirection(i, j, width, height) {
  const u = (i + 0.5) / width;
  const v = (j + 0.5) / height;
  const phi = 2 * Math.PI * u;
  const theta = Math.PI * (1 - v);
  const s = Math.sin(theta);
  return [-Math.cos(phi) * s, Math.cos(theta), Math.sin(phi) * s];
}

/** 臉部座標系：forward 指向五官中心，right 是觀看者的右方。 */
export function faceFrame() {
  const lat = (FACE.latitude * Math.PI) / 180;
  return {
    forward: [0, Math.sin(lat), Math.cos(lat)],
    right: [1, 0, 0],
    up: [0, Math.cos(lat), -Math.sin(lat)],
  };
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** 球面方向 → 臉部平面座標（公尺，沿球面的弧長近似）。 */
export function toFacePlane(d, frame = faceFrame()) {
  const f = dot(d, frame.forward);
  return { x: R * Math.atan2(dot(d, frame.right), f), y: R * Math.atan2(dot(d, frame.up), f), f };
}

// ---- 2D 距離函式（負值在形狀內）；第 4 階段的角色貼圖（castTexture.js）共用 ----
export function sdEllipse(x, y, rx, ry) {
  return (Math.hypot(x / rx, y / ry) - 1) * Math.min(rx, ry);
}

export function sdArc(x, y, cx, cy, radius, fromDeg, toDeg) {
  const dx = x - cx;
  const dy = y - cy;
  let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  if (angle < 0) angle += 360;
  if (angle >= fromDeg && angle <= toDeg) return Math.abs(Math.hypot(dx, dy) - radius);
  const a = (fromDeg * Math.PI) / 180;
  const b = (toDeg * Math.PI) / 180;
  return Math.min(
    Math.hypot(x - (cx + radius * Math.cos(a)), y - (cy + radius * Math.sin(a))),
    Math.hypot(x - (cx + radius * Math.cos(b)), y - (cy + radius * Math.sin(b))),
  );
}

/** 粗細漸變、略帶弧度的筆畫（眉毛）。 */
export function sdBrow(x, y, a, b, halfWidth, arch) {
  const ex = b.x - a.x;
  const ey = b.y - a.y;
  const len2 = ex * ex + ey * ey;
  const t = Math.max(0, Math.min(1, ((x - a.x) * ex + (y - a.y) * ey) / len2));
  const len = Math.sqrt(len2);
  const nx = -ey / len;
  const ny = ex / len;
  const bend = arch * 4 * t * (1 - t);
  const px = a.x + ex * t + nx * bend * Math.sign(ny || 1);
  const py = a.y + ey * t + Math.abs(ny) * bend;
  const width = halfWidth * (1.12 - 0.42 * t);
  return Math.hypot(x - px, y - py) - width;
}

export function coverage(sd, aa) {
  if (sd <= -aa) return 1;
  if (sd >= aa) return 0;
  const t = (aa - sd) / (2 * aa);
  return t * t * (3 - 2 * t);
}

export function blend(data, k, rgb, alpha) {
  if (alpha <= 0) return;
  data[k] += (rgb[0] - data[k]) * alpha;
  data[k + 1] += (rgb[1] - data[k + 1]) * alpha;
  data[k + 2] += (rgb[2] - data[k + 2]) * alpha;
}

/** 方向空間的雜湊：產生不受貼圖接縫影響的球皮顆粒。 */
/** 整數座標的固定雜訊（0–1），同樣輸入永遠得到同樣結果。 */
export function hash3(ix, iy, iz) {
  let h = (ix * 374761393 + iy * 668265263 + iz * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return ((h >>> 0) % 1000) / 1000;
}

function grain(dx, dy, dz) {
  const s = R / 0.011;
  const ix = Math.floor(dx * s);
  const iy = Math.floor(dy * s);
  const iz = Math.floor(dz * s);
  return hash3(ix, iy, iz);
}

const SEAM_CIRCLES = SEAMS.circles.map(({ normal, radiusDeg }) => ({
  n: normalize(normal),
  r: (radiusDeg * Math.PI) / 180,
}));

/** 方向到最近一條球線的距離（公尺，沿球面）。 */
export function seamDistance(d) {
  let best = Infinity;
  for (const { n, r } of SEAM_CIRCLES) {
    const angle = Math.acos(Math.max(-1, Math.min(1, dot(d, n))));
    best = Math.min(best, R * Math.abs(angle - r));
  }
  return best;
}

const BROWS = [-1, 1].map((side) => ({
  inner: { x: side * FACE.brows.inner.x, y: FACE.brows.inner.y },
  outer: { x: side * FACE.brows.outer.x, y: FACE.brows.outer.y },
}));

/**
 * 逐一計算五官的距離函式（負值在五官內），依繪製順序呼叫 visit(kind, sd)。
 * kind：'ink'（眼睛、眉毛、嘴巴）或 'sparkle'（眼睛反光）。繪製與測試共用，不產生暫時物件。
 */
export function visitFaceShapes(x, y, eyes, visit) {
  const e = FACE.eyes;
  for (let s = 0; s < 2; s += 1) {
    const side = s === 0 ? -1 : 1;
    const cx = side * e.offsetX;
    const cy = e.y;
    if (eyes === 'open') {
      const lid = y - (cy + e.lidY + side * e.lidSlope * (x - cx));
      visit('ink', Math.max(sdEllipse(x - cx, y - cy, e.rx, e.ry), lid));
      visit('sparkle', Math.hypot(x - (cx + e.sparkle.x), y - (cy + e.sparkle.y)) - e.sparkle.r);
      visit('sparkle', Math.hypot(x - (cx + e.sparkleSmall.x), y - (cy + e.sparkleSmall.y)) - e.sparkleSmall.r);
    } else {
      // 閉眼：一道向下微彎的弧線
      visit('ink', sdArc(x, y, cx, cy + 0.06, 0.07, 242, 298) - 0.0085);
    }
    visit('ink', sdBrow(x, y, BROWS[s].inner, BROWS[s].outer, FACE.brows.halfWidth, FACE.brows.arch));
  }
  const m = FACE.smile;
  visit('ink', sdArc(x, y, m.cx, m.cy, m.radius, m.fromDeg, m.toDeg) - m.halfWidth);
}

/** 測試用：回傳五官距離函式的清單。 */
export function faceFeatures(x, y, eyes = 'open') {
  const shapes = [];
  visitFaceShapes(x, y, eyes, (kind, sd) => shapes.push({ kind, sd }));
  return shapes;
}

/** 五官所在的範圍（臉部平面的角半徑，度），用來縮小繪製範圍與檢查球線。 */
export const FACE_EXTENT_DEG = 34;

function paintBase(width, height) {
  const data = new Float32Array(width * height * 3);
  const base = hexToRgb(PALETTE.body);
  const light = hexToRgb(PALETTE.bodyGrainLight);
  const darkGrain = hexToRgb(PALETTE.bodyGrainDark);
  const seam = hexToRgb(PALETTE.seam);
  const aa = (R * Math.PI) / height; // 約一個像素的寬度
  const hw = SEAMS.halfWidth;
  const cosPhi = new Float64Array(width);
  const sinPhi = new Float64Array(width);
  for (let i = 0; i < width; i += 1) {
    const phi = (2 * Math.PI * (i + 0.5)) / width;
    cosPhi[i] = Math.cos(phi);
    sinPhi[i] = Math.sin(phi);
  }
  const circles = SEAM_CIRCLES.map(({ n, r }) => ({ nx: n[0], ny: n[1], nz: n[2], r, c: Math.cos(r) }));
  for (let j = 0; j < height; j += 1) {
    const theta = Math.PI * (1 - (j + 0.5) / height);
    const st = Math.sin(theta);
    const dy = Math.cos(theta);
    for (let i = 0; i < width; i += 1) {
      const dx = -cosPhi[i] * st;
      const dz = sinPhi[i] * st;
      const k = (j * width + i) * 3;
      const g = grain(dx, dy, dz);
      const tint = g > 0.82 ? light : g < 0.18 ? darkGrain : base;
      const mix = g > 0.82 || g < 0.18 ? 0.3 : 0;
      data[k] = base[0] + (tint[0] - base[0]) * mix;
      data[k + 1] = base[1] + (tint[1] - base[1]) * mix;
      data[k + 2] = base[2] + (tint[2] - base[2]) * mix;
      // 只在接近球線的像素才算 acos
      for (let q = 0; q < circles.length; q += 1) {
        const circle = circles[q];
        const c = dx * circle.nx + dy * circle.ny + dz * circle.nz;
        if (Math.abs(c - circle.c) > 0.06) continue;
        const angle = Math.acos(Math.max(-1, Math.min(1, c)));
        const sd = R * Math.abs(angle - circle.r) - hw;
        blend(data, k, seam, coverage(sd, aa));
      }
    }
  }
  return data;
}

function paintFace(data, width, height, eyes) {
  const frame = faceFrame();
  const ink = hexToRgb(PALETTE.ink);
  const sparkle = hexToRgb(PALETTE.sparkle);
  const aa = (R * Math.PI) / height;
  const lat = FACE.latitude;
  const span = FACE_EXTENT_DEG + 4;
  const jFrom = Math.max(0, Math.floor(((90 + lat - span) / 180) * height));
  const jTo = Math.min(height - 1, Math.ceil(((90 + lat + span) / 180) * height));
  const du = span / 360 / Math.cos(((Math.abs(lat) + span) * Math.PI) / 180);
  const iFrom = Math.max(0, Math.floor((0.25 - du) * width));
  const iTo = Math.min(width - 1, Math.ceil((0.25 + du) * width));
  const cosLimit = Math.cos((span * Math.PI) / 180);
  const [fx, fy, fz] = frame.forward;
  const [rx, ry, rz] = frame.right;
  const [ux, uy, uz] = frame.up;
  let k = 0;
  const visit = (kind, sd) => blend(data, k, kind === 'ink' ? ink : sparkle, coverage(sd, aa));
  for (let j = jFrom; j <= jTo; j += 1) {
    const theta = Math.PI * (1 - (j + 0.5) / height);
    const st = Math.sin(theta);
    const dy = Math.cos(theta);
    for (let i = iFrom; i <= iTo; i += 1) {
      const phi = (2 * Math.PI * (i + 0.5)) / width;
      const dx = -Math.cos(phi) * st;
      const dz = Math.sin(phi) * st;
      const f = dx * fx + dy * fy + dz * fz;
      if (f < cosLimit) continue;
      const x = R * Math.atan2(dx * rx + dy * ry + dz * rz, f);
      const y = R * Math.atan2(dx * ux + dy * uy + dz * uz, f);
      k = (j * width + i) * 3;
      visitFaceShapes(x, y, eyes, visit);
    }
  }
}

function toRgba(data, width, height) {
  const out = new Uint8Array(width * height * 4);
  for (let p = 0, q = 0; p < width * height * 3; p += 3, q += 4) {
    out[q] = Math.round(data[p]);
    out[q + 1] = Math.round(data[p + 1]);
    out[q + 2] = Math.round(data[p + 2]);
    out[q + 3] = 255;
  }
  return out;
}

/**
 * 產生球面貼圖。回傳睜眼與閉眼（眨眼用）兩份 RGBA 像素。
 * @returns {{ width: number, height: number, open: Uint8Array, closed: Uint8Array }}
 */
export function paintBallTextures({ width = 1024, height = 512 } = {}) {
  const base = paintBase(width, height);
  const open = base.slice();
  paintFace(open, width, height, 'open');
  const closed = base;
  paintFace(closed, width, height, 'closed');
  return { width, height, open: toRgba(open, width, height), closed: toRgba(closed, width, height) };
}

/**
 * 頭帶的布料貼圖（RGBA）：u 方向繞頭帶一圈，畫直向羅紋；v 方向從下緣到上緣，上下緣有收邊。
 * 顏色變化都很小，遠看是一條乾淨的酒紅色，近看才看得出布紋。
 */
export function paintHeadbandTexture({ width = 512, height = 32 } = {}) {
  const pixels = new Uint8Array(width * height * 4);
  const base = hexToRgb(PALETTE.headband);
  const dark = hexToRgb(PALETTE.headbandRib);
  const ribs = HEADBAND.ribs;
  for (let j = 0; j < height; j += 1) {
    const v = (j + 0.5) / height;
    const fromEdge = Math.min(v, 1 - v);
    // 收邊：靠近上下緣 14% 的地方較深，中間有一道細的車線
    const hem = fromEdge < 0.14 ? 0.55 : 0;
    const stitch = Math.abs(fromEdge - 0.17) < 0.022 ? 0.35 : 0;
    for (let i = 0; i < width; i += 1) {
      const u = (i + 0.5) / width;
      const rib = 0.5 - 0.5 * Math.cos(2 * Math.PI * u * ribs); // 0 在羅紋凹處、1 在凸起
      const fuzz = hash3(i, j, 7) - 0.5;
      const shade = Math.min(1, hem + stitch + (1 - rib) * 0.45);
      const light = 1 + rib * 0.05 + fuzz * 0.04;
      const k = (j * width + i) * 4;
      for (let c = 0; c < 3; c += 1) {
        pixels[k + c] = Math.max(0, Math.min(255, Math.round((base[c] + (dark[c] - base[c]) * shade) * light)));
      }
      pixels[k + 3] = 255;
    }
  }
  return { width, height, pixels };
}

/** 地面圓形影子：中間深、邊緣淡出（RGBA）。 */
export function paintBlobShadow(size = 64) {
  const out = new Uint8Array(size * size * 4);
  const rgb = hexToRgb(PALETTE.shadow);
  for (let j = 0; j < size; j += 1) {
    for (let i = 0; i < size; i += 1) {
      const r = Math.hypot((i + 0.5) / size - 0.5, (j + 0.5) / size - 0.5) * 2;
      const a = r >= 1 ? 0 : (1 - r * r) ** 1.6 * 0.5;
      const k = (j * size + i) * 4;
      out[k] = rgb[0];
      out[k + 1] = rgb[1];
      out[k + 2] = rgb[2];
      out[k + 3] = Math.round(a * 255);
    }
  }
  return out;
}
