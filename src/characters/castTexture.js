// 第 4 階段角色的球面貼圖：球族角色的皮革球身（顆粒、球線、底部陰影）與五官，工作人員的臉。
// 純計算，不依賴瀏覽器，測試可以直接在 Node 執行。座標與 THREE.SphereGeometry 相同（見 ballTexture.js）。
//
// 球身南極附近（緯度 −82° 以下，被腿和衣服擋住、等角鏡頭看不到）塗成純白：
// 衣服、配件與道具的 UV 都指到這裡，再用頂點色上色，於是整個角色只需要一個材質、一次繪製。
import { blend, coverage, hash3, hexToRgb, sdArc, sdBrow, sdEllipse } from './ballTexture.js';
import { SEAMS } from './ballDesign.js';
import { COMMON } from './castDesign.js';

/** 白色區域的緯度上限（度），以及衣服配件取用的 UV。 */
export const WHITE_CAP_DEG = -82;
export const WHITE_UV = [0.25, 0.012];

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// ---------- 顏色 ----------
export function rgbToHsl([r, g, b]) {
  const rr = r / 255;
  const gg = g / 255;
  const bb = b / 255;
  const max = Math.max(rr, gg, bb);
  const min = Math.min(rr, gg, bb);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === rr) h = (gg - bb) / d + (gg < bb ? 6 : 0);
  else if (max === gg) h = (bb - rr) / d + 2;
  else h = (rr - gg) / d + 4;
  return [h * 60, s, l];
}

export function hslToRgb([h, s, l]) {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hp = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  const [r, g, b] = hp < 1 ? [c, x, 0] : hp < 2 ? [x, c, 0] : hp < 3 ? [0, c, x] : hp < 4 ? [0, x, c] : hp < 5 ? [x, 0, c] : [c, 0, x];
  const m = l - c / 2;
  return [r, g, b].map((v) => Math.round((v + m) * 255));
}

const toHex = (rgb) => `#${rgb.map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('')}`;

/**
 * 部門色（JSON 的 color）→ 球身的皮革色組。
 * 降低過高的飽和度、把亮度收在中間，避免螢光、塑膠感；球線與手腳用同色系的深色，保持部門辨識度。
 */
export function mascotTones(hex) {
  const [h, s, l] = rgbToHsl(hexToRgb(hex));
  const bs = clamp(s * 0.72, 0.18, 0.6);
  const bl = clamp(l, 0.4, 0.54);
  return {
    body: toHex(hslToRgb([h, bs, bl])),
    seam: toHex(hslToRgb([h, clamp(bs * 0.7, 0.1, 0.45), bl * 0.36])),
    limb: toHex(hslToRgb([h, bs * 0.95, bl * 0.86])),
    grain: 0.32,
    stitches: false,
  };
}

/** 球身色調暗一點（衣服下緣的陰影、五官的淡色筆畫用）。 */
export function shadeOf(hex, k = 0.78) {
  return toHex(hexToRgb(hex).map((v) => v * k));
}

// ---------- 五官 ----------

/** 一個形狀在臉部平面 (x, y) 的距離（負值在形狀內）。 */
export function shapeDistance(shape, x, y) {
  switch (shape.s) {
    case 'ellipse': {
      let d = sdEllipse(x - shape.cx, y - shape.cy, shape.rx, shape.ry);
      if (shape.lid) d = Math.max(d, y - (shape.cy + shape.lid.y + shape.lid.slope * (x - shape.cx)));
      if (shape.clip) d = Math.max(d, Math.hypot(x - shape.clip.cx, y - shape.clip.cy) - shape.clip.r);
      return d;
    }
    case 'circle':
      return Math.hypot(x - shape.cx, y - shape.cy) - shape.r;
    case 'arc':
      return sdArc(x, y, shape.cx, shape.cy, shape.r, shape.from, shape.to) - shape.w;
    case 'stroke':
      return sdBrow(x, y, shape.a, shape.b, shape.w, shape.arch);
    case 'smile':
      // 開口笑：圓形切掉 cut 以上的部分，上緣略帶弧度
      return Math.max(Math.hypot(x - shape.cx, y - shape.cy) - shape.r, y - (shape.cy + shape.cut) - 0.12 * (x - shape.cx) ** 2 / shape.r);
    default:
      throw new Error(`不支援的五官形狀：${shape.s}`);
  }
}

/** 五官在臉部平面的範圍（公尺），用來縮小繪製範圍。 */
export function faceExtent(shapes) {
  let r = 0;
  for (const s of shapes) {
    const cx = s.cx ?? (s.a ? (s.a.x + s.b.x) / 2 : 0);
    const cy = s.cy ?? (s.a ? (s.a.y + s.b.y) / 2 : 0);
    const size = s.r ?? Math.max(s.rx ?? 0, s.ry ?? 0, s.a ? Math.hypot(s.a.x - s.b.x, s.a.y - s.b.y) / 2 : 0);
    r = Math.max(r, Math.hypot(cx, cy) + size + 0.03);
  }
  return r;
}

// ---------- 繪製 ----------

const SEAM_CIRCLES = SEAMS.circles.map(({ normal, radiusDeg }) => {
  const len = Math.hypot(...normal);
  const n = normal.map((v) => v / len);
  const r = (radiusDeg * Math.PI) / 180;
  // 垂直於圓心方向的兩個基底，用來量「沿著球線」的距離（畫縫線點）
  const a = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const e1 = [n[1] * a[2] - n[2] * a[1], n[2] * a[0] - n[0] * a[2], n[0] * a[1] - n[1] * a[0]];
  const l1 = Math.hypot(...e1);
  const u = e1.map((v) => v / l1);
  const w = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
  return { nx: n[0], ny: n[1], nz: n[2], r, c: Math.cos(r), u, w, ring: Math.sin(r) };
});

/**
 * @param {{
 *   width: number, height: number, radius: number,
 *   kind: 'mascot' | 'staff',
 *   body: string, seam?: string, grain?: number, stitches?: boolean,
 *   face: object[], faceLatitude?: number,
 * }} spec
 * @returns {Uint8Array} RGBA
 */
export function paintCastTexture(spec) {
  const { width, height, radius: R, kind } = spec;
  const data = new Float32Array(width * height * 3);
  const base = hexToRgb(spec.body);
  const seam = spec.seam ? hexToRgb(spec.seam) : null;
  const grainAmount = spec.grain ?? 0.3;
  const aa = (R * Math.PI) / height;
  const capJ = Math.ceil(((90 + WHITE_CAP_DEG) / 180) * height);
  for (let j = 0; j < height; j += 1) {
    const theta = Math.PI * (1 - (j + 0.5) / height);
    const st = Math.sin(theta);
    const dy = Math.cos(theta);
    const lat = 90 - (theta * 180) / Math.PI;
    // 底部陰影：球身下半部逐漸變暗（像被衣服和地面擋住光），頂部保持原色
    const ao = kind === 'mascot' ? 1 - 0.16 * smooth(-10, -70, lat) : 1 - 0.08 * smooth(-30, -80, lat);
    for (let i = 0; i < width; i += 1) {
      const k = (j * width + i) * 3;
      if (j < capJ) {
        data[k] = 255;
        data[k + 1] = 255;
        data[k + 2] = 255;
        continue;
      }
      const phi = (2 * Math.PI * (i + 0.5)) / width;
      const dx = -Math.cos(phi) * st;
      const dz = Math.sin(phi) * st;
      let shade = ao;
      if (kind === 'mascot') {
        // 皮革顆粒：1.4 cm 的細顆粒（和球球差不多的強度）加上 7 cm 的淡淡斑駁，近看有質感、遠看是乾淨的色塊
        const s = R / 0.014;
        const g = hash3(Math.floor(dx * s), Math.floor(dy * s), Math.floor(dz * s));
        const m = R / 0.07;
        const mottle = hash3(Math.floor(dx * m) + 101, Math.floor(dy * m), Math.floor(dz * m)) - 0.5;
        shade *= 1 + (g > 0.8 ? 1 : g < 0.2 ? -1 : 0) * grainAmount * 0.085 + mottle * 0.03;
      } else {
        const m = R / 0.03;
        shade *= 1 + (hash3(Math.floor(dx * m), Math.floor(dy * m), Math.floor(dz * m)) - 0.5) * 0.02;
      }
      data[k] = base[0] * shade;
      data[k + 1] = base[1] * shade;
      data[k + 2] = base[2] * shade;
      if (seam) {
        for (let q = 0; q < SEAM_CIRCLES.length; q += 1) {
          const c0 = SEAM_CIRCLES[q];
          const c = dx * c0.nx + dy * c0.ny + dz * c0.nz;
          if (Math.abs(c - c0.c) > 0.07) continue;
          const angle = Math.acos(clamp(c, -1, 1));
          const dist = R * Math.abs(angle - c0.r);
          blend(data, k, seam, coverage(dist - SEAMS.halfWidth, aa));
          // 復古皮球：球線兩側的縫線點
          if (spec.stitches && dist < SEAMS.halfWidth * 4) {
            const along = R * c0.ring * Math.atan2(dx * c0.w[0] + dy * c0.w[1] + dz * c0.w[2], dx * c0.u[0] + dy * c0.u[1] + dz * c0.u[2]);
            const phase = ((((along / 0.018) % 1) + 1) % 1) * 0.018 - 0.009;
            const dot = Math.hypot(dist - SEAMS.halfWidth * 2.4, phase * 0.6) - 0.0028;
            blend(data, k, seam, coverage(dot, aa) * 0.7);
          }
        }
      }
    }
  }
  paintFace(data, spec);
  const out = new Uint8Array(width * height * 4);
  for (let p = 0, q = 0; p < width * height * 3; p += 3, q += 4) {
    out[q] = clamp(Math.round(data[p]), 0, 255);
    out[q + 1] = clamp(Math.round(data[p + 1]), 0, 255);
    out[q + 2] = clamp(Math.round(data[p + 2]), 0, 255);
    out[q + 3] = 255;
  }
  return out;
}

function paintFace(data, { width, height, radius: R, face, body, faceLatitude = 0 }) {
  const colors = {
    ink: hexToRgb(COMMON.ink),
    sparkle: hexToRgb(COMMON.sparkle),
    blush: hexToRgb(COMMON.blush),
    mouth: hexToRgb(COMMON.mouth),
    tongue: hexToRgb(COMMON.tongue),
    shade: hexToRgb(shadeOf(body, 0.62)),
  };
  const alpha = { ink: 1, sparkle: 1, blush: 0.38, mouth: 1, tongue: 1, shade: 0.55 };
  const aa = (R * Math.PI) / height;
  const lat = (faceLatitude * Math.PI) / 180;
  const fwd = [0, Math.sin(lat), Math.cos(lat)];
  const up = [0, Math.cos(lat), -Math.sin(lat)];
  const span = Math.min(80, ((faceExtent(face) / R) * 180) / Math.PI + 3);
  const cosLimit = Math.cos((span * Math.PI) / 180);
  const jFrom = Math.max(0, Math.floor(((90 + faceLatitude - span) / 180) * height));
  const jTo = Math.min(height - 1, Math.ceil(((90 + faceLatitude + span) / 180) * height));
  for (let j = jFrom; j <= jTo; j += 1) {
    const theta = Math.PI * (1 - (j + 0.5) / height);
    const st = Math.sin(theta);
    const dy = Math.cos(theta);
    for (let i = 0; i < width; i += 1) {
      const phi = (2 * Math.PI * (i + 0.5)) / width;
      const dx = -Math.cos(phi) * st;
      const dz = Math.sin(phi) * st;
      const f = dy * fwd[1] + dz * fwd[2];
      if (f < cosLimit) continue;
      const x = R * Math.atan2(dx, f);
      const y = R * Math.atan2(dy * up[1] + dz * up[2], f);
      const k = (j * width + i) * 3;
      for (let n = 0; n < face.length; n += 1) {
        const shape = face[n];
        const cover = coverage(shapeDistance(shape, x, y), shape.k === 'blush' ? aa * 6 : aa);
        if (cover > 0) blend(data, k, colors[shape.k], cover * alpha[shape.k]);
      }
    }
  }
}
