// 組裝 3D 總部，管理唯一的渲染迴圈、視窗變化與分頁切換。
// 迴圈是按需的：畫面不動就不畫；角色移動或鏡頭移動時才連續畫，只剩待機呼吸時最多每秒 30 格。
import * as THREE from 'three';
import { createCameraRig } from './followCamera.js';
import { buildBuilding } from './building.js';
import { boxToScreenRect, createCamera, frameBoxes, sameFrame, toScreen } from './camera.js';
import { buildItem } from './furniture.js';
import { bakeStatic } from './kit.js';
import { BUILDING, COURT, OUTDOOR, ROOMS, getPlacedItems, getRoom } from './layout.js';
import { addLights } from './lighting.js';
import { createGameDayLights } from './gameDay.js';
import { createOpsBoards } from './opsBoards.js';
import { createScoreWall } from './scoreWall.js';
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
    // stencil：球球被家具擋住時畫剪影要用到模板緩衝
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, stencil: true, powerPreference: 'high-performance' });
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
  // 移動時太慢會自動降低繪圖倍率（只降不升，重新整理頁面才恢復）
  let pixelRatioCap = 2;
  const pixelRatio = () => Math.min(window.devicePixelRatio || 1, pixelRatioCap);
  renderer.setPixelRatio(pixelRatio());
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

  // 第 6C 階段：數據部大螢幕的貼圖（內容由 opsHub 依目前選的場次重畫）
  const scoreWall = createScoreWall();
  scoreWall.draw(null);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(COLORS.background);
  const world = new THREE.Group();
  world.add(buildBuilding(data, colorOf));

  const mainPropBoxes = new Map();
  for (const item of getPlacedItems()) {
    const object = buildItem(item, { color: item.roomId ? colorOf(item.roomId) : '#8a5a3a', screen, scoreboard: scoreWall.texture });
    world.add(object);
    const room = item.roomId ? getRoom(item.roomId) : null;
    if ((room && room.mainProp === item.id) || item.id === 'court-hoop') {
      object.updateMatrixWorld(true);
      mainPropBoxes.set(room ? room.id : item.id, new THREE.Box3().setFromObject(object));
    }
  }
  world.add(buildSigns(content));
  // 第 6B 階段：門口燈號牌、白板與今日一件事立牌（牌面共用一張圖集，合併後仍可重畫）
  const opsBoards = createOpsBoards();
  opsBoards.draw(null);
  world.add(opsBoards.group);
  const baked = bakeStatic(world);
  baked.name = 'static-scene';
  scene.add(baked);
  // 第 6C 階段：比賽日才顯示的球場燈與白板橫幅（要能開關，不合併進靜態場景；平常不繪製）
  const gameDayLights = createGameDayLights();
  scene.add(gameDayLights.mesh, opsBoards.banner);
  // 陰影範圍涵蓋建築、球場與整個草地底座
  const center = new THREE.Vector3(BUILDING.width / 2, 0, (COURT.z2 - 7) / 2 + 2.5);
  const smallScreen = Math.min(window.screen?.width ?? 1024, window.screen?.height ?? 1024) < 600;
  const shadowSize = smallScreen ? 1024 : 2048;
  addLights(scene, center, { shadowSize });

  const camera = createCamera();
  const rig = createCameraRig(camera);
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
    /** 角色或鏡頭移動時的連續畫面（陰影不重算）。 */
    active: bucket(),
    /** 只剩待機呼吸時的畫面（每秒最多 30 格）。 */
    idle: bucket(),
    /** 自動降低繪圖倍率的紀錄。 */
    pixelRatioDrops: [],
  };

  let rafId = 0;
  let continuous = false;
  let disposed = false;
  /** 每格呼叫一次；回傳 'active'（需要繼續畫）、'idle'（只剩待機呼吸，每秒 30 格）或 null（可以停）。 */
  let frameHandler = null;
  let needsRender = false;
  let lastFrameAt = 0;
  let lastRenderAt = 0;
  let lastWant = null;
  let followTarget = null;

  // 自動降低繪圖倍率：連續移動時近 2 秒平均每格超過 40 ms，就從 2 → 1.5 → 1.25，至少間隔 3 秒
  const SLOW_FRAME_MS = 40;
  const PIXEL_RATIO_STEPS = [1.5, 1.25];
  const slow = { intervals: [], sum: 0, span: 0, lastDropAt: -Infinity };
  function watchFrameTime(intervalMs, now) {
    slow.intervals.push(intervalMs);
    slow.sum += intervalMs;
    slow.span += intervalMs;
    while (slow.span - slow.intervals[0] >= 2000) {
      const old = slow.intervals.shift();
      slow.sum -= old;
      slow.span -= old;
    }
    if (slow.span < 1900 || now - slow.lastDropAt < 3000) return;
    if (slow.sum / slow.intervals.length <= SLOW_FRAME_MS) return;
    const current = renderer.getPixelRatio();
    const next = PIXEL_RATIO_STEPS.find((value) => value < current - 0.01);
    if (!next) return;
    pixelRatioCap = next;
    renderer.setPixelRatio(next);
    renderer.setSize(viewport.width, viewport.height, false);
    stats.pixelRatioDrops.push({ from: current, to: next, at: Math.round(now), avgMs: slow.sum / slow.intervals.length });
    slow.lastDropAt = now;
    slow.intervals.length = 0;
    slow.sum = 0;
    slow.span = 0;
  }

  function render(kind = continuous ? 'continuous' : 'static') {
    const start = performance.now();
    if (continuous) renderer.shadowMap.needsUpdate = true;
    if (renderer.shadowMap.needsUpdate) stats.shadowUpdates += 1;
    renderer.render(scene, camera);
    const ms = performance.now() - start;
    stats.renders += 1;
    stats.lastMs = ms;
    stats.calls = renderer.info.render.calls;
    stats.triangles = renderer.info.render.triangles;
    const target = stats[kind] ?? stats.static;
    target.renders += 1;
    target.totalMs += ms;
    target.maxMs = Math.max(target.maxMs, ms);
    target.calls = stats.calls;
    target.triangles = stats.triangles;
    stats.firstFrameAt ??= performance.now();
    onRender?.({ continuous, ms, kind });
  }

  function frame(now) {
    rafId = 0;
    if (disposed || document.hidden) {
      lastFrameAt = 0;
      return;
    }
    const dt = lastFrameAt ? Math.min(0.1, (now - lastFrameAt) / 1000) : 1 / 60;
    const want = frameHandler ? frameHandler(dt, now) : null;
    let kind = null;
    if (continuous) kind = 'continuous';
    else if (want === 'active') {
      if (lastWant === 'active' && lastFrameAt) watchFrameTime(now - lastFrameAt, now);
      kind = 'active';
    } else if (want === 'idle' && (needsRender || now - lastRenderAt >= 30)) kind = 'idle';
    else if (needsRender) kind = 'static';
    if (kind) {
      render(kind);
      lastRenderAt = now;
    }
    needsRender = false;
    lastWant = want;
    if (continuous || want) {
      lastFrameAt = now;
      // frameHandler 可能已經在這一格內呼叫 wake()，不要重複排程
      if (!rafId) rafId = requestAnimationFrame(frame);
    } else if (!rafId) {
      lastFrameAt = 0;
    }
  }

  function requestRender() {
    needsRender = true;
    wake();
  }

  /** 開始（或繼續）跑迴圈；frameHandler 決定之後要不要繼續。 */
  function wake() {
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

  let viewScale = 1;
  /** 第 2 階段的總覽入鏡；跟隨模式時換算後交給鏡頭控制，再套回跟隨畫面。 */
  function updateView() {
    const scale = frameView();
    rig.setViewport(viewport.width, viewport.height, followInsets);
    rig.setOverviewFromCamera(camera);
    if (rig.blend > 0) rig.refresh(followTarget);
    viewScale = scale;
    return scale;
  }

  let followInsets = insets;
  let sized = false;
  function resize(width, height, nextInsets = insets, nextFollowInsets = nextInsets) {
    const next = {
      width: Math.max(1, Math.round(width)),
      height: Math.max(1, Math.round(height)),
      pixelRatio: pixelRatio(),
      insets: nextInsets,
      followInsets: nextFollowInsets,
    };
    // 畫面大小、繪圖倍率和留白都沒變（例如進公司摘要收起後只是重排名牌）：鏡頭入鏡和畫面都跟現在一樣，
    // 不重設畫布、不重畫。畫布只在真的有變時才重設，重設後一定重畫。
    const current = { width: viewport.width, height: viewport.height, pixelRatio: renderer.getPixelRatio(), insets, followInsets };
    if (sized && sameFrame(current, next)) return viewScale;
    sized = true;
    viewport.width = next.width;
    viewport.height = next.height;
    insets = nextInsets;
    followInsets = nextFollowInsets;
    renderer.setPixelRatio(next.pixelRatio);
    renderer.setSize(viewport.width, viewport.height, false);
    const scale = updateView();
    renderer.shadowMap.needsUpdate = stats.renders === 0 || renderer.shadowMap.needsUpdate;
    requestRender();
    return scale;
  }

  // 點地板：找出畫面上那一點對到的 3D 位置（只看建築與家具，不看球球）
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hitPoint = new THREE.Vector3();
  function pick(x, y) {
    pointer.set((x / viewport.width) * 2 - 1, -(y / viewport.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    const { origin, direction } = raycaster.ray;
    const ray = { origin: { x: origin.x, y: origin.y, z: origin.z }, direction: { x: direction.x, y: direction.y, z: direction.z } };
    const hit = raycaster.intersectObject(baked, true)[0];
    if (hit) return { x: hit.point.x, y: hit.point.y, z: hit.point.z, ray, distance: hit.distance };
    if (raycaster.ray.intersectPlane(groundPlane, hitPoint)) return { x: hitPoint.x, y: 0, z: hitPoint.z, ray };
    return null;
  }

  /** 畫面上一點對應的視線（世界座標，點 NPC 用）。 */
  function pickRay(x, y) {
    pointer.set((x / viewport.width) * 2 - 1, -(y / viewport.height) * 2 + 1);
    const caster = new THREE.Raycaster();
    caster.setFromCamera(pointer, camera);
    return caster.ray;
  }

  const onVisibility = () => {
    if (!document.hidden) requestRender();
    else lastFrameAt = 0;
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
    wake,
    /** 鏡頭控制（總覽／跟隨、縮放）。 */
    rig,
    /** 第 6B 階段的 3D 牌子（opsBoards.draw 後呼叫 requestRender）。 */
    opsBoards,
    /** 第 6C 階段：數據部大螢幕貼圖與比賽日的球場燈（改變後呼叫 requestRender）。 */
    scoreWall,
    gameDayLights,
    viewport,
    pick,
    pickRay,
    /** @param {((dt: number, now: number) => 'active' | 'idle' | null) | null} handler */
    setFrameHandler(handler) {
      frameHandler = handler;
    },
    /** 跟隨鏡頭對準的位置（球球腳下，{ x, y, z }）。 */
    setFollowTarget(target) {
      followTarget = target;
    },
    /** 回到總覽時，精確套回第 2 階段的入鏡結果。 */
    restoreOverview() {
      updateView();
      requestRender();
    },
    get pixelRatioCap() {
      return pixelRatioCap;
    },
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
      if (focus) rig.setMode('overview', null, { instant: true });
      updateView();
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
      opsBoards.dispose();
      scoreWall.dispose();
      gameDayLights.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}
