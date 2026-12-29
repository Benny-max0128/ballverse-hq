// 以 Canvas 繪製的貼圖：招牌、螢幕、海報與地板紋理。
// 招牌文字由呼叫端從 company.json 傳入；其餘畫面只是裝飾，不含任何公司數據。
import * as THREE from 'three';

export const FONT = '"PingFang TC", "Noto Sans TC", "Microsoft JhengHei", "WenQuanYi Zen Hei", sans-serif';

const textures = [];

function makeTexture(width, height, draw, { repeat } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  draw(ctx, width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  if (repeat) {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(...repeat);
  }
  textures.push(texture);
  return texture;
}

export function disposeTextures() {
  for (const texture of textures.splice(0)) texture.dispose();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** 依可用寬度縮小字級，避免長名稱超出招牌。 */
function fitText(ctx, text, maxWidth, size, weight = 700) {
  let current = size;
  do {
    ctx.font = `${weight} ${current}px ${FONT}`;
    current -= 2;
  } while (ctx.measureText(text).width > maxWidth && current > 12);
}

/** 房間招牌：部門名稱＋部門長。 */
export function signTexture({ title, subtitle, color, dark = false }) {
  return makeTexture(1024, 256, (ctx, w, h) => {
    ctx.fillStyle = dark ? '#3b1420' : '#fffaf2';
    roundRect(ctx, 0, 0, w, h, 28);
    ctx.fill();
    ctx.fillStyle = color;
    roundRect(ctx, 22, 22, 26, h - 44, 13);
    ctx.fill();
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    // 描邊加粗：裝置沒有粗體中文字型時仍清楚
    const ink = dark ? '#f4d98b' : '#2f2019';
    ctx.fillStyle = ink;
    ctx.strokeStyle = ink;
    fitText(ctx, title, w - 130, 124);
    ctx.lineWidth = 5;
    ctx.strokeText(title, 86, h * 0.38);
    ctx.fillText(title, 86, h * 0.38);
    const soft = dark ? '#e9cfa0' : '#5b4637';
    ctx.fillStyle = soft;
    ctx.strokeStyle = soft;
    fitText(ctx, subtitle, w - 130, 62, 600);
    ctx.lineWidth = 2;
    ctx.strokeText(subtitle, 90, h * 0.78);
    ctx.fillText(subtitle, 90, h * 0.78);
  });
}

/** 主入口雨遮上的公司招牌。 */
export function entranceTexture(text) {
  return makeTexture(1024, 192, (ctx, w, h) => {
    ctx.fillStyle = '#4a2c1d';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f08a3e';
    ctx.beginPath();
    ctx.arc(110, h / 2, 58, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#2f1a10';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(110, h / 2, 58, 0, Math.PI * 2);
    ctx.moveTo(52, h / 2);
    ctx.lineTo(168, h / 2);
    ctx.moveTo(110, h / 2 - 58);
    ctx.lineTo(110, h / 2 + 58);
    ctx.stroke();
    ctx.fillStyle = '#fff3e0';
    ctx.textBaseline = 'middle';
    fitText(ctx, text, w - 240, 96);
    ctx.fillText(text, 200, h / 2 + 4);
  });
}

/** 數據部大比分螢幕：明確標示為示範畫面。 */
export function scoreboardTexture() {
  return makeTexture(1024, 384, (ctx, w, h) => {
    ctx.fillStyle = '#0b1830';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#2563eb';
    ctx.lineWidth = 10;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#7dd3fc';
    ctx.font = `700 54px ${FONT}`;
    ctx.fillText('主隊', w * 0.2, h * 0.28);
    ctx.fillText('客隊', w * 0.8, h * 0.28);
    ctx.fillStyle = '#fbbf24';
    ctx.font = `800 150px ${FONT}`;
    ctx.fillText('--', w * 0.2, h * 0.6);
    ctx.fillText('--', w * 0.8, h * 0.6);
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 86px ${FONT}`;
    ctx.fillText('示範畫面', w / 2, h * 0.45);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = `600 36px ${FONT}`;
    ctx.fillText('正式比分第 6 階段接入', w / 2, h * 0.78);
  });
}

/** 一般螢幕畫面，只畫抽象介面，不放任何數字。 */
export function screenTexture(kind) {
  return makeTexture(256, 160, (ctx, w, h) => {
    const bg = { sheet: '#f8fafc', layout: '#e6f4f3', timeline: '#1f1f27', social: '#fff1f6', chart: '#0f2342', code: '#16213a' }[kind] ?? '#1e293b';
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    if (kind === 'sheet') {
      ctx.fillStyle = '#2563eb';
      ctx.fillRect(0, 0, w, 22);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2;
      for (let y = 22; y < h; y += 18) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
      for (let x = 0; x < w; x += 48) { ctx.beginPath(); ctx.moveTo(x, 22); ctx.lineTo(x, h); ctx.stroke(); }
      ctx.fillStyle = '#94a3b8';
      for (let y = 28; y < h - 8; y += 18) for (let x = 6; x < w; x += 48) ctx.fillRect(x, y, 18 + ((x + y) % 22), 6);
    } else if (kind === 'chart') {
      const bars = [0.45, 0.7, 0.55, 0.85, 0.6, 0.75];
      bars.forEach((v, i) => {
        ctx.fillStyle = i % 2 ? '#38bdf8' : '#2563eb';
        ctx.fillRect(20 + i * 38, h - 16 - v * (h - 40), 24, v * (h - 40));
      });
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 4;
      ctx.beginPath();
      bars.forEach((v, i) => ctx.lineTo(32 + i * 38, h - 30 - v * (h - 60)));
      ctx.stroke();
    } else if (kind === 'layout') {
      ctx.fillStyle = '#0e9594';
      ctx.fillRect(14, 12, 92, 136);
      ctx.fillStyle = '#ffffff';
      for (let i = 0; i < 5; i += 1) ctx.fillRect(22, 36 + i * 22, 76, 12);
      ctx.fillStyle = '#9ccfcd';
      for (let i = 0; i < 6; i += 1) ctx.fillRect(122, 16 + i * 22, 120 - (i % 3) * 20, 10);
    } else if (kind === 'timeline') {
      ctx.fillStyle = '#3a3a48';
      ctx.fillRect(0, 0, w, 86);
      ctx.fillStyle = '#dc2626';
      ctx.beginPath(); ctx.moveTo(116, 26); ctx.lineTo(146, 43); ctx.lineTo(116, 60); ctx.fill();
      const tracks = ['#f97316', '#22c55e', '#38bdf8'];
      tracks.forEach((c, i) => {
        for (let x = 6; x < w; x += 64) { ctx.fillStyle = c; ctx.fillRect(x + i * 9, 96 + i * 20, 44, 14); }
      });
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(150, 88, 3, 70);
    } else if (kind === 'social') {
      ctx.fillStyle = '#db2777';
      for (let i = 0; i < 3; i += 1) for (let j = 0; j < 2; j += 1) {
        ctx.globalAlpha = 0.25 + ((i + j) % 3) * 0.25;
        ctx.fillRect(14 + i * 80, 14 + j * 72, 70, 62);
      }
      ctx.globalAlpha = 1;
    } else {
      ctx.fillStyle = '#60a5fa';
      for (let y = 14; y < h; y += 16) ctx.fillRect(14 + (y % 48), y, 60 + ((y * 7) % 110), 6);
    }
  });
}

/** 大月曆牆：通用格子與便利貼，不代表任何真實日期或賽程。 */
export function calendarTexture() {
  return makeTexture(1024, 288, (ctx, w, h) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#0e9594';
    ctx.fillRect(0, 0, w, 64);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 34px ${FONT}`;
    const days = ['日', '一', '二', '三', '四', '五', '六'];
    const cw = w / 7;
    days.forEach((day, i) => ctx.fillText(day, cw * i + cw / 2, 33));
    ctx.strokeStyle = '#b7dcda';
    ctx.lineWidth = 3;
    const rowH = (h - 64) / 5;
    for (let r = 0; r <= 5; r += 1) { ctx.beginPath(); ctx.moveTo(0, 64 + r * rowH); ctx.lineTo(w, 64 + r * rowH); ctx.stroke(); }
    for (let c = 0; c <= 7; c += 1) { ctx.beginPath(); ctx.moveTo(c * cw, 64); ctx.lineTo(c * cw, h); ctx.stroke(); }
    const notes = ['#fde68a', '#bbf7d0', '#bae6fd', '#fecdd3'];
    [[1, 0], [4, 1], [2, 2], [6, 2], [3, 3], [0, 4], [5, 4]].forEach(([c, r], i) => {
      ctx.fillStyle = notes[i % notes.length];
      ctx.fillRect(c * cw + 18, 64 + r * rowH + 12, cw - 36, rowH - 24);
    });
  });
}

/** 週賽程排版海報（1080×1350 比例），只有版面，沒有隊名或時間。 */
export function schedulePosterTexture() {
  return makeTexture(256, 320, (ctx, w, h) => {
    ctx.fillStyle = '#0b3b3b';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#0e9594';
    ctx.fillRect(0, 0, w, 64);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 40px ${FONT}`;
    ctx.fillText('週賽程', w / 2, 34);
    for (let i = 0; i < 5; i += 1) {
      ctx.fillStyle = i % 2 ? '#1c5a59' : '#246e6c';
      roundRect(ctx, 18, 84 + i * 44, w - 36, 34, 10);
      ctx.fill();
      ctx.fillStyle = '#f08a3e';
      ctx.beginPath(); ctx.arc(w / 2, 101 + i * 44, 9, 0, Math.PI * 2); ctx.fill();
    }
  });
}

/** 設計部海報：抽象構圖＋ MVP 字樣，不放真實球員。 */
export function posterTexture(variant) {
  const palettes = [
    ['#2e1065', '#7c3aed', '#fbbf24'],
    ['#7c2d12', '#f97316', '#fde68a'],
    ['#0f172a', '#22d3ee', '#f472b6'],
  ];
  const [bg, main, accent] = palettes[variant % palettes.length];
  return makeTexture(256, 320, (ctx, w, h) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = main;
    ctx.beginPath();
    ctx.arc(w * 0.55, h * 0.42, 86, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = bg;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(w * 0.55 - 86, h * 0.42);
    ctx.lineTo(w * 0.55 + 86, h * 0.42);
    ctx.moveTo(w * 0.55, h * 0.42 - 86);
    ctx.lineTo(w * 0.55, h * 0.42 + 86);
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.textAlign = 'center';
    ctx.font = `900 64px ${FONT}`;
    ctx.fillText('MVP', w / 2, h - 40);
  });
}

/** 大手機立牌的畫面：貼文卡片與愛心圖示。 */
export function phoneTexture() {
  return makeTexture(256, 512, (ctx, w, h) => {
    ctx.fillStyle = '#fff7fb';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#db2777';
    ctx.fillRect(0, 0, w, 56);
    ctx.fillStyle = '#fbcfe8';
    roundRect(ctx, 20, 76, w - 40, 250, 18);
    ctx.fill();
    ctx.fillStyle = '#f08a3e';
    ctx.beginPath(); ctx.arc(w / 2, 200, 70, 0, Math.PI * 2); ctx.fill();
    drawHeart(ctx, 52, 372, 26, '#e11d48');
    ctx.fillStyle = '#94a3b8';
    roundRect(ctx, 100, 360, 120, 18, 9); ctx.fill();
    roundRect(ctx, 30, 410, 190, 16, 8); ctx.fill();
    roundRect(ctx, 30, 440, 150, 16, 8); ctx.fill();
  });
}

function drawHeart(ctx, x, y, s, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y + s * 0.35);
  ctx.bezierCurveTo(x, y, x - s, y, x - s, y + s * 0.4);
  ctx.bezierCurveTo(x - s, y + s * 0.8, x, y + s, x, y + s * 1.25);
  ctx.bezierCurveTo(x, y + s, x + s, y + s * 0.8, x + s, y + s * 0.4);
  ctx.bezierCurveTo(x + s, y, x, y, x, y + s * 0.35);
  ctx.fill();
}

/** 社群數據螢幕：只有圖示與長條，沒有數字。 */
export function socialScreenTexture() {
  return makeTexture(512, 288, (ctx, w, h) => {
    ctx.fillStyle = '#1f0b19';
    ctx.fillRect(0, 0, w, h);
    const icons = [['#e11d48', '♥'], ['#38bdf8', '↗'], ['#fbbf24', '▶']];
    icons.forEach(([color, symbol], i) => {
      ctx.fillStyle = color;
      ctx.font = `800 44px ${FONT}`;
      ctx.textBaseline = 'middle';
      ctx.fillText(symbol, 28, 60 + i * 82);
      ctx.globalAlpha = 0.9;
      roundRect(ctx, 90, 40 + i * 82, 120 + ((i + 1) * 97) % 260, 36, 18);
      ctx.fill();
      ctx.globalAlpha = 1;
    });
  });
}

/** 地板紋理：木地板（灰階，靠材質顏色上色）。 */
export function planksTexture() {
  return makeTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#f2f2f2';
    ctx.fillRect(0, 0, w, h);
    const rows = 8;
    for (let r = 0; r < rows; r += 1) {
      const y = (r * h) / rows;
      ctx.fillStyle = r % 2 ? '#e6e6e6' : '#ededed';
      ctx.fillRect(0, y, w, h / rows);
      ctx.fillStyle = '#c9c9c9';
      ctx.fillRect(0, y, w, 2);
      const offset = (r * 97) % w;
      ctx.fillRect(offset, y, 2, h / rows);
      ctx.fillRect((offset + w / 2) % w, y, 2, h / rows);
    }
  }, { repeat: [1, 1] });
}

/** 地磚紋理（灰階）。 */
export function tilesTexture() {
  return makeTexture(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#f4f4f4';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#d4d4d4';
    ctx.fillRect(0, 0, w, 3);
    ctx.fillRect(0, 0, 3, h);
    ctx.fillRect(0, h / 2, w, 3);
    ctx.fillRect(w / 2, 0, 3, h);
  }, { repeat: [1, 1] });
}
