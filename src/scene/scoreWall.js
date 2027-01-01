// 第 6C 階段：數據部牆上的比分大螢幕（Canvas 貼圖）。顯示目前選的場次，和面板、文字版用同一份 data/scoreView.js。
// 貼圖大小和原本的示範畫面一樣（1024×384），跟著靜態場景合併，不多一次繪製；內容沒變就不重畫。
// 「手動更新／非即時」固定畫在最下面一整條，不管有沒有場次、是不是進行中都看得到。
import * as THREE from 'three';
import { FONT } from './textures.js';

const SIZE = { width: 1024, height: 384 };
const INK = '#0b1830';
/** 狀態底色（文字才是意思，顏色只是輔助）。 */
const STATUS = {
  live: { fill: '#dc2626', ink: '#ffffff' },
  scheduled: { fill: '#1d4ed8', ink: '#ffffff' },
  finished: { fill: '#475569', ink: '#ffffff' },
};

/**
 * 大螢幕上會出現的文字（純函式；畫面只畫這些，測試也用它核對和面板一致）。
 * @param {ReturnType<typeof import('../data/scoreView.js').scoreView> | null} view
 */
export function wallText(view) {
  if (!view) return null;
  if (view.empty) return { notice: view.notice, empty: view.emptyText };
  const { game } = view;
  return {
    notice: view.notice,
    position: view.position,
    home: game.home,
    away: game.away,
    homeScore: game.homeScore,
    awayScore: game.awayScore,
    versus: game.started ? '' : game.scoreText,
    status: game.status,
    statusText: game.statusText,
    quarterText: game.quarterText,
    when: game.when,
    hint: game.hint,
  };
}

/** 依可用寬度縮小字級；縮到 min 仍放不下就截斷並加「…」（完整名稱在面板與文字版）。 */
function fit(ctx, text, maxWidth, size, { weight = 800, min = 30 } = {}) {
  for (let current = size; current >= min; current -= 2) {
    ctx.font = `${weight} ${current}px ${FONT}`;
    if (ctx.measureText(text).width <= maxWidth) return text;
  }
  ctx.font = `${weight} ${min}px ${FONT}`;
  const chars = [...text];
  while (chars.length > 1 && ctx.measureText(`${chars.join('')}…`).width > maxWidth) chars.pop();
  return `${chars.join('')}…`;
}

function paint(ctx, text) {
  const { width: w, height: h } = SIZE;
  const band = 76;
  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const write = (value, x, y, max, size, color, options) => {
    if (!value) return;
    ctx.fillStyle = color;
    ctx.fillText(fit(ctx, value, max, size, options), x, y);
  };

  if (text?.empty) write(text.empty, w / 2, (h - band) / 2 + 6, w - 120, 84, '#e2e8f0');
  else if (text) {
    const left = w * 0.205;
    const right = w * 0.795;
    const side = w * 0.37;
    write(text.home, left, 66, side, 58, '#7dd3fc', { weight: 700 });
    write(text.away, right, 66, side, 58, '#7dd3fc', { weight: 700 });
    write(text.homeScore, left, 190, side, 168, '#fbbf24');
    write(text.awayScore, right, 190, side, 168, '#fbbf24');
    // 中央：狀態、節次、時間；還沒開始的場次中央改寫大大的 VS
    const status = STATUS[text.status] ?? STATUS.finished;
    ctx.fillStyle = status.fill;
    ctx.beginPath();
    ctx.roundRect(w / 2 - 92, 34, 184, 62, 14);
    ctx.fill();
    write(text.statusText, w / 2, 67, 168, 46, status.ink);
    if (text.versus) write(text.versus, w / 2, 176, 220, 128, '#fbbf24');
    else write(text.quarterText, w / 2, 150, 200, 54, '#ffffff');
    write(text.when, w / 2, text.versus ? 262 : 216, 250, 42, '#cbd5e1', { weight: 700 });
    if (text.hint) {
      // 時間已過的預定場：提示寫在兩隊名稱下面（未開始的場次沒有比分，不會蓋到數字）
      const [first, second = ''] = text.hint.split('、');
      write(first, left, 176, side, 44, '#fbbf24', { weight: 700 });
      write(second, right, 176, side, 44, '#fbbf24', { weight: 700 });
    }
  }

  // 最下面一整條：手動更新／非即時（＋第幾場）
  ctx.fillStyle = '#fbbf24';
  ctx.fillRect(0, h - band, w, band);
  if (text) {
    write(text.notice, text.position ? w * 0.36 : w / 2, h - band / 2 - 2, w * 0.6, 54, INK);
    write(text.position, w * 0.84, h - band / 2 - 2, w * 0.26, 46, INK);
  }
  ctx.strokeStyle = '#2563eb';
  ctx.lineWidth = 12;
  ctx.strokeRect(6, 6, w - 12, h - 12);
}

/** 建立大螢幕貼圖；draw(view) 在內容改變時重畫。 */
export function createScoreWall() {
  const canvas = document.createElement('canvas');
  canvas.width = SIZE.width;
  canvas.height = SIZE.height;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  let shown = null;
  let key = null;
  let draws = 0;

  return {
    canvas,
    texture,
    /** 目前畫在牆上的文字（測試與除錯用）。 */
    get shown() {
      return shown;
    },
    get draws() {
      return draws;
    },
    /** @returns {boolean} 有沒有真的重畫（內容沒變時為 false） */
    draw(view) {
      const text = wallText(view);
      const next = JSON.stringify(text);
      if (next === key) return false;
      key = next;
      shown = text;
      paint(ctx, text);
      texture.needsUpdate = true;
      draws += 1;
      return true;
    },
    dispose() {
      texture.dispose();
    },
  };
}
