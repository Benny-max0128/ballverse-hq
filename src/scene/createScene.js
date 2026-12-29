// 組裝 3D 總部，管理唯一的渲染迴圈、視窗變化與分頁切換。
import * as THREE from 'three';
import { buildBuilding } from './building.js';
import { boxToScreenRect, createCamera, frameBoxes, toScreen } from './camera.js';
import { buildItem } from './furniture.js';
import { bakeStatic } from './kit.js';
import { BUILDING, COURT, OUTDOOR, ROOMS, getPlacedItems, getRoom } from './layout.js';
import { addLights } from './lighting.js';
import { buildSigns } from './signs.js';
import { getRoomSignContent } from './signContent.js';
import { COLORS } from './theme.js';
import { disposeTextures, screenTexture } from './textures.js';

export class SceneUnavailableError extends Error {
  constructor(message, cause) {
    super(message);
    this.name = 'SceneUnavailableError';
    this.cause = cause;
  }
}

// 開場鏡頭以建築為準；若把整座球場也放進來只讓畫面縮小不到 10%（手機直式通常如此），就連球場一起入鏡。
const BUILDING_BOX = {
  min: new THREE.Vector3(-0.6, 0, -0.6),
  max: new THREE.Vector3(BUILDING.width + 0.6, 2.9, BUILDING.depth + 1.4),
};
// 球場地面（含綠色外框）加上籃框與路燈各自的範圍，避免用一個大方框把空白角落也算進去。
const COURT_BOXES = [
  {
    min: new THREE.Vector3(COURT.x1 - 0.6, -0.3, COURT.z1 - 0.6),
    max: new THREE.Vector3(COURT.x2 + 0.6, 0, COURT.z2 + 0.6),
  },
  ...OUTDOOR.map(({ rect: [x1, z1, x2, z2], h }) => ({
    min: new THREE.Vector3(x1, -0.3, z1),
    max: new THREE.Vector3(x2, h, z2),
  })),
];
const COURT_SCALE_TOLERANCE = 0.9;

function createRenderer(canvas) {
  try {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    if (!renderer.getContext()) throw new Error('沒有 WebGL 繪圖環境');
    return renderer;
  } catch (error) {
    throw new SceneUnavailableError('這個裝置或瀏覽器無法顯示 3D 畫面。', error);
  }
}

/**
 * @param {{ container: HTMLElement, data: object, onContextLost?: () => void, onRender?: (info: object) => void }} options
 */
export async function createScene({ container, data, onContextLost, onRender }) {
  const canvas = document.createElement('canvas');
  canvas.className = 'hq-canvas';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', `${data.company.name} 總部 3D 辦公室：中央為老闆室，周圍是五個部門與室外球場`);
  const renderer = createRenderer(canvas);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;

  await document.fonts?.ready;

  const content = getRoomSignContent(data);
  const colorOf = (roomId) => content.get(roomId)?.color ?? '#8a5a3a';
  const screens = new Map();
  const screen = (kind) => {
    if (!screens.has(kind)) screens.set(kind, screenTexture(kind));
    return screens.get(kind);
  };

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(COLORS.background);
  const world = new THREE.Group();
  world.add(buildBuilding(data, colorOf));

  const mainPropBoxes = new Map();
  for (const item of getPlacedItems()) {
    const object = buildItem(item, { color: item.roomId ? colorOf(item.roomId) : '#8a5a3a', screen });
    world.add(object);
    const room = item.roomId ? getRoom(item.roomId) : null;
    if ((room && room.mainProp === item.id) || item.id === 'court-hoop') {
      object.updateMatrixWorld(true);
      mainPropBoxes.set(room ? room.id : item.id, new THREE.Box3().setFromObject(object));
    }
  }
  world.add(buildSigns(content));
  const baked = bakeStatic(world);
  scene.add(baked);
  // 陰影範圍涵蓋建築、球場與整個草地底座
  const center = new THREE.Vector3(BUILDING.width / 2, 0, (COURT.z2 - 7) / 2 + 2.5);
  const smallScreen = Math.min(window.screen?.width ?? 1024, window.screen?.height ?? 1024) < 600;
  const shadowSize = smallScreen ? 1024 : 2048;
  addLights(scene, center, { shadowSize });

  const camera = createCamera();
  const viewport = { width: 1, height: 1 };
  let insets = { top: 0, right: 0, bottom: 0, left: 0 };
  let focus = null;

  // 靜態按需渲染與連續渲染分開統計，避免互相混用。
  const bucket = () => ({ renders: 0, totalMs: 0, maxMs: 0, calls: 0, triangles: 0 });
  const stats = {
    renders: 0,
    lastMs: 0,
    calls: 0,
    triangles: 0,
    shadowUpdates: 0,
    firstFrameAt: null,
    static: bucket(),
    continuous: bucket(),
  };

  let rafId = 0;
  let continuous = false;
  let disposed = false;

  function render() {
    const start = performance.now();
    if (continuous) renderer.shadowMap.needsUpdate = true;
    if (renderer.shadowMap.needsUpdate) stats.shadowUpdates += 1;
    renderer.render(scene, camera);
    const ms = performance.now() - start;
    stats.renders += 1;
    stats.lastMs = ms;
    stats.calls = renderer.info.render.calls;
    stats.triangles = renderer.info.render.triangles;
    const target = continuous ? stats.continuous : stats.static;
    target.renders += 1;
    target.totalMs += ms;
    target.maxMs = Math.max(target.maxMs, ms);
    target.calls = stats.calls;
    target.triangles = stats.triangles;
    stats.firstFrameAt ??= performance.now();
    onRender?.({ continuous, ms });
  }

  function frame() {
    rafId = 0;
    if (disposed || document.hidden) return;
    render();
    if (continuous) rafId = requestAnimationFrame(frame);
  }

  function requestRender() {
    if (!rafId && !disposed && !document.hidden) rafId = requestAnimationFrame(frame);
  }

  function frameView() {
    if (focus === 'court') {
      return frameBoxes(camera, viewport, { top: 20, right: 20, bottom: 20, left: 20 }, COURT_BOXES);
    }
    if (focus) {
      const room = getRoom(focus);
      const min = new THREE.Vector3(room.x - 0.3, 0, room.z - 0.3);
      const max = new THREE.Vector3(room.x + room.w + 0.3, 2.8, room.z + room.d + 0.3);
      return frameBoxes(camera, viewport, { top: 20, right: 20, bottom: 20, left: 20 }, [{ min, max }]);
    }
    const withCourt = frameBoxes(camera, viewport, insets, [BUILDING_BOX, ...COURT_BOXES]);
    const buildingOnly = frameBoxes(camera, viewport, insets, [BUILDING_BOX]);
    if (withCourt >= buildingOnly * COURT_SCALE_TOLERANCE) {
      return frameBoxes(camera, viewport, insets, [BUILDING_BOX, ...COURT_BOXES]);
    }
    return buildingOnly;
  }

  function resize(width, height, nextInsets = insets) {
    viewport.width = Math.max(1, Math.round(width));
    viewport.height = Math.max(1, Math.round(height));
    insets = nextInsets;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(viewport.width, viewport.height, false);
    const scale = frameView();
    renderer.shadowMap.needsUpdate = stats.renders === 0 || renderer.shadowMap.needsUpdate;
    requestRender();
    return scale;
  }

  const onVisibility = () => {
    if (!document.hidden) requestRender();
  };
  document.addEventListener('visibilitychange', onVisibility);

  const onLost = (event) => {
    event.preventDefault();
    continuous = false;
    onContextLost?.();
  };
  canvas.addEventListener('webglcontextlost', onLost);
  renderer.shadowMap.needsUpdate = true;
  container.append(canvas);

  return {
    canvas,
    renderer,
    camera,
    /** THREE.Scene；第 3 階段由角色模組把球球加入同一個場景。 */
    scene,
    stats,
    shadowSize,
    resize,
    requestRender,
    /** 房間名牌的錨點（畫面座標）。 */
    projectAnchors() {
      return ROOMS.map((room) => ({
        id: room.id,
        ...toScreen(camera, viewport, new THREE.Vector3(room.x + room.labelAnchor.x, 0.3, room.z + room.labelAnchor.z)),
      }));
    },
    /** 每間房地板四角在畫面上的位置，名牌盡量不要蓋到別的房間。 */
    roomPolygons() {
      return ROOMS.map((room) => ({
        id: room.id,
        polygon: [[0, 0], [room.w, 0], [room.w, room.d], [0, room.d]].map(([dx, dz]) =>
          toScreen(camera, viewport, new THREE.Vector3(room.x + dx, 0, room.z + dz))),
      }));
    },
    /** 主視覺道具在畫面上的外接矩形，名牌不可遮住。 */
    mainPropRects() {
      return [...mainPropBoxes].map(([id, box3]) => ({ id, ...boxToScreenRect(camera, viewport, box3) }));
    },
    setContinuous(value) {
      continuous = Boolean(value);
      if (continuous) requestRender();
    },
    get continuous() {
      return continuous;
    },
    /** 除錯用：鏡頭對準單一房間或 'court'（null 回到全景）。 */
    focusRoom(id) {
      focus = id === 'court' || (id && getRoom(id)) ? id : null;
      frameView();
      requestRender();
      return focus;
    },
    get focus() {
      return focus;
    },
    renderNow: render,
    dispose() {
      disposed = true;
      cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVisibility);
      canvas.removeEventListener('webglcontextlost', onLost);
      scene.traverse((object) => {
        if (object.isMesh) object.geometry.dispose();
      });
      disposeTextures();
      renderer.dispose();
      canvas.remove();
    },
  };
}
