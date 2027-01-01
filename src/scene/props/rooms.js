// 各部門專屬道具。座標：占地中心為原點，正面朝 +z，y 為地面高度。
// 掛牆道具的 -z 側貼牆。
import * as THREE from 'three';
import { ball, box, cyl, extrude, glow, mat, plane, plantPot, ring, soft, textured } from '../kit.js';
import * as T from '../textures.js';
import { C, desk, keyboard, monitor, officeChair, rug, sofa } from './common.js';

const back = (d) => -d / 2;

// ---------- 數據部 ----------

/** 比分大螢幕：畫面是 scoreWall.js 的貼圖（內容來自 company.json 的 games，標示「手動更新／非即時」）。 */
export function scoreboard(g, { w, d }, ctx) {
  const sw = w - 0.6;
  const sh = sw / 2.67;
  const y = 0.62;
  const z = back(d) + 0.06;
  soft(g, sw + 0.24, sh + 0.24, 0.12, '#1b2330', 0, y - 0.12, z, 0.04);
  plane(g, sw, sh, textured(ctx.scoreboard ?? null), 0, y + sh / 2, z + 0.065);
  for (const x of [-sw / 2 - 0.32, sw / 2 + 0.32]) {
    soft(g, 0.26, 0.6, 0.18, '#1b2330', x, y + sh / 2 - 0.3, z + 0.02, 0.04);
    cyl(g, 0.07, 0.07, 0.02, '#475569', x, y + sh / 2, z + 0.12, 8).rotation.x = Math.PI / 2;
  }
  box(g, sw, 0.05, 0.05, '#2563eb', 0, y - 0.16, z + 0.06);
}

export function sheetScreen(g, { w, d }, ctx) {
  const sw = w - 0.4;
  const sh = sw / 1.6;
  const z = back(d) + 0.05;
  soft(g, sw + 0.12, sh + 0.12, 0.08, '#1b2330', 0, 1.0, z, 0.03);
  plane(g, sw, sh, textured(ctx.screen('sheet')), 0, 1.06 + sh / 2, z + 0.045);
}

export function recordDesk(g, { w, d }, ctx) {
  const h = desk(g, w, d, { top: '#d9dee6', leg: '#334155' });
  box(g, w - 0.1, 0.5, 0.04, ctx.color, 0, 0.18, d / 2 - 0.05);
  const count = 3;
  for (let i = 0; i < count; i += 1) {
    const x = -w / 2 + (w / count) * (i + 0.5);
    monitor(g, x, h, -0.15, 0.7, 0.42, ctx.screen(i === 1 ? 'chart' : 'sheet'));
    keyboard(g, x, h, 0.22);
  }
  box(g, 0.3, 0.01, 0.22, C.paper, -w / 2 + 0.45, h, 0.25);
  cyl(g, 0.012, 0.012, 0.3, C.black, w / 2 - 0.35, h, 0.1, 5);
  ball(g, 0.04, C.black, w / 2 - 0.35, h + 0.32, 0.1, 0);
}

export function chairRow(g, { w, d }) {
  const count = 3;
  for (let i = 0; i < count; i += 1) {
    const part = new THREE.Group();
    officeChair(part, 0.6, d, { color: '#1e3a8a' });
    part.position.x = -w / 2 + (w / count) * (i + 0.5);
    g.add(part);
  }
}

export function serverRack(g, { w, d, h }) {
  soft(g, w, h, d, '#1f2937', 0, 0, 0, 0.03);
  for (let i = 0; i < 7; i += 1) {
    const y = 0.15 + i * 0.25;
    box(g, w - 0.14, 0.18, 0.02, '#334155', 0, y, d / 2);
    box(g, 0.05, 0.03, 0.02, glow(i % 3 ? '#22c55e' : '#38bdf8'), -w / 2 + 0.16, y + 0.08, d / 2 + 0.01, { cast: false });
    box(g, 0.05, 0.03, 0.02, glow('#22c55e'), -w / 2 + 0.26, y + 0.08, d / 2 + 0.01, { cast: false });
  }
  box(g, w + 0.04, 0.06, d + 0.04, '#2563eb', 0, h - 0.06, 0);
}

export function computerDesk(g, { w, d }, ctx) {
  const h = desk(g, w, d, { top: '#d9dee6', leg: '#334155' });
  monitor(g, -0.55, h, -0.15, 0.75, 0.45, ctx.screen('code'));
  monitor(g, 0.45, h, -0.15, 0.75, 0.45, ctx.screen('sheet'));
  keyboard(g, 0, h, 0.25);
  soft(g, 0.22, 0.45, 0.48, '#1f2937', w / 2 - 0.25, 0, -0.1, 0.03);
}

// ---------- 賽程部 ----------

export function calendarWall(g, { w, d }) {
  const cw = w - 0.8;
  const ch = cw / 3.56;
  const z = back(d) + 0.05;
  box(g, cw + 0.2, ch + 0.2, 0.06, '#0b6e6d', 0, 0.62, z);
  plane(g, cw, ch, textured(T.calendarTexture()), 0, 0.72 + ch / 2, z + 0.035);
  for (const [x, c] of [[-cw / 2 - 0.25, '#0e9594'], [cw / 2 + 0.25, '#f08a3e']]) {
    cyl(g, 0.12, 0.12, 0.04, c, x, 1.6, z + 0.05, 10).rotation.x = Math.PI / 2;
  }
}

export function workDesk(g, { w, d }, ctx) {
  const h = desk(g, w, d, { top: '#e7ded0', leg: '#4b5563' });
  monitor(g, 0.15, h, -0.2, 0.8, 0.48, ctx.screen('layout'));
  keyboard(g, 0.15, h, 0.2);
  for (let i = 0; i < 3; i += 1) box(g, 0.3, 0.012, 0.4, i % 2 ? C.paper : '#d6f0ef', -w / 2 + 0.3, h + i * 0.013, 0.05);
  cyl(g, 0.045, 0.04, 0.1, '#0e9594', w / 2 - 0.2, h, 0.25, 8);
}

export function documentRack(g, { w, d, h }) {
  box(g, w, h, 0.04, C.woodMid, 0, 0, -d / 2 + 0.02);
  for (const x of [-w / 2 + 0.02, w / 2 - 0.02]) box(g, 0.04, h, d, C.woodMid, x, 0, 0);
  const binders = ['#0e9594', '#f08a3e', '#2563eb', '#e7ded0', '#0b6e6d'];
  for (let s = 0; s < 4; s += 1) {
    const y = 0.05 + s * 0.44;
    box(g, w, 0.03, d, C.woodMid, 0, y, 0);
    let x = -w / 2 + 0.12;
    let i = s;
    while (x < w / 2 - 0.12) {
      const bw = 0.09 + ((i * 7) % 4) * 0.015;
      box(g, bw - 0.01, 0.34, d - 0.12, binders[i % binders.length], x + bw / 2, y + 0.03, 0.02);
      x += bw;
      i += 1;
    }
  }
}

export function bigPrinter(g, { w, d, h }) {
  soft(g, w, h - 0.15, d, '#e5e7eb', 0, 0, 0, 0.05);
  box(g, w - 0.2, 0.15, d - 0.25, '#9ca3af', 0, h - 0.15, -0.05);
  box(g, w * 0.5, 0.08, 0.02, '#1f2937', -w * 0.15, h * 0.55, d / 2);
  box(g, 0.12, 0.05, 0.02, glow('#22c55e'), w * 0.3, h * 0.6, d / 2 + 0.005, { cast: false });
  box(g, w - 0.3, 0.02, 0.4, C.paper, 0, h * 0.4, d / 2 + 0.15);
  box(g, w * 0.5, 0.01, 0.32, '#0e9594', 0, h * 0.4 + 0.02, d / 2 + 0.15);
}

export function posterBoard(g, { w, d, h }) {
  const pw = 0.92;
  const ph = pw * 1.25;
  for (const [x, poster] of [[-w / 4, T.schedulePosterTexture()], [w / 4, T.schedulePosterTexture()]]) {
    box(g, pw + 0.08, ph + 0.08, 0.04, '#e7ded0', x, h - ph - 0.12, 0);
    plane(g, pw, ph, textured(poster), x, h - ph / 2 - 0.08, 0.025);
  }
  for (const x of [-w / 2 + 0.06, w / 2 - 0.06]) {
    box(g, 0.05, h, 0.05, C.metalDark, x, 0, 0);
    box(g, 0.05, 0.04, d, C.metalDark, x, 0, 0);
  }
}

// ---------- 設計部 ----------

export function posterWall(g, { w, d }) {
  const count = 3;
  const pw = Math.min(1.0, w / count - 0.2);
  const ph = pw * 1.25;
  const z = back(d) + 0.04;
  for (let i = 0; i < count; i += 1) {
    const x = -w / 2 + (w / count) * (i + 0.5);
    const y = 1.0 + (i % 2) * 0.15;
    box(g, pw + 0.1, ph + 0.1, 0.05, '#2b2235', x, y - 0.05, z);
    plane(g, pw, ph, textured(T.posterTexture(i)), x, y + ph / 2, z + 0.03);
  }
}

export function swatchWall(g, { w, d }) {
  const z = back(d) + 0.04;
  const bw = w - 0.2;
  box(g, bw, 1.8, 0.04, '#efe6d8', 0, 0.75, z);
  const colors = ['#7c3aed', '#a78bfa', '#ec4899', '#f97316', '#facc15', '#22c55e', '#06b6d4', '#2563eb'];
  const cols = 8;
  const rows = 4;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const color = colors[(c + r * 3) % colors.length];
      box(g, bw / cols - 0.08, 0.32, 0.03, color, -bw / 2 + (bw / cols) * (c + 0.5), 0.9 + r * 0.4, z + 0.03);
    }
  }
}

export function drawingTable(g, { w, d }) {
  const top = soft(g, w, 0.05, d, '#f3efe8', 0, 0.86, 0, 0.02);
  top.rotation.x = 0.18;
  for (const x of [-w / 2 + 0.15, w / 2 - 0.15]) {
    box(g, 0.06, 0.85, 0.06, C.woodMid, x, 0, -d / 2 + 0.15);
    box(g, 0.06, 0.72, 0.06, C.woodMid, x, 0, d / 2 - 0.15);
  }
  const sheet = box(g, 0.9, 0.01, 0.6, C.paper, -0.4, 0.93, 0);
  sheet.rotation.x = 0.18;
  const tablet = soft(g, 0.5, 0.02, 0.36, '#1f2937', 0.7, 0.93, 0.05, 0.01);
  tablet.rotation.x = 0.18;
  cyl(g, 0.08, 0.1, 0.03, C.metalDark, w / 2 - 0.25, 0.86, -0.35, 8);
  const arm = box(g, 0.03, 0.55, 0.03, C.metalDark, w / 2 - 0.25, 0.89, -0.35);
  arm.rotation.z = 0.35;
  cyl(g, 0.06, 0.13, 0.12, '#7c3aed', w / 2 - 0.42, 1.36, -0.35, 8);
}

export function stool(g, { w }) {
  cyl(g, w * 0.42, w * 0.42, 0.06, '#7c3aed', 0, 0.62, 0, 10);
  for (let i = 0; i < 3; i += 1) {
    const a = (i / 3) * Math.PI * 2;
    const leg = cyl(g, 0.02, 0.025, 0.64, C.woodMid, Math.cos(a) * 0.14, 0, Math.sin(a) * 0.14, 5);
    leg.rotation.z = Math.cos(a) * 0.12;
    leg.rotation.x = -Math.sin(a) * 0.12;
  }
}

export function easel(g, { w, d, h }) {
  for (const x of [-0.45, 0.45]) {
    const leg = box(g, 0.06, h, 0.06, C.woodMid, x, 0, 0.1);
    leg.rotation.z = x > 0 ? -0.08 : 0.08;
    leg.rotation.x = -0.1;
  }
  const backLeg = box(g, 0.05, h * 0.95, 0.05, C.woodMid, 0, 0, -d / 2 + 0.2);
  backLeg.rotation.x = 0.28;
  box(g, 1.25, 0.05, 0.14, C.woodMid, 0, 0.72, 0.18);
  const cw = 1.15;
  const ch = cw * 1.25;
  box(g, cw + 0.06, ch + 0.06, 0.05, C.paper, 0, 0.76, 0.12);
  plane(g, cw, ch, textured(T.posterTexture(0)), 0, 0.79 + ch / 2, 0.15);
  const palette = new THREE.Shape();
  palette.absellipse(0, 0, 0.22, 0.15, 0, Math.PI * 2);
  const p = extrude(g, palette, 0.02, '#d9b98a');
  p.rotation.x = -Math.PI / 2;
  p.position.set(0.25, 0.77, 0.22);
  for (const [x, c] of [[0.15, '#ec4899'], [0.25, '#facc15'], [0.35, '#06b6d4']]) ball(g, 0.03, c, x, 0.8, 0.2, 0);
}

export function paintRack(g, { w, d, h }) {
  for (const x of [-w / 2 + 0.03, w / 2 - 0.03]) box(g, 0.05, h, d, C.wood, x, 0, 0);
  const cans = ['#7c3aed', '#ec4899', '#f97316', '#22c55e', '#2563eb'];
  for (let s = 0; s < 3; s += 1) {
    const y = 0.1 + s * 0.5;
    box(g, w, 0.04, d, C.wood, 0, y, 0);
    for (let i = 0; i < 4; i += 1) {
      cyl(g, 0.11, 0.11, 0.2, cans[(i + s) % cans.length], -w / 2 + 0.22 + i * ((w - 0.44) / 3), y + 0.04, 0.05, 8);
    }
  }
  cyl(g, 0.08, 0.07, 0.16, '#e5e7eb', 0, h - 0.06, 0.1, 8);
  for (let i = 0; i < 3; i += 1) cyl(g, 0.01, 0.01, 0.28, C.woodDark, -0.03 + i * 0.03, h + 0.02, 0.1, 4);
}

// ---------- 影片部 ----------

export function timelineScreen(g, { w, d }, ctx) {
  const sw = w - 0.6;
  const sh = sw / 1.6;
  const z = back(d) + 0.05;
  soft(g, sw + 0.12, sh + 0.12, 0.08, '#111827', 0, 1.0, z, 0.03);
  plane(g, sw, sh, textured(ctx.screen('timeline')), 0, 1.06 + sh / 2, z + 0.045);
}

export function editDesk(g, { w, d }, ctx) {
  const h = desk(g, w, d, { top: '#2b2b33', leg: '#111827' });
  monitor(g, -0.5, h, -0.2, 0.85, 0.5, ctx.screen('timeline'));
  monitor(g, 0.45, h, -0.2, 0.85, 0.5, ctx.screen('timeline'));
  keyboard(g, 0, h, 0.25);
  box(g, 0.34, 0.03, 0.26, '#111827', w / 2 - 0.45, h, 0.2);
  for (let i = 0; i < 5; i += 1) {
    box(g, 0.068, 0.03, 0.06, i % 2 ? C.white : '#111827', w / 2 - 0.59 + i * 0.068, h + 0.03, 0.06);
  }
  for (const x of [-w / 2 + 0.2, w / 2 - 0.2]) soft(g, 0.18, 0.3, 0.2, '#111827', x, h, -0.2, 0.03);
}

export function tripodCamera(g, { h }) {
  const head = h - 0.45;
  for (let i = 0; i < 3; i += 1) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
    const leg = cyl(g, 0.025, 0.03, head + 0.05, '#1f2937', Math.cos(a) * 0.28, 0, Math.sin(a) * 0.28, 5);
    leg.rotation.z = Math.cos(a) * 0.2;
    leg.rotation.x = -Math.sin(a) * 0.2;
  }
  cyl(g, 0.06, 0.06, 0.12, '#111827', 0, head, 0, 8);
  soft(g, 0.42, 0.34, 0.62, '#2b2b33', 0, head + 0.1, 0.02, 0.05);
  const lens = cyl(g, 0.13, 0.15, 0.4, '#111827', 0, head + 0.27 - 0.2, 0.45, 12);
  lens.rotation.x = Math.PI / 2;
  lens.position.y = head + 0.27;
  const glass = cyl(g, 0.1, 0.1, 0.02, glow('#38bdf8'), 0, 0, 0.66, 12, { cast: false });
  glass.rotation.x = Math.PI / 2;
  glass.position.y = head + 0.27;
  soft(g, 0.2, 0.16, 0.24, '#111827', 0.22, head + 0.3, -0.2, 0.03);
  box(g, 0.08, 0.06, 0.02, glow('#ef4444'), -0.12, head + 0.38, 0.33, { cast: false });
  box(g, 0.06, 0.2, 0.06, '#dc2626', 0, head + 0.44, -0.12);
}

export function softbox(g, { h }) {
  for (let i = 0; i < 3; i += 1) {
    const a = (i / 3) * Math.PI * 2;
    const leg = box(g, 0.03, 0.4, 0.03, '#1f2937', Math.cos(a) * 0.18, 0, Math.sin(a) * 0.18);
    leg.rotation.z = Math.cos(a) * 0.5;
    leg.rotation.x = -Math.sin(a) * 0.5;
  }
  cyl(g, 0.02, 0.02, h - 0.5, '#1f2937', 0, 0.2, 0, 6);
  const panel = new THREE.Group();
  soft(panel, 0.75, 0.6, 0.3, '#1f2937', 0, -0.3, 0, 0.04);
  box(panel, 0.68, 0.54, 0.03, glow('#fff7e6'), 0, -0.27, 0.165, { cast: false });
  panel.position.set(0, h - 0.4, 0);
  // 微微朝下、朝西南打向攝影機前方的拍攝區，同時讓發光面朝向觀看鏡頭
  panel.rotation.x = 0.12;
  panel.rotation.y = -0.25;
  g.add(panel);
}

export function driveRack(g, { w, d, h }) {
  box(g, w, h, d, '#1f2937', 0, 0, 0);
  for (let s = 0; s < 4; s += 1) {
    const y = 0.12 + s * 0.36;
    for (let i = 0; i < 6; i += 1) {
      const x = -w / 2 + 0.25 + i * ((w - 0.5) / 5);
      box(g, 0.32, 0.24, 0.05, '#374151', x, y, d / 2);
      box(g, 0.04, 0.03, 0.02, glow(i % 2 ? '#22c55e' : '#f97316'), x + 0.1, y + 0.18, d / 2 + 0.03, { cast: false });
    }
  }
}

export function beanBag(g, { w, d }) {
  const bag = ball(g, 0.5, '#b91c1c', 0, 0.32, 0, 1);
  bag.scale.set(w / 1.0, 0.62, d / 1.0);
  const top = ball(g, 0.32, '#dc2626', 0, 0.55, -0.15, 1);
  top.scale.set(w / 1.1, 0.7, 0.8);
}

// ---------- 老闆室 ----------

export function royalRug(g, { w, d }) {
  rug(g, w, d, C.gold, C.burgundy);
  box(g, w - 0.8, 0.03, d - 0.8, '#8f2a3a', 0, 0.002, 0, { cast: false });
  const emblem = cyl(g, 0.7, 0.7, 0.035, C.gold, 0, 0.002, 0, 16, { cast: false });
  emblem.receiveShadow = true;
  cyl(g, 0.6, 0.6, 0.04, C.orange, 0, 0.002, 0, 16, { cast: false });
}

export function bossDesk(g, { w, d }) {
  const h = 0.8;
  soft(g, w, 0.08, d, C.royal, 0, h - 0.08, 0, 0.03);
  box(g, w + 0.04, 0.03, d + 0.04, C.gold, 0, h - 0.1, 0);
  soft(g, w - 0.1, h - 0.1, 0.12, C.royal, 0, 0, d / 2 - 0.12, 0.03);
  for (const x of [-w / 2 + 0.35, w / 2 - 0.35]) {
    soft(g, 0.6, h - 0.1, d - 0.1, C.royal, x, 0, 0, 0.03);
    box(g, 0.5, 0.04, 0.02, C.gold, x, h * 0.6, d / 2 - 0.03);
    box(g, 0.5, 0.04, 0.02, C.gold, x, h * 0.3, d / 2 - 0.03);
  }
  box(g, w - 1.4, 0.04, 0.02, C.gold, 0, h * 0.55, d / 2 - 0.05);
  // 金色檯燈
  cyl(g, 0.12, 0.14, 0.04, C.gold, -w / 2 + 0.35, h, -0.3, 10);
  cyl(g, 0.02, 0.02, 0.4, C.gold, -w / 2 + 0.35, h + 0.04, -0.3, 6);
  cyl(g, 0.1, 0.2, 0.2, '#f4d98b', -w / 2 + 0.35, h + 0.38, -0.3, 10);
  // 桌上物品
  soft(g, 0.5, 0.02, 0.34, '#d1d5db', 0.2, h, -0.05, 0.01);
  const screen = box(g, 0.5, 0.32, 0.02, '#1f2937', 0.2, h + 0.02, -0.22);
  screen.rotation.x = -0.25;
  box(g, 0.36, 0.08, 0.06, C.gold, -0.55, h, 0.35);
  for (let i = 0; i < 3; i += 1) box(g, 0.3, 0.01, 0.4, C.paper, w / 2 - 0.5, h + i * 0.012, 0.05);
  ball(g, 0.12, C.orange, w / 2 - 0.25, h + 0.12, -0.4, 1);
}

export function highBackChair(g, { w, d, h }) {
  cyl(g, 0.32, 0.32, 0.05, C.gold, 0, 0.03, 0, 5);
  cyl(g, 0.04, 0.04, 0.35, C.gold, 0, 0.08, 0, 6);
  soft(g, w * 0.8, 0.14, d * 0.7, C.burgundy, 0, 0.42, 0.05, 0.05);
  soft(g, w * 0.82, h - 0.5, 0.16, C.burgundy, 0, 0.5, -d / 2 + 0.15, 0.07);
  soft(g, w * 0.6, 0.3, 0.06, '#8f2a3a', 0, h - 0.45, -d / 2 + 0.25, 0.04);
  for (const x of [-w * 0.42, w * 0.42]) soft(g, 0.1, 0.24, d * 0.6, C.burgundy, x, 0.5, 0.05, 0.04);
}

function trophy(g, x, y, z, scale = 1) {
  box(g, 0.2 * scale, 0.08 * scale, 0.2 * scale, C.woodDark, x, y, z);
  cyl(g, 0.025 * scale, 0.05 * scale, 0.14 * scale, C.gold, x, y + 0.08 * scale, z, 6);
  cyl(g, 0.13 * scale, 0.06 * scale, 0.2 * scale, C.gold, x, y + 0.22 * scale, z, 10);
  for (const s of [-1, 1]) {
    const handle = ring(g, 0.05 * scale, 0.014 * scale, C.gold, x + s * 0.14 * scale, y + 0.34 * scale, z, 8);
    handle.rotation.y = 0;
  }
}

function medal(g, x, y, z) {
  box(g, 0.06, 0.18, 0.01, '#dc2626', x, y + 0.1, z);
  cyl(g, 0.07, 0.07, 0.02, C.gold, x, y, z + 0.01, 12).rotation.x = Math.PI / 2;
}

/** 獎盃櫃：酒紅色內襯讓金色獎盃清楚可見；下層放籃球。 */
export function trophyCabinet(g, { w, d, h }) {
  const frame = C.royal;
  const back = -d / 2 + 0.03;
  box(g, w, h, 0.06, frame, 0, 0, back);
  box(g, w - 0.12, h - 0.16, 0.02, C.burgundy, 0, 0.08, back + 0.04);
  for (const x of [-w / 2 + 0.04, w / 2 - 0.04]) box(g, 0.08, h, d, frame, x, 0, 0);
  box(g, w, 0.1, d, frame, 0, 0, 0);
  box(g, w + 0.08, 0.1, d + 0.06, frame, 0, h - 0.1, 0);
  box(g, w + 0.1, 0.04, d + 0.08, C.gold, 0, h, 0);
  const levels = [0.1, 0.78, 1.42];
  for (const [i, y] of levels.entries()) {
    if (i > 0) box(g, w - 0.08, 0.04, d - 0.04, frame, 0, y - 0.04, 0);
    box(g, w - 0.08, 0.03, 0.03, C.gold, 0, y - 0.04, d / 2 - 0.02);
  }
  // 前緣金邊
  for (const x of [-w / 2 + 0.02, w / 2 - 0.02]) box(g, 0.04, h - 0.1, 0.03, C.gold, x, 0.05, d / 2 + 0.005);
  // 下層：籃球
  ball(g, 0.2, C.orange, -w / 4, 0.3, 0.02, 1);
  ball(g, 0.2, C.orange, w / 4, 0.3, 0.02, 1);
  // 中層：三座獎盃
  for (let i = 0; i < 3; i += 1) trophy(g, -w / 2 + (w / 3) * (i + 0.5), levels[1], 0.04, 1.35);
  // 上層：大獎盃與兩面獎牌
  trophy(g, 0, levels[2], 0.04, 1.6);
  medal(g, -w / 3, levels[2] + 0.2, back + 0.06);
  medal(g, w / 3, levels[2] + 0.2, back + 0.06);
}

export function ballRack(g, { w, d, h }) {
  for (const x of [-w / 2 + 0.04, w / 2 - 0.04]) {
    box(g, 0.05, h, 0.05, C.gold, x, 0, -d / 2 + 0.08);
    box(g, 0.05, h, 0.05, C.gold, x, 0, d / 2 - 0.08);
  }
  for (const y of [0.3, 0.8]) {
    box(g, w, 0.04, 0.04, C.gold, 0, y, -d / 2 + 0.08);
    box(g, w, 0.04, 0.04, C.gold, 0, y, d / 2 - 0.08);
    const count = Math.floor(w / 0.32);
    for (let i = 0; i < count; i += 1) {
      const x = -w / 2 + (w / count) * (i + 0.5);
      ball(g, 0.14, C.orange, x, y + 0.17, 0, 1);
      ring(g, 0.142, 0.008, C.black, x, y + 0.17, 0, 12).rotation.y = Math.PI / 2;
    }
  }
}

export function whiteboard(g, { w, d, h }) {
  for (const x of [-w / 2 + 0.1, w / 2 - 0.1]) {
    box(g, 0.05, h - 0.1, 0.05, C.metal, x, 0.1, 0);
    box(g, 0.05, 0.04, d, C.metal, x, 0.06, 0);
    for (const z of [-d / 2 + 0.05, d / 2 - 0.05]) ball(g, 0.04, C.black, x, 0.04, z, 0);
  }
  box(g, w - 0.1, 1.1, 0.06, C.metal, 0, h - 1.25, 0);
  box(g, w - 0.2, 1.0, 0.07, mat('#ffffff'), 0, h - 1.2, 0);
  box(g, w - 0.4, 0.04, 0.12, C.metal, 0, h - 1.27, 0.06);
  for (const [x, c] of [[-0.3, '#2563eb'], [-0.15, '#dc2626'], [0, C.black]]) box(g, 0.1, 0.02, 0.02, c, x, h - 1.23, 0.08);
}

export function coffeeTable(g, { w, d, h }) {
  soft(g, w, 0.06, d, C.royal, 0, h - 0.06, 0, 0.02);
  for (const x of [-w / 2 + 0.1, w / 2 - 0.1]) {
    for (const z of [-d / 2 + 0.1, d / 2 - 0.1]) cyl(g, 0.025, 0.02, h - 0.06, C.gold, x, 0, z, 6);
  }
  cyl(g, 0.05, 0.04, 0.09, C.paper, 0.2, h, 0.05, 8);
  box(g, 0.3, 0.02, 0.22, '#d9b98a', -0.25, h, 0);
}

export function leatherSofa(g, { w, d, h }) {
  sofa(g, w, d, { color: C.leather, cushion: '#6d3526', legs: C.gold, h });
}

export function gachaMachine(g, { w, h }) {
  const s = Math.min(w, 1);
  soft(g, s * 0.75, 0.75, s * 0.75, '#dc2626', 0, 0, 0, 0.06);
  box(g, s * 0.3, 0.2, 0.02, C.gold, 0, 0.42, s * 0.375);
  const knob = cyl(g, 0.09, 0.09, 0.06, C.gold, 0, 0, s * 0.39, 10);
  knob.rotation.x = Math.PI / 2;
  knob.position.y = 0.38;
  box(g, 0.16, 0.12, 0.04, C.black, 0, 0.1, s * 0.37);
  cyl(g, s * 0.34, s * 0.36, 0.06, C.gold, 0, 0.75, 0, 10);
  const colors = ['#facc15', '#22c55e', '#38bdf8', '#ec4899'];
  for (let i = 0; i < 9; i += 1) {
    const a = i * 2.4;
    const r = 0.08 + (i % 3) * 0.06;
    ball(g, 0.07, colors[i % colors.length], Math.cos(a) * r, 0.88 + (i % 3) * 0.1, Math.sin(a) * r, 0);
  }
  const dome = ball(g, s * 0.34, new THREE.MeshLambertMaterial({ color: '#dbeafe', transparent: true, opacity: 0.35 }), 0, 1.05, 0, 1, { cast: false, receive: false });
  dome.renderOrder = 2;
  cyl(g, 0.12, 0.16, 0.12, '#dc2626', 0, h - 0.24, 0, 10);
  ball(g, 0.06, C.gold, 0, h - 0.08, 0, 0);
}

// ---------- 社群部 ----------

export function roundRug(g, { w, d }) {
  const r = Math.min(w, d) / 2;
  const outer = cyl(g, r, r, 0.02, '#f9a8d4', 0, 0.002, 0, 20, { cast: false });
  outer.scale.x = w / d;
  const inner = cyl(g, r - 0.2, r - 0.2, 0.025, '#fbcfe8', 0, 0.002, 0, 20, { cast: false });
  inner.scale.x = w / d;
}

export function tvStand(g, { w, d }) {
  soft(g, w, 0.45, d, '#f5e6ef', 0, 0, 0, 0.04);
  for (const x of [-w / 4, w / 4]) box(g, w / 2 - 0.1, 0.32, 0.02, '#fbcfe8', x, 0.06, d / 2);
  const tw = w - 0.3;
  const th = tw * 0.5625;
  box(g, 0.3, 0.04, 0.2, C.black, 0, 0.45, 0);
  box(g, 0.06, 0.2, 0.04, C.black, 0, 0.49, -0.02);
  soft(g, tw + 0.08, th + 0.08, 0.06, C.black, 0, 0.66, -0.05, 0.02);
  plane(g, tw, th, textured(T.socialScreenTexture()), 0, 0.7 + th / 2, -0.015);
}

export function bigPhone(g, { w, d, h }) {
  box(g, w * 0.7, 0.08, d * 0.8, '#e5e7eb', 0, 0, 0);
  const phone = new THREE.Group();
  const pw = Math.min(w * 0.75, (h - 0.15) / 2);
  const ph = pw * 2;
  soft(phone, pw, ph, 0.14, '#111827', 0, 0, 0, 0.12);
  plane(phone, pw - 0.12, ph - 0.26, textured(T.phoneTexture()), 0, ph / 2, 0.072);
  box(phone, 0.2, 0.04, 0.02, '#374151', 0, ph - 0.09, 0.072);
  phone.position.set(0, 0.08, 0);
  phone.rotation.x = -0.08;
  g.add(phone);
  box(g, 0.1, 0.5, 0.1, '#9ca3af', 0, 0.08, -0.15);
}

export function ringLight(g, { h }) {
  for (let i = 0; i < 3; i += 1) {
    const a = (i / 3) * Math.PI * 2;
    const leg = box(g, 0.03, 0.45, 0.03, '#1f2937', Math.cos(a) * 0.2, 0, Math.sin(a) * 0.2);
    leg.rotation.z = Math.cos(a) * 0.5;
    leg.rotation.x = -Math.sin(a) * 0.5;
  }
  cyl(g, 0.018, 0.018, h - 0.65, '#1f2937', 0, 0.25, 0, 6);
  const r = 0.36;
  ring(g, r, 0.05, glow('#fff7e6'), 0, h - r - 0.05, 0, 20, { cast: false });
  ring(g, r + 0.05, 0.025, '#1f2937', 0, h - r - 0.05, -0.02, 20);
  soft(g, 0.1, 0.2, 0.02, '#111827', 0, h - r - 0.15, 0.02, 0.02);
}

export function postDesk(g, { w, d }, ctx) {
  const h = desk(g, w, d, { top: '#fdf2f8', leg: '#be185d' });
  soft(g, 0.5, 0.02, 0.34, '#d1d5db', -0.3, h, 0.1, 0.01);
  const lid = box(g, 0.5, 0.32, 0.02, '#e5e7eb', -0.3, h + 0.02, -0.08);
  lid.rotation.x = -0.25;
  monitor(g, 0.7, h, -0.25, 0.7, 0.42, ctx.screen('social'));
  soft(g, 0.09, 0.16, 0.02, '#111827', 0.15, h, 0.2, 0.02).rotation.x = -1.2;
  cyl(g, 0.045, 0.04, 0.1, '#db2777', -w / 2 + 0.25, h, 0.2, 8);
  plantPot(g, w / 2 - 0.25, 0.25, 0.45, '#f9a8d4');
}

export function smallSofa(g, { w, d, h }) {
  sofa(g, w, d, { color: '#ec4899', cushion: '#f9a8d4', legs: '#f5e6ef', h });
  soft(g, 0.36, 0.32, 0.12, '#fde68a', -w / 2 + 0.45, 0.49, -d / 2 + 0.32, 0.06).rotation.z = 0.2;
}

function heartShape(size) {
  const s = size;
  const shape = new THREE.Shape();
  shape.moveTo(0, -s * 0.9);
  shape.bezierCurveTo(-s * 0.2, -s * 0.6, -s, -s * 0.2, -s, s * 0.25);
  shape.bezierCurveTo(-s, s * 0.75, -s * 0.35, s * 0.95, 0, s * 0.5);
  shape.bezierCurveTo(s * 0.35, s * 0.95, s, s * 0.75, s, s * 0.25);
  shape.bezierCurveTo(s, -s * 0.2, s * 0.2, -s * 0.6, 0, -s * 0.9);
  return shape;
}

export function heartDeco(g, { w }, ctx) {
  const size = w * 0.38;
  const heart = extrude(g, heartShape(size), 0.1, '#e11d48');
  heart.position.set(0, ctx.wallTop + size * 0.95, -0.05);
  box(g, 0.08, 0.1, 0.08, '#be185d', 0, ctx.wallTop, 0);
}

export function bubbleDeco(g, { w }, ctx) {
  const shape = new THREE.Shape();
  const bw = w * 0.9;
  const bh = bw * 0.6;
  shape.moveTo(-bw / 2, 0);
  shape.lineTo(-bw / 2, bh);
  shape.lineTo(bw / 2, bh);
  shape.lineTo(bw / 2, 0);
  shape.lineTo(-bw * 0.05, 0);
  shape.lineTo(-bw * 0.3, -bh * 0.3);
  shape.lineTo(-bw * 0.25, 0);
  shape.closePath();
  const bubble = extrude(g, shape, 0.08, C.white);
  bubble.position.set(0, ctx.wallTop + 0.2, -0.04);
  for (let i = -1; i <= 1; i += 1) ball(g, 0.05, '#db2777', i * bw * 0.25, ctx.wallTop + 0.2 + bh / 2, 0.06, 0);
  box(g, 0.08, 0.12, 0.08, '#be185d', 0, ctx.wallTop, 0);
}
