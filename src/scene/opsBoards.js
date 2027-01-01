// 第 6B 階段的 3D 牌子：五部門門口燈號牌、老闆室白板的總覽、老闆桌上的「今日一件事」立牌。
// 全部畫在同一張 Canvas 貼圖（圖集）上，跟著靜態場景一起合併成一次繪製；只在資料或台灣日期改變時重畫，不每格產生物件。
// 第 6C 階段：白板上方的比賽日橫幅用同一張圖集，但要能開關，所以是獨立的網格（不是比賽日時不顯示、不繪製）。
// 牌子上只放圖形、短字與天數；完整內容一律用 DOM 卡片與面板顯示（手機上 3D 小字不易讀）。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { DOOR_SIGNS, getDoorSignPlacement, getPlacedItems } from './layout.js';
import { box } from './kit.js';
import { FONT } from './textures.js';

const ATLAS = { width: 1024, height: 512 };
/** 圖集上的區塊（px）；區塊之間留空，縮小顯示時不會互相滲色。門口牌比例 3.2:1。 */
export const REGIONS = {
  board: { x: 0, y: 0, w: 512, h: 184 },
  stand: { x: 0, y: 200, w: 256, h: 144 },
  data: { x: 528, y: 0, w: 240, h: 75 },
  schedule: { x: 784, y: 0, w: 240, h: 75 },
  design: { x: 528, y: 91, w: 240, h: 75 },
  video: { x: 784, y: 91, w: 240, h: 75 },
  social: { x: 528, y: 182, w: 240, h: 75 },
  gameday: { x: 0, y: 360, w: 512, h: 96 },
};
/** 圖集底色（外框顏色）的一小塊：橫幅的側面與支架用。 */
const FRAME_CELL = { x: 300, y: 480, w: 8, h: 8 };
const DOOR_RATIO = 3.2;
const FRAME = '#4a2c1d';

/** 燈號顏色：主色用在圖形，淡色用在底色；文字一律深色（對比清楚，不只靠顏色）。 */
export const SIGNAL_COLORS = {
  green: { main: '#1f9d55', tint: '#e5f5ea' },
  yellow: { main: '#d48a00', tint: '#fff1cc' },
  red: { main: '#d64541', tint: '#fde2df' },
};
const INK = '#2f2019';

/** 把第 from 到 to 個頂點的 UV 對到圖集上的區塊。 */
function mapUv(geometry, region, from = 0, to = geometry.attributes.uv.count) {
  const uv = geometry.attributes.uv;
  for (let i = from; i < to; i += 1) {
    const u = uv.getX(i);
    const v = uv.getY(i);
    uv.setXY(i, (region.x + u * region.w) / ATLAS.width, 1 - (region.y + (1 - v) * region.h) / ATLAS.height);
  }
  return geometry;
}

/** 把平面的 UV 對到圖集上的區塊。 */
const regionPlane = (width, height, region) => mapUv(new THREE.PlaneGeometry(width, height), region);

/** 比賽日橫幅：正面（+z）是圖集上的牌面，側面與兩支短支架用外框顏色；合成一個幾何，一次繪製。 */
function bannerGeometry(width, height) {
  const panel = new THREE.BoxGeometry(width, height, 0.06);
  const front = 16; // BoxGeometry 的第 5 面（+z）是第 16–19 個頂點
  mapUv(panel, FRAME_CELL, 0, front);
  mapUv(panel, REGIONS.gameday, front, front + 4);
  mapUv(panel, FRAME_CELL, front + 4);
  const legs = [-width / 3, width / 3].map((x) =>
    mapUv(new THREE.BoxGeometry(0.06, 0.1, 0.05).translate(x, -height / 2 - 0.05, 0), FRAME_CELL));
  const merged = mergeGeometries([panel, ...legs], false);
  for (const part of [panel, ...legs]) part.dispose();
  return merged;
}

function face(group, material, width, height, region, { x, y, z, rotY = 0 }) {
  const mesh = new THREE.Mesh(regionPlane(width, height, region), material);
  mesh.position.set(x, y, z);
  mesh.rotation.y = rotY;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  group.add(mesh);
  return mesh;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** 依可用寬度縮小字級。 */
function fit(ctx, text, maxWidth, size, weight = 800) {
  let current = size;
  do {
    ctx.font = `${weight} ${current}px ${FONT}`;
    current -= 1;
  } while (ctx.measureText(text).width > maxWidth && current > 10);
}

/** 燈號圖形：● 圓、▲ 三角、■ 方塊（形狀不同，不只靠顏色）。 */
export function drawSignalIcon(ctx, level, cx, cy, r) {
  ctx.save();
  ctx.fillStyle = SIGNAL_COLORS[level].main;
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(2, r * 0.16);
  ctx.lineJoin = 'round';
  ctx.beginPath();
  if (level === 'green') ctx.arc(cx, cy, r, 0, Math.PI * 2);
  else if (level === 'yellow') {
    ctx.moveTo(cx, cy - r * 1.05);
    ctx.lineTo(cx + r * 1.08, cy + r * 0.85);
    ctx.lineTo(cx - r * 1.08, cy + r * 0.85);
    ctx.closePath();
  } else ctx.rect(cx - r * 0.86, cy - r * 0.86, r * 1.72, r * 1.72);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawDoor(ctx, r, door) {
  ctx.fillStyle = FRAME;
  ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.fillStyle = door ? SIGNAL_COLORS[door.level].tint : '#f3e6d3';
  roundRect(ctx, r.x + 4, r.y + 4, r.w - 8, r.h - 8, 10);
  ctx.fill();
  // 還沒有資料（第一次建立）時只畫空白牌面，不顯示任何燈號
  if (!door) return;
  drawSignalIcon(ctx, door.level, r.x + 36, r.y + r.h / 2, 20);
  ctx.fillStyle = INK;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  fit(ctx, door.word, r.w - 84, 30);
  ctx.fillText(door.word, r.x + 66, r.y + 26);
  const days = door.days === null ? '無未完成任務' : door.days < 0 ? '日期在今天之後' : door.daysText;
  fit(ctx, days, r.w - 84, 22, 700);
  ctx.fillText(days, r.x + 66, r.y + 55);
}

function drawBoard(ctx, r, board) {
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 6;
  ctx.strokeRect(r.x + 3, r.y + 3, r.w - 6, r.h - 6);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#1d4ed8';
  ctx.font = `800 40px ${FONT}`;
  ctx.fillText('總覽白板', r.x + 22, r.y + 40);
  if (!board) return;
  ctx.textAlign = 'right';
  ctx.fillStyle = '#475569';
  ctx.font = `700 24px ${FONT}`;
  ctx.fillText(`${board.date}（台灣）`, r.x + r.w - 22, r.y + 40);
  ctx.textAlign = 'left';
  const groups = [['red', board.counts.red], ['yellow', board.counts.yellow], ['green', board.counts.green]];
  groups.forEach(([level, count], i) => {
    const gx = r.x + 46 + i * 160;
    drawSignalIcon(ctx, level, gx, r.y + 98, 18);
    ctx.fillStyle = INK;
    ctx.font = `800 40px ${FONT}`;
    ctx.fillText(String(count), gx + 28, r.y + 100);
  });
  ctx.fillStyle = INK;
  const line = board.empty ? '目前沒有未完成任務 ✓' : `未完成 ${board.total} 項｜最久 ${board.maxDaysText}`;
  fit(ctx, line, r.w - 44, 26, 700);
  ctx.fillText(line, r.x + 22, r.y + 152);
}

function drawStand(ctx, r, today1) {
  ctx.fillStyle = '#3a1f14';
  ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.strokeStyle = '#c9a54a';
  ctx.lineWidth = 6;
  ctx.strokeRect(r.x + 3, r.y + 3, r.w - 6, r.h - 6);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f4d98b';
  fit(ctx, '今日一件事', r.w - 30, 36);
  ctx.fillText('今日一件事', r.x + r.w / 2, r.y + 44);
  if (!today1) return;
  if (today1.empty) {
    ctx.fillStyle = '#d9f99d';
    fit(ctx, '✓ 全部完成', r.w - 30, 30);
    ctx.fillText('✓ 全部完成', r.x + r.w / 2, r.y + 100);
    return;
  }
  ctx.fillStyle = '#ffffff';
  fit(ctx, today1.word, r.w - 90, 30);
  const width = ctx.measureText(today1.word).width;
  const left = r.x + (r.w - (width + 46)) / 2;
  drawSignalIcon(ctx, today1.level, left + 16, r.y + 100, 15);
  ctx.textAlign = 'left';
  ctx.fillText(today1.word, left + 46, r.y + 100);
}

/** 比賽日橫幅：籃球圖形＋文字。 */
function drawBanner(ctx, r, text) {
  ctx.fillStyle = FRAME;
  ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.fillStyle = '#ffb454';
  roundRect(ctx, r.x + 6, r.y + 6, r.w - 12, r.h - 12, 12);
  ctx.fill();
  const cx = r.x + 62;
  const cy = r.y + r.h / 2;
  const radius = 30;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = '#e2661b';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.clip();
  ctx.beginPath();
  ctx.moveTo(cx - radius, cy);
  ctx.lineTo(cx + radius, cy);
  ctx.moveTo(cx, cy - radius);
  ctx.lineTo(cx, cy + radius);
  ctx.moveTo(cx - radius * 0.35, cy - radius);
  ctx.quadraticCurveTo(cx - radius * 1.1, cy, cx - radius * 0.35, cy + radius);
  ctx.moveTo(cx + radius * 0.35, cy - radius);
  ctx.quadraticCurveTo(cx + radius * 1.1, cy, cx + radius * 0.35, cy + radius);
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = INK;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  fit(ctx, text, r.w - 150, 66);
  ctx.fillText(text, r.x + 112 + (r.w - 134) / 2, cy + 3);
}

/**
 * 建立牌子（靜態外框＋共用一張圖集的牌面）。牌面要在場景合併前加進去，合併後仍用同一張貼圖，重畫時直接更新。
 */
export function createOpsBoards() {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS.width;
  canvas.height = ATLAS.height;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const material = new THREE.MeshBasicMaterial({ map: texture });

  const group = new THREE.Group();
  group.name = 'ops-boards';
  const placed = new Map(getPlacedItems().map((item) => [item.id, item]));

  // 門口燈號牌：立在門旁的牆頂，和房間招牌同樣的做法（深色外框＋兩支小腳）
  for (const id of Object.keys(DOOR_SIGNS)) {
    const at = getDoorSignPlacement(id);
    const width = at.width;
    const height = width / DOOR_RATIO;
    const y = at.top + 0.06;
    if (at.normal === 'z') {
      box(group, width + 0.1, height + 0.1, 0.08, FRAME, at.x, y - 0.05, at.z);
      for (const dx of [-width / 3, width / 3]) box(group, 0.07, 0.11, 0.13, FRAME, at.x + dx, at.top - 0.04, at.z);
      face(group, material, width, height, REGIONS[id], { x: at.x, y: y + height / 2, z: at.z + 0.045 });
    } else {
      box(group, 0.08, height + 0.1, width + 0.1, FRAME, at.x, y - 0.05, at.z);
      for (const dz of [-width / 3, width / 3]) box(group, 0.13, 0.11, 0.07, FRAME, at.x, at.top - 0.04, at.z + dz);
      face(group, material, width, height, REGIONS[id], { x: at.x + 0.045, y: y + height / 2, z: at.z, rotY: Math.PI / 2 });
    }
  }

  // 白板：牌面貼在白板正面（白板朝東；尺寸依 props/rooms.js 的白板：寬 w-0.2、高 1 m、底部離地 h-1.2、厚 0.07）
  {
    const item = placed.get('boss-whiteboard');
    const [x1, z1, x2, z2] = item.worldRect;
    const boardWidth = z2 - z1 - 0.2;
    const bottom = (item.h ?? 2) - 1.2;
    face(group, material, boardWidth - 0.16, 0.88, REGIONS.board, {
      x: (x1 + x2) / 2 + 0.035 + 0.006,
      y: bottom + 0.5,
      z: (z1 + z2) / 2,
      rotY: Math.PI / 2,
    });
  }

  // 今日一件事立牌：老闆桌桌面左前方（桌面高 0.8 m），面向鏡頭
  {
    const item = placed.get('boss-desk');
    const [x1, z1, x2, z2] = item.worldRect;
    const x = x1 + 0.5;
    const z = (z1 + z2) / 2 + 0.28;
    const top = 0.8;
    const w = 0.8;
    const h = 0.45;
    const rotY = Math.PI / 4;
    const nx = Math.sin(rotY);
    const nz = Math.cos(rotY);
    box(group, w + 0.06, 0.04, 0.14, '#c9a54a', x, top, z).rotation.y = rotY;
    box(group, w + 0.04, h + 0.04, 0.03, '#2a160e', x - nx * 0.01, top + 0.03, z - nz * 0.01).rotation.y = rotY;
    face(group, material, w, h, REGIONS.stand, { x: x + nx * 0.008, y: top + 0.05 + h / 2, z: z + nz * 0.008, rotY });
  }

  // 比賽日橫幅：立在白板上緣，面向東（和白板同一面）；不合併進靜態場景，才能開關
  const bannerWidth = 2.4;
  const bannerHeight = bannerWidth * (REGIONS.gameday.h / REGIONS.gameday.w);
  const banner = new THREE.Mesh(bannerGeometry(bannerWidth, bannerHeight), material);
  {
    const item = placed.get('boss-whiteboard');
    const [x1, z1, x2, z2] = item.worldRect;
    const top = (item.h ?? 2) - 0.15; // 白板外框上緣（props/rooms.js：外框底 h-1.25、高 1.1）
    banner.name = 'game-day-banner';
    banner.position.set((x1 + x2) / 2, top + 0.1 + bannerHeight / 2, (z1 + z2) / 2);
    banner.rotation.y = Math.PI / 2;
    banner.castShadow = false;
    banner.receiveShadow = false;
    banner.visible = false;
  }

  let drawn = 0;
  return {
    group,
    /** 比賽日橫幅（獨立網格，比賽日才顯示）。 */
    banner,
    texture,
    canvas,
    get draws() {
      return drawn;
    },
    /** 依營運內容重畫整張圖集（只在資料或日期改變時呼叫）。 */
    draw(model) {
      ctx.clearRect(0, 0, ATLAS.width, ATLAS.height);
      ctx.fillStyle = FRAME;
      ctx.fillRect(0, 0, ATLAS.width, ATLAS.height);
      drawBoard(ctx, REGIONS.board, model?.board ?? null);
      drawStand(ctx, REGIONS.stand, model?.today1 ?? null);
      for (const id of Object.keys(DOOR_SIGNS)) drawDoor(ctx, REGIONS[id], model?.doors.get(id) ?? null);
      const gameDay = Boolean(model?.gameDay?.on);
      if (gameDay) drawBanner(ctx, REGIONS.gameday, model.gameDay.text);
      banner.visible = gameDay;
      texture.needsUpdate = true;
      drawn += 1;
    },
    dispose() {
      banner.geometry.dispose();
      texture.dispose();
      material.dispose();
    },
  };
}
