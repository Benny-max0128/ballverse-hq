// 鏡頭：「總覽」沿用第 2 階段的入鏡方式；「跟隨」讓鏡頭跟著球球，畫面中央有一小塊不動區，
// 超出才平滑追上，並保證球球留在畫面的安全範圍內（扣掉頂欄、safe area 與搖桿區）。
// 兩種模式用同一個等角方向，只改畫面中心與縮放，切換時平滑過渡。
import * as THREE from 'three';
import { VIEW_DIRECTION } from './camera.js';
import { DIORAMA } from './layout.js';

/** 鏡頭的右方與上方（世界座標）。 */
export const CAMERA_RIGHT = new THREE.Vector3(1, 0, -1).normalize();
export const CAMERA_UP = new THREE.Vector3(-1, 2, -1).normalize();

/** 畫面方向（x 往右、y 往上）→ 地面上的世界方向 { x, z }；長度不變。 */
export function screenToGround(x, y) {
  const s = Math.SQRT1_2;
  return { x: (x - y) * s, z: (-x - y) * s };
}

/**
 * 預設縮放：手機以畫面短邊計算（直式、橫式比例一致），桌面以畫面寬度計算。
 * 手機 8 m、桌面 26 m 為使用者確認的規格。
 */
export const ZOOM = {
  phone: { initial: 8, min: 7, max: 16 },
  desktop: { initial: 26, min: 14, max: 40 },
};
export const FOLLOW = {
  /** 球球身體中心離地高度，鏡頭對準這裡。 */
  aimHeight: 0.55,
  /** 不動區（佔畫面寬、高的比例，從期望位置往外算）。 */
  deadZone: { x: 0.06, y: 0.05 },
  /** 追上的時間常數（秒）；約 0.25 秒追到。 */
  tau: 0.1,
  /** 總覽與跟隨之間的過渡時間（秒）。 */
  transition: 0.6,
  /** 球球身體在畫面上要和安全範圍邊緣保持的距離（CSS px）。 */
  margin: { x: 36, top: 56, bottom: 24 },
};

export function deviceClass({ width, height }) {
  return Math.min(width, height) <= 500 ? 'phone' : 'desktop';
}

/** 手機直式時，球球放在畫面 45% 高度，離底部搖桿遠一點。 */
export function aimFraction({ width, height }) {
  return { x: 0.5, y: deviceClass({ width, height }) === 'phone' && height > width ? 0.45 : 0.5 };
}

const smooth = (t) => t * t * (3 - 2 * t);

/** 模型台八個角在鏡頭平面上的範圍。 */
function dioramaExtent() {
  let minR = Infinity;
  let maxR = -Infinity;
  let minU = Infinity;
  let maxU = -Infinity;
  const p = new THREE.Vector3();
  for (let i = 0; i < 8; i += 1) {
    p.set(i & 1 ? DIORAMA.x2 : DIORAMA.x1, i & 2 ? 2.8 : -0.6, i & 4 ? DIORAMA.z2 : DIORAMA.z1);
    const r = p.dot(CAMERA_RIGHT);
    const u = p.dot(CAMERA_UP);
    minR = Math.min(minR, r);
    maxR = Math.max(maxR, r);
    minU = Math.min(minU, u);
    maxU = Math.max(maxU, u);
  }
  return { minR, maxR, minU, maxU };
}
const EXTENT = dioramaExtent();

/**
 * @param {THREE.OrthographicCamera} camera
 */
export function createCameraRig(camera) {
  const viewport = { width: 1, height: 1 };
  let insets = { top: 0, right: 0, bottom: 0, left: 0 };
  const overview = { cx: 0, cy: 0, scale: 1 };
  const follow = { cx: 0, cy: 0, ready: false };
  const view = { cx: 0, cy: 0, scale: 1 };
  const zoom = { phone: ZOOM.phone.initial, desktop: ZOOM.desktop.initial };
  let mode = 'overview';
  let blend = 0; // 0 = 總覽、1 = 跟隨
  let transition = FOLLOW.transition;
  const aim = new THREE.Vector3();

  const followScale = () => {
    const kind = deviceClass(viewport);
    return kind === 'phone' ? Math.min(viewport.width, viewport.height) / zoom.phone : viewport.width / zoom.desktop;
  };

  /** 球球在鏡頭平面上的座標。 */
  function aimPoint(target) {
    aim.set(target.x, target.y + FOLLOW.aimHeight, target.z);
    return { r: aim.dot(CAMERA_RIGHT), u: aim.dot(CAMERA_UP) };
  }

  /** 在 (cx, cy, scale) 下，點 (r, u) 的畫面位置。 */
  function screenOf(r, u, cx, cy, scale) {
    return { x: (r - cx) * scale + viewport.width / 2, y: viewport.height / 2 - (u - cy) * scale };
  }

  /** 讓球球在畫面上的位置是 (fx, fy) 的鏡頭中心。 */
  function centerFor(r, u, fx, fy, scale) {
    return { cx: r - (fx - 0.5) * (viewport.width / scale), cy: u + (fy - 0.5) * (viewport.height / scale) };
  }

  /** 球球必須留在的畫面範圍（CSS px）。 */
  function safeRect() {
    const m = FOLLOW.margin;
    return {
      x1: insets.left + m.x,
      x2: viewport.width - insets.right - m.x,
      y1: insets.top + m.top,
      y2: viewport.height - insets.bottom - m.bottom,
    };
  }

  /** 跟隨鏡頭的中心不超出模型台太多；但球球的可見性優先。 */
  function clampToDiorama(c, scale) {
    const hw = viewport.width / scale / 2;
    const hh = viewport.height / scale / 2;
    const fit = (value, min, max) => (min > max ? (min + max) / 2 : Math.max(min, Math.min(max, value)));
    c.cx = fit(c.cx, EXTENT.minR + hw, EXTENT.maxR - hw);
    c.cy = fit(c.cy, EXTENT.minU + hh, EXTENT.maxU - hh);
  }

  /** 如果球球跑出安全範圍，移動鏡頭把它拉回來。 */
  function keepVisible(c, r, u, scale) {
    const safe = safeRect();
    const s = screenOf(r, u, c.cx, c.cy, scale);
    if (safe.x2 > safe.x1) {
      if (s.x < safe.x1) c.cx -= (safe.x1 - s.x) / scale;
      else if (s.x > safe.x2) c.cx += (s.x - safe.x2) / scale;
    }
    if (safe.y2 > safe.y1) {
      if (s.y < safe.y1) c.cy += (safe.y1 - s.y) / scale;
      else if (s.y > safe.y2) c.cy -= (s.y - safe.y2) / scale;
    }
  }

  function apply() {
    const { cx, cy, scale } = view;
    camera.position.copy(CAMERA_RIGHT).multiplyScalar(cx).addScaledVector(CAMERA_UP, cy).addScaledVector(VIEW_DIRECTION, 150);
    camera.up.set(0, 1, 0);
    aim.copy(camera.position).sub(VIEW_DIRECTION);
    camera.lookAt(aim);
    const hw = viewport.width / scale / 2;
    const hh = viewport.height / scale / 2;
    camera.left = -hw;
    camera.right = hw;
    camera.top = hh;
    camera.bottom = -hh;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
  }

  function snapFollow(target) {
    const scale = followScale();
    const { r, u } = aimPoint(target);
    const fraction = aimFraction(viewport);
    const c = centerFor(r, u, fraction.x, fraction.y, scale);
    clampToDiorama(c, scale);
    keepVisible(c, r, u, scale);
    follow.cx = c.cx;
    follow.cy = c.cy;
    follow.ready = true;
  }

  function compose() {
    const t = smooth(blend);
    const fs = followScale();
    view.cx = overview.cx + (follow.cx - overview.cx) * t;
    view.cy = overview.cy + (follow.cy - overview.cy) * t;
    view.scale = Math.exp(Math.log(overview.scale) + (Math.log(fs) - Math.log(overview.scale)) * t);
  }

  return {
    viewport,
    get mode() {
      return mode;
    },
    /** 0 = 總覽、1 = 跟隨；過渡中介於兩者之間。 */
    get blend() {
      return blend;
    },
    get transitioning() {
      return (mode === 'follow' && blend < 1) || (mode === 'overview' && blend > 0);
    },
    get zoomMeters() {
      return deviceClass(viewport) === 'phone' ? zoom.phone : zoom.desktop;
    },
    get scale() {
      return view.scale;
    },
    setViewport(width, height, nextInsets) {
      viewport.width = width;
      viewport.height = height;
      insets = nextInsets;
    },
    /** 第 2 階段的總覽入鏡結果（由 frameBoxes 算好的鏡頭換算而來）。 */
    setOverviewFromCamera(source) {
      overview.cx = source.position.dot(CAMERA_RIGHT) + (source.left + source.right) / 2;
      overview.cy = source.position.dot(CAMERA_UP) + (source.top + source.bottom) / 2;
      overview.scale = viewport.width / (source.right - source.left);
    },
    /** @param {'overview' | 'follow'} next */
    setMode(next, target, { instant = false } = {}) {
      if (next === mode) return;
      mode = next;
      if (mode === 'follow' && target) snapFollow(target);
      transition = instant ? 0 : FOLLOW.transition;
      if (instant) blend = mode === 'follow' ? 1 : 0;
    },
    /** 改變縮放（公尺）；factor > 1 表示看得更廣。 */
    zoomBy(factor) {
      const kind = deviceClass(viewport);
      const range = ZOOM[kind];
      zoom[kind] = Math.max(range.min, Math.min(range.max, zoom[kind] * factor));
      return zoom[kind];
    },
    setZoom(kind, meters) {
      const range = ZOOM[kind];
      zoom[kind] = Math.max(range.min, Math.min(range.max, meters));
    },
    /**
     * 每格更新。target 為球球腳下位置。
     * @returns {boolean} 鏡頭是否還在移動（需要繼續重畫）
     */
    update(dt, target) {
      let moving = false;
      if (transition > 0) {
        const step = dt / transition;
        if (mode === 'follow' && blend < 1) {
          blend = Math.min(1, blend + step);
          moving = true;
        } else if (mode === 'overview' && blend > 0) {
          blend = Math.max(0, blend - step);
          moving = true;
        }
      }
      if (blend > 0 && target) {
        if (!follow.ready) snapFollow(target);
        const scale = followScale();
        const { r, u } = aimPoint(target);
        const fraction = aimFraction(viewport);
        const desired = centerFor(r, u, fraction.x, fraction.y, scale);
        const dzx = FOLLOW.deadZone.x * (viewport.width / scale);
        const dzy = FOLLOW.deadZone.y * (viewport.height / scale);
        const goal = { cx: follow.cx, cy: follow.cy };
        if (desired.cx - goal.cx > dzx) goal.cx = desired.cx - dzx;
        else if (goal.cx - desired.cx > dzx) goal.cx = desired.cx + dzx;
        if (desired.cy - goal.cy > dzy) goal.cy = desired.cy - dzy;
        else if (goal.cy - desired.cy > dzy) goal.cy = desired.cy + dzy;
        clampToDiorama(goal, scale);
        const k = 1 - Math.exp(-dt / FOLLOW.tau);
        const next = { cx: follow.cx + (goal.cx - follow.cx) * k, cy: follow.cy + (goal.cy - follow.cy) * k };
        keepVisible(next, r, u, scale);
        if (Math.abs(next.cx - follow.cx) + Math.abs(next.cy - follow.cy) > 1e-4) moving = true;
        follow.cx = next.cx;
        follow.cy = next.cy;
      }
      compose();
      apply();
      return moving;
    },
    /** 立即套用目前狀態（改尺寸後）。 */
    refresh(target) {
      if (follow.ready && target) {
        const scale = followScale();
        const { r, u } = aimPoint(target);
        const c = { cx: follow.cx, cy: follow.cy };
        clampToDiorama(c, scale);
        keepVisible(c, r, u, scale);
        follow.cx = c.cx;
        follow.cy = c.cy;
      }
      compose();
      apply();
    },
    /** 球球在目前畫面上的位置與安全範圍（測試與除錯用）。 */
    probe(target) {
      const { r, u } = aimPoint(target);
      return { screen: screenOf(r, u, view.cx, view.cy, view.scale), safe: safeRect() };
    },
  };
}
