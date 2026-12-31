// 第 3 階段的操作：鍵盤、手機搖桿、點地板移動，接到球球的移動、鏡頭跟隨、區域判定與提示。
// 所有輸入在離開畫面（切換 App、轉向、失去焦點、開啟文字版）時清空並停下，不會自己繼續走。
// 第 4 階段：NPC（npcs.js）每格由這裡一起更新；聊天時鎖住移動輸入，但手指拖動仍不會捲動整頁。
// 第 6B 階段：營運（opsHub.js）每格一起判斷門口與老闆室道具；面板開著時同樣鎖住移動。
import { createPlayer } from '../characters/player.js';
import { createGestures } from '../controls/gestures.js';
import { createJoystick } from '../controls/joystick.js';
import { createKeyboard } from '../controls/keyboard.js';
import { createMover, createWalkWorld } from '../controls/mover.js';
import { screenToGround } from '../scene/followCamera.js';
import { ZONE_NAMES } from '../scene/layout.js';
import { tapTarget } from './tapTarget.js';
import { createTour } from './tour.js';
import { createZoneTracker } from './zones.js';

/** 待機超過 20 秒停止重畫（使用者確認的規格）；之前約 0.8 秒慢慢停止呼吸。 */
export const IDLE_STOP_SECONDS = 20;
const REST_FADE_SECONDS = 0.8;
const WHEEL_ZOOM = 0.0015;
const KEY_ZOOM = 1.15;
/** 遊戲畫面上仍可用手指捲動的區域。 */
const SCROLLABLE = '.text-view, .perf-panel, .chat-dialog, .ops-dialog';

export const MESSAGES = {
  enter: (name) => `你進入了：${name}`,
  unreachable: '這裡走不到',
  blocked: '被擋住了，換個地方試試',
};

/**
 * @param {{ scene: object, hud: ReturnType<import('../ui/hud.js').createHud>, roomNames: Map<string, string>,
 *   reducedMotion?: boolean, onViewChange?: (mode: 'overview' | 'follow', settled: boolean) => void }} options
 */
export function createPlay({ scene, hud, roomNames, reducedMotion = false, onViewChange, audio = null }) {
  const world = createWalkWorld();
  const mover = createMover(world);
  const player = createPlayer(scene.scene, { reducedMotion });
  const zones = createZoneTracker();
  const rig = scene.rig;
  scene.setFollowTarget(mover.state);

  let enabled = true;
  // 聊天中：不能移動（輸入清空、搖桿隱藏），但遊戲畫面仍在，頁面不可被手指拖動
  let locked = false;
  const canMove = () => enabled && !locked;
  let npcs = null;
  let ops = null;
  // 每格傳給 ops 的位置（重複使用同一個物件）
  const opsFrame = { x: 0, z: 0, zoneId: null, speed: 0, follow: false, settled: false };
  // 待機時間用真實時間計算：畫面很慢時每格 dt 會被限制在 0.1 秒，不能用累加 dt
  let lastActiveAt = performance.now();
  let idle = 0;
  let cameraDirty = false;
  let tour = null;
  let tourDone = null;
  let reduced = reducedMotion;
  const stats = {
    pathMs: [],
    blocked: 0,
    replans: 0,
    unreachable: 0,
    maxPenetration: 0,
    toasts: [],
  };

  const zoneName = (zone) => (zone.kind === 'room' ? roomNames.get(zone.id) ?? zone.id : ZONE_NAMES[zone.id] ?? zone.id);

  function toast(text, kind) {
    stats.toasts.push({ text, at: Math.round(performance.now()) });
    hud.showToast(text, { kind });
  }

  function activity() {
    lastActiveAt = performance.now();
    idle = 0;
    scene.wake();
  }

  function setView(mode, { instant = reduced } = {}) {
    if (rig.mode === mode) return;
    rig.setMode(mode, mover.state, { instant });
    hud.setViewMode(mode);
    onViewChange?.(mode, instant);
    if (instant && mode === 'overview') scene.restoreOverview();
    activity();
  }

  const keyboard = createKeyboard({
    enabled: canMove,
    onChange: activity,
    onZoom: (direction) => zoom(direction < 0 ? 1 / KEY_ZOOM : KEY_ZOOM),
  });
  const joystick = createJoystick({ ...hud.joystick, enabled: canMove, onChange: activity });
  const gestures = createGestures({
    element: scene.canvas,
    enabled: canMove,
    blocked: () => joystick.active,
    onTap: tapTo,
    onPinch: (ratio) => zoom(1 / ratio),
    onWheel: (deltaY) => zoom(Math.exp(deltaY * WHEEL_ZOOM)),
  });

  function zoom(factor) {
    if (!canMove() || rig.mode !== 'follow') return;
    rig.zoomBy(factor);
    cameraDirty = true;
    activity();
  }

  function cancelTour() {
    if (!tour || tour.result.done) return;
    tour.result.cancelled = true;
    tour.result.done = true;
    tourDone?.(tour.result);
  }

  function tapTo(x, y) {
    if (!canMove()) return;
    activity();
    cancelTour();
    const hit = scene.pick(x, y);
    // 點到 NPC：走到旁邊（不自動開始聊天）
    const npc = npcs?.tap(x, y, scene.pickRay(x, y), hit?.distance ?? null);
    if (npc) {
      if (npc.ms !== undefined) stats.pathMs.push(npc.ms);
      if (!npc.ok) {
        stats.unreachable += 1;
        player.hideMarker();
        hud.showMiss(x, y);
        toast(MESSAGES.unreachable, 'warn');
        audio?.play('unreachable');
        return;
      }
      player.hideMarker();
      setView('follow');
      return;
    }
    const here = world.nav.componentAt(mover.state.x, mover.state.z);
    const target = tapTarget(hit, (floor) => here >= 0 && world.nav.componentAt(floor.x, floor.z) === here);
    const result = target ? mover.goTo(target.x, target.z) : { ok: false, ms: 0 };
    if (result.ms !== undefined) stats.pathMs.push(result.ms);
    if (!result.ok) {
      stats.unreachable += 1;
      player.hideMarker();
      hud.showMiss(x, y);
      toast(MESSAGES.unreachable, 'warn');
      audio?.play('unreachable');
      return;
    }
    const goal = mover.state.path.goal;
    player.showMarker(goal.x, goal.z);
    setView('follow');
  }

  /** 兩種手動輸入合併成世界方向；鍵盤與搖桿同時用時取較大的力道。 */
  const manual = { x: 0, z: 0, m: 0 };
  function readManual() {
    const k = keyboard.vector();
    const j = joystick.vector();
    const sx = k.x * k.m + j.x * j.m;
    const sy = k.y * k.m + j.y * j.m;
    const length = Math.hypot(sx, sy);
    if (length < 1e-6) {
      manual.m = 0;
      return manual;
    }
    const ground = screenToGround(sx / length, sy / length);
    manual.x = ground.x;
    manual.z = ground.z;
    manual.m = Math.min(1, Math.max(k.m, j.m));
    return manual;
  }

  /** 清空所有輸入並停下（也取消點地路線與自動巡迴）。 */
  function clearInput() {
    keyboard.clear();
    joystick.clear();
    gestures.clear();
    cancelTour();
    mover.halt();
    player.hideMarker();
    scene.wake();
  }

  const onHidden = () => {
    if (document.hidden) clearInput();
  };
  window.addEventListener('blur', clearInput);
  window.addEventListener('pagehide', clearInput);
  window.addEventListener('orientationchange', clearInput);
  document.addEventListener('visibilitychange', onHidden);
  let lastSize = `${innerWidth}x${innerHeight}`;
  const onResize = () => {
    const size = `${innerWidth}x${innerHeight}`;
    if (size === lastSize) return;
    lastSize = size;
    clearInput();
  };
  window.addEventListener('resize', onResize);
  // iOS Safari：遊戲畫面上的手指拖動不可以變成整頁捲動或回彈（文字版與可捲動的面板除外）。
  // 只攔 touchmove，不攔 touchstart，按鈕與點地板照常運作。
  function onPageTouchMove(event) {
    if (!enabled || !event.cancelable) return;
    if (event.target instanceof Element && event.target.closest(SCROLLABLE)) return;
    event.preventDefault();
  }
  document.addEventListener('touchmove', onPageTouchMove, { passive: false });

  let lastBlend = rig.blend;
  let lastHops = 0;
  let lastMode = 'idle';
  function onFrame(dt, now = performance.now()) {
    const input = canMove() ? readManual() : null;
    const hasInput = Boolean(input && input.m > 0);
    if (hasInput && rig.mode === 'overview') setView('follow');
    const before = { x: mover.state.x, y: mover.state.y, z: mover.state.z, yaw: mover.state.yaw };
    const events = mover.update(dt, hasInput ? input : null);
    for (const event of events) {
      if (event.type === 'arrived' || event.type === 'cancelled') player.hideMarker();
      if (event.type === 'replanned') stats.replans += 1;
      if (event.type === 'blocked') {
        stats.blocked += 1;
        player.hideMarker();
        if (!tour || tour.result.done) {
          toast(MESSAGES.blocked, 'warn');
          audio?.play('unreachable');
        }
      }
    }
    if (tour && !tour.result.done) {
      tour.update(dt, events);
      if (tour.result.done) tourDone?.(tour.result);
    }
    const s = mover.state;
    const changed = Math.abs(s.x - before.x) + Math.abs(s.z - before.z) + Math.abs(s.y - before.y) + Math.abs(s.yaw - before.yaw) > 1e-5;
    const moving = mover.moving || changed;
    if (moving || player.animating || hasInput) lastActiveAt = now;
    idle = Math.max(0, (now - lastActiveAt) / 1000);
    const rest = Math.min(1, Math.max(0, (idle - IDLE_STOP_SECONDS) / REST_FADE_SECONDS));
    player.update(dt, { x: s.x, y: s.y, z: s.z, yaw: s.yaw, speed: s.speed, rest });
    const hopState = player.animator.state;
    const hops = hopState.mode === 'walk' ? Math.floor(hopState.hop) : lastHops;
    if (hops > lastHops) audio?.play('bounce', { rate: 0.95 + (hops % 3) * 0.05 });
    lastHops = hops;
    // 停步回彈：走路 → 停下的那一刻響一次（之後要再走起來才會再響）
    if (hopState.mode === 'settle' && lastMode === 'walk') audio?.play('stopBounce');
    lastMode = hopState.mode;
    stats.maxPenetration = Math.max(stats.maxPenetration, world.collision.penetration(s.x, s.z, world.radius));

    const change = zones.update(s.x, s.z);
    if (change) {
      const name = zoneName(change.zone);
      hud.setLocation(name);
      audio?.setZone(change.zone);
      if (tour && !tour.result.done) tour.result.zones.push(change.zone.id);
      if (change.zone.kind === 'room' && change.previous) {
        toast(MESSAGES.enter(name), 'enter');
        audio?.play('door', { variant: change.zone.id });
      }
    }

    let cameraMoving = false;
    const wasFollowing = rig.blend === 1;
    if (rig.mode === 'follow' || rig.blend > 0) {
      cameraMoving = rig.update(dt, s) || cameraDirty;
      cameraDirty = false;
      if (lastBlend > 0 && rig.blend === 0) {
        // 回到總覽：精確套回第 2 階段的入鏡，名牌重新出現
        scene.restoreOverview();
        onViewChange?.('overview', true);
      }
      if (lastBlend < 1 && rig.blend === 1) onViewChange?.('follow', true);
    }
    lastBlend = rig.blend;

    const npcWant = npcs
      ? npcs.update(dt, {
          x: s.x,
          z: s.z,
          roomId: zones.current?.kind === 'room' ? zones.current.id : null,
          follow: rig.mode === 'follow',
          settled: wasFollowing && rig.blend === 1,
          scale: rig.scale,
          rest,
          events,
        })
      : null;
    if (ops) {
      opsFrame.x = s.x;
      opsFrame.z = s.z;
      opsFrame.zoneId = zones.current ? zones.current.id : null;
      opsFrame.speed = s.speed;
      opsFrame.follow = rig.mode === 'follow';
      opsFrame.settled = wasFollowing && rig.blend === 1;
      ops.update(opsFrame);
    }

    if (moving || player.animating || cameraMoving || rig.transitioning) return 'active';
    if (rig.mode === 'follow' && !reduced && rest < 1) return 'idle';
    return npcWant;
  }

  // 起點：大廳
  {
    const s = mover.state;
    const start = zones.update(s.x, s.z);
    if (start) hud.setLocation(zoneName(start.zone));
    player.update(0, { x: s.x, y: s.y, z: s.z, yaw: s.yaw, speed: 0 });
  }
  hud.setViewMode(rig.mode);
  scene.setFrameHandler(onFrame);

  return {
    world,
    mover,
    player,
    zones,
    stats,
    clearInput,
    setView,
    get mode() {
      return rig.mode;
    },
    get idleSeconds() {
      return idle;
    },
    get enabled() {
      return canMove();
    },
    /** 開啟文字版時停用操作（並清空輸入）；文字版可以正常捲動。 */
    setEnabled(value) {
      enabled = Boolean(value);
      if (!enabled) clearInput();
    },
    /** 聊天時鎖住移動（並清空輸入）；畫面仍是遊戲，手指拖動不捲動頁面。 */
    setLocked(value) {
      locked = Boolean(value);
      if (locked) clearInput();
      activity();
    },
    get locked() {
      return locked;
    },
    /** 接上 NPC（npcs.js）：每格一起更新、點擊先判斷 NPC。 */
    attachNpcs(value) {
      npcs = value;
      npcs?.attach(this);
    },
    /** 接上營運（opsHub.js）：每格判斷門口與老闆室道具（不要求重畫）。 */
    attachOps(value) {
      ops = value;
    },
    setReducedMotion(value) {
      reduced = Boolean(value);
      player.setReducedMotion(reduced);
    },
    toggleView() {
      setView(rig.mode === 'follow' ? 'overview' : 'follow');
    },
    /** 球球目前在畫面上的範圍（名牌避開）。 */
    playerRect() {
      return player.screenRect(scene.camera, scene.viewport);
    },
    /**
     * 自動巡迴（效能測試）：用真的尋路與碰撞依序走過六間房與球場（或指定的路線）。
     * @param {{ limitSeconds?: number, route?: { id: string, x: number, z: number }[], onDone?: (result: object) => void }} [options]
     */
    startTour({ limitSeconds = Infinity, route, onDone } = {}) {
      clearInput();
      tour = createTour(mover, { limitSeconds, ...(route ? { route } : {}) });
      tourDone = (result) => {
        tourDone = null;
        onDone?.(result);
      };
      setView('follow');
      activity();
      return tour;
    },
    get tour() {
      return tour;
    },
    dispose() {
      scene.setFrameHandler(null);
      keyboard.dispose();
      joystick.dispose();
      gestures.dispose();
      window.removeEventListener('blur', clearInput);
      window.removeEventListener('pagehide', clearInput);
      window.removeEventListener('orientationchange', clearInput);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('touchmove', onPageTouchMove);
      document.removeEventListener('visibilitychange', onHidden);
      player.dispose();
    },
  };
}
