// 各房共用的家具零件。座標：占地中心為原點，正面朝 +z，y 為地面高度。
import { ball, box, cyl, plane, plantPot, soft, textured } from '../kit.js';

export const C = {
  wood: '#c8975f',
  woodMid: '#a46c3d',
  woodDark: '#5c3421',
  royal: '#3a1f14',
  metal: '#8a94a3',
  metalDark: '#3d4552',
  black: '#1f242d',
  white: '#f8f6f1',
  paper: '#fbfaf6',
  gold: '#c9a54a',
  burgundy: '#7a1f2e',
  leather: '#5a2a1f',
  orange: '#e8742c',
};

/** 桌子：桌面、四支桌腳與擋板。 */
export function desk(g, w, d, { top = C.wood, leg = C.metalDark, h = 0.76, panel = true } = {}) {
  soft(g, w, 0.06, d, top, 0, h - 0.06, 0, 0.02);
  const lx = w / 2 - 0.07;
  const lz = d / 2 - 0.07;
  for (const [x, z] of [[-lx, -lz], [lx, -lz], [-lx, lz], [lx, lz]]) box(g, 0.05, h - 0.06, 0.05, leg, x, 0, z);
  if (panel) box(g, w - 0.2, 0.36, 0.03, leg, 0, h - 0.46, -d / 2 + 0.08);
  return h;
}

/** 螢幕：底座、邊框與畫面，正面朝 +z。 */
export function monitor(g, x, y, z, w, h, texture, { rotY = 0, bezel = C.black } = {}) {
  const parts = [];
  parts.push(box(g, 0.18, 0.02, 0.14, bezel, x, y, z));
  parts.push(box(g, 0.04, h * 0.45, 0.04, bezel, x, y, z - 0.02));
  parts.push(soft(g, w, h, 0.05, bezel, x, y + h * 0.35, z, 0.015));
  const screen = plane(g, w - 0.05, h - 0.05, textured(texture), x, y + h * 0.35 + h / 2, z + 0.027);
  parts.push(screen);
  if (rotY) {
    for (const part of parts) {
      const dx = part.position.x - x;
      const dz = part.position.z - z;
      part.position.x = x + dx * Math.cos(rotY) + dz * Math.sin(rotY);
      part.position.z = z - dx * Math.sin(rotY) + dz * Math.cos(rotY);
      part.rotation.y += rotY;
    }
  }
  return parts;
}

/** 鍵盤與滑鼠。 */
export function keyboard(g, x, y, z) {
  box(g, 0.42, 0.02, 0.14, '#2b313c', x, y, z);
  box(g, 0.06, 0.02, 0.09, '#2b313c', x + 0.3, y, z);
}

/** 辦公椅：五爪腳、氣壓桿、座墊與椅背（椅背在 -z）。 */
export function officeChair(g, w, d, { color = '#334155', base = C.metalDark } = {}) {
  const s = Math.min(w, d);
  cyl(g, s * 0.36, s * 0.36, 0.05, base, 0, 0.04, 0, 5);
  cyl(g, 0.03, 0.03, 0.36, base, 0, 0.08, 0, 6);
  soft(g, s * 0.68, 0.1, s * 0.66, color, 0, 0.44, 0.02, 0.04);
  soft(g, s * 0.64, 0.5, 0.08, color, 0, 0.56, -s * 0.3, 0.04);
  box(g, 0.04, 0.16, 0.04, base, 0, 0.42, -s * 0.3);
}

/** 盆栽，依占地大小縮放。 */
export function plant(g, w, d) {
  plantPot(g, 0, 0, Math.min(w, d) / 0.6);
}

/** 沙發：底座、座墊、椅背與扶手（椅背在 -z）。 */
export function sofa(g, w, d, { color, cushion, legs = C.woodDark, h = 0.85 } = {}) {
  for (const x of [-w / 2 + 0.12, w / 2 - 0.12]) {
    for (const z of [-d / 2 + 0.12, d / 2 - 0.12]) cyl(g, 0.04, 0.03, 0.1, legs, x, 0, z, 6);
  }
  soft(g, w, 0.25, d, color, 0, 0.1, 0, 0.06);
  const seats = Math.max(2, Math.round(w / 0.9));
  const cw = (w - 0.4) / seats;
  for (let i = 0; i < seats; i += 1) {
    soft(g, cw - 0.04, 0.14, d - 0.3, cushion ?? color, -w / 2 + 0.2 + cw * (i + 0.5), 0.35, 0.08, 0.05);
  }
  soft(g, w, h - 0.35, 0.24, color, 0, 0.35, -d / 2 + 0.12, 0.08);
  for (const x of [-w / 2 + 0.1, w / 2 - 0.1]) soft(g, 0.2, 0.32, d, color, x, 0.35, 0, 0.07);
}

/** 長椅：木條座面＋金屬腳。 */
export function bench(g, w, d) {
  for (let i = 0; i < 3; i += 1) box(g, w, 0.04, d / 3 - 0.04, C.wood, 0, 0.44, -d / 3 + (i * d) / 3);
  for (const x of [-w / 2 + 0.25, w / 2 - 0.25]) box(g, 0.06, 0.44, d - 0.06, C.metalDark, x, 0, 0);
}

/** 花台：木箱、土壤與低面數樹叢。 */
export function planter(g, w, d, h = 0.6) {
  box(g, w, h, d, '#9b6a40', 0, 0, 0);
  box(g, w - 0.12, 0.04, d - 0.12, '#4b3020', 0, h - 0.02, 0);
  const greens = ['#3f8f4e', '#4fa35c', '#367a43', '#5cb067'];
  const count = Math.max(2, Math.round(Math.max(w, d) / 0.9));
  for (let i = 0; i < count; i += 1) {
    const t = (i + 0.5) / count - 0.5;
    const x = w > d ? t * (w - 0.3) : ((i % 2) - 0.5) * 0.12;
    const z = w > d ? ((i % 2) - 0.5) * 0.12 : t * (d - 0.3);
    ball(g, 0.32 + (i % 3) * 0.05, greens[i % greens.length], x, h + 0.25, z, 0);
    if (i % 3 === 1) ball(g, 0.08, '#f2c14e', x + 0.12, h + 0.5, z + 0.1, 0);
  }
}

/** 門口地墊。 */
export function doormat(g, w, d) {
  box(g, w, 0.02, d, '#8a5a3a', 0, 0.005, 0, { cast: false });
  box(g, w - 0.2, 0.025, d - 0.2, '#b07a4f', 0, 0.005, 0, { cast: false });
}

/** 入口立柱。 */
export function pillar(g, w, d, h) {
  box(g, w, h - 0.15, d, '#efe6d8', 0, 0, 0);
  box(g, w + 0.1, 0.15, d + 0.1, C.woodDark, 0, h - 0.15, 0);
  box(g, w + 0.06, 0.12, d + 0.06, C.woodDark, 0, 0, 0);
}

/** 薄地毯：外框＋內層。 */
export function rug(g, w, d, outer, inner) {
  box(g, w, 0.02, d, outer, 0, 0.002, 0, { cast: false });
  box(g, w - 0.3, 0.025, d - 0.3, inner, 0, 0.002, 0, { cast: false });
}
