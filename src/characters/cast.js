// 第 4 階段：九位 NPC（五位部門長、總管、三位schedule 部門工作人員）在總部裡的 3D 部分。
// - 名字、部門名稱與顏色在執行時讀 company.json；站位讀 layout.js 的 NPC_SPOTS。
// - 分批建立：一次只建一位，由呼叫端在首次畫面出現後排程，不拖慢開場。
// - 遠近兩種模型：總覽或縮得很遠時用簡化模型（三角形約 1/4），跟隨球球時用完整模型。
// - 省電：只有跟隨模式、而且離球球 12 m 內的 NPC 才播動作；其餘停在基本姿勢，不需要重畫。
//   減少動態效果時全部停在基本姿勢。
// - 所有 NPC 的地面影子是同一個網格（重複繪製），只多 1 次繪製呼叫。
import * as THREE from 'three';
import { applyCastPose, createCastAnimator } from './castAnimator.js';
import { STAFF_DEPARTMENT, castKind } from './castDesign.js';
import { createCastModel, sharedBlobTexture } from './castModel.js';
import { BOSS_ROOM_ID, SPAWN, getNpcSpots, groundHeight } from '../scene/layout.js';
import { BOSS_THEME } from '../scene/theme.js';

/** 聊天時 NPC 轉向球球的最大角度（從原本朝向算起）；轉太多道具可能碰到旁邊的家具。 */
export const CHAT_TURN_LIMIT = (60 * Math.PI) / 180;

export const CAST = {
  /** 每公尺至少幾個 CSS 像素才用完整模型（低於 farScale 才換回簡化模型，避免縮放時來回切換）。 */
  nearScale: 36,
  farScale: 32,
  /** 跟隨模式下離球球多遠以內用完整模型、播動作（m）。 */
  nearDistance: 14,
  activeDistance: 12,
  /** 聊天轉身的速度（rad/s）。 */
  turnRate: 3.5,
  /** 點擊判定的範圍（以腳下為準的方框）。 */
  pick: { mascot: { half: 0.48, top: 1.2 }, staff: { half: 0.4, top: 1.5 } },
};

/**
 * 依 company.json 與站位列出九位 NPC。名稱一律來自資料：部門長讀 leader，總管讀 company.manager；
 * 工作人員沒有名字（資料裡沒有，不自行編造），識別證顏色用schedule 部門的 color。
 */
export function castMembers(data) {
  const departments = new Map(data.departments.map((department) => [department.id, department]));
  return getNpcSpots().map((spot) => {
    const kind = castKind(spot.role);
    if (spot.role === 'manager') {
      return { ...spot, kind, name: data.company.manager, roomName: BOSS_THEME.title, title: '總管', color: BOSS_THEME.color };
    }
    if (kind === 'staff') {
      const department = departments.get(STAFF_DEPARTMENT);
      return { ...spot, kind, name: '', roomName: department.name, title: '工作人員', color: department.color };
    }
    const department = departments.get(spot.role);
    return { ...spot, kind, name: department.leader, roomName: department.name, title: '部門長', color: department.color, department };
  });
}

function angleDelta(from, to) {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * @param {THREE.Scene} scene
 * @param {ReturnType<typeof castMembers>} members
 * @param {{ reducedMotion?: boolean }} [options]
 */
export function createCast(scene, members, { reducedMotion = false } = {}) {
  const group = new THREE.Group();
  group.name = 'cast';
  scene.add(group);

  // 共用影子：一個網格重複畫九次
  const shadowGeometry = new THREE.PlaneGeometry(1, 1);
  shadowGeometry.rotateX(-Math.PI / 2);
  const shadowMaterial = new THREE.MeshBasicMaterial({
    map: sharedBlobTexture(),
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const shadows = new THREE.InstancedMesh(shadowGeometry, shadowMaterial, members.length);
  shadows.name = 'cast-shadows';
  shadows.count = 0;
  shadows.renderOrder = 1;
  shadows.frustumCulled = false;
  group.add(shadows);
  const matrix = new THREE.Matrix4();

  // 離出生點近的先建（老闆室的總管最先出現）
  const queue = [...members].sort((a, b) => Math.hypot(a.wx - SPAWN.x, a.wz - SPAWN.z) - Math.hypot(b.wx - SPAWN.x, b.wz - SPAWN.z));
  const actors = [];
  const byRole = new Map();
  const builds = [];
  let reduced = reducedMotion;
  let wavesPlayed = 0; // 實際把揮手動畫套到模型上的次數（和「觸發」分開計算）
  let lod = 'far';
  let nearOk = false;

  function restPose(actor) {
    actor.animator.update(0, { rest: 1 });
    applyCastPose(actor.model, actor.animator);
    actor.frozen = true;
  }

  /** 建立下一位 NPC；全部建完時回傳 null。 */
  function buildNext() {
    const member = queue.shift();
    if (!member) return null;
    const t0 = performance.now();
    const index = members.indexOf(member);
    const model = createCastModel(member.role, { color: member.color, lod: 'both', shadow: false });
    const animator = createCastAnimator(member.role, { reducedMotion: reduced, phase: index * 1.7, seed: index + 1 });
    const y = baseY.get(member.role);
    model.root.position.set(member.wx, y, member.wz);
    model.root.rotation.y = member.yaw;
    model.root.name = `npc-${member.role}`;
    const actor = { member, model, animator, yaw: member.yaw, talking: false, frozen: false, live: false, waveSeen: false };
    restPose(actor);
    model.setLod(lod === 'near' ? 'near' : 'far');
    group.add(model.root);
    const size = model.shadowSize * (member.seat ? 0.8 : 1);
    matrix.compose(new THREE.Vector3(member.wx, y + 0.012, member.wz), new THREE.Quaternion(), new THREE.Vector3(size, 1, size));
    shadows.setMatrixAt(actors.length, matrix);
    shadows.count = actors.length + 1;
    shadows.instanceMatrix.needsUpdate = true;
    actors.push(actor);
    byRole.set(member.role, actor);
    const ms = performance.now() - t0;
    builds.push({ role: member.role, ms, at: performance.now() });
    return actor;
  }

  const box = new THREE.Box3();
  const corner = new THREE.Vector3();
  const baseY = new Map(members.map((member) => [member.role, groundHeight(member.wx, member.wz)]));

  /** 點擊與名牌避讓用的方框（依站位計算，還沒建好的 NPC 也有）。 */
  function pickBox(member) {
    const p = CAST.pick[member.kind];
    const y = baseY.get(member.role);
    box.min.set(member.wx - p.half, y, member.wz - p.half);
    box.max.set(member.wx + p.half, y + (member.seat ? p.top - 0.2 : p.top), member.wz + p.half);
    return box;
  }

  function project(point, camera, viewport) {
    corner.copy(point).project(camera);
    return { x: ((corner.x + 1) / 2) * viewport.width, y: ((1 - corner.y) / 2) * viewport.height, z: corner.z };
  }

  return {
    group,
    shadows,
    actors,
    builds,
    get remaining() {
      return queue.length;
    },
    get ready() {
      return queue.length === 0;
    },
    buildNext,
    get(role) {
      return byRole.get(role) ?? null;
    },
    /**
     * 每格更新。回傳 true 表示有 NPC 正在動（需要繼續畫），changed 表示這一格有改變（至少要再畫一次）。
     * @param {number} dt
     * @param {{ x: number, z: number, follow: boolean, scale: number, rest: number }} view
     *   follow：跟隨模式而且鏡頭已大致到位；scale：每公尺幾個 CSS 像素
     */
    update(dt, { x, z, follow, scale, rest }) {
      nearOk = follow && (nearOk ? scale >= CAST.farScale : scale >= CAST.nearScale);
      lod = nearOk ? 'near' : 'far';
      let animating = false;
      let changed = false;
      for (const actor of actors) {
        const { model, animator, member } = actor;
        const distance = Math.hypot(member.wx - x, member.wz - z);
        const level = nearOk && distance <= CAST.nearDistance ? 'near' : 'far';
        if (model.lod !== level) {
          model.setLod(level);
          changed = true;
        }
        // 減少動態效果：一律停在基本姿勢（不播工作動作、不揮手）
        const live = !reduced && follow && distance <= CAST.activeDistance && (rest < 1 || animator.waving);
        // 聊天時轉向球球（限制角度），結束後轉回原本的方向
        let target = member.yaw;
        if (actor.talking) {
          const toward = Math.atan2(x - member.wx, z - member.wz);
          target = member.yaw + Math.max(-CHAT_TURN_LIMIT, Math.min(CHAT_TURN_LIMIT, angleDelta(member.yaw, toward)));
        }
        const delta = angleDelta(actor.yaw, target);
        if (Math.abs(delta) > 1e-4) {
          actor.yaw += reduced ? delta : Math.sign(delta) * Math.min(Math.abs(delta), CAST.turnRate * dt);
          model.root.rotation.y = actor.yaw;
          changed = true;
          animating = animating || !reduced;
        }
        if (live) {
          animator.update(dt, { rest });
          if (animator.waving && !actor.waveSeen) {
            actor.waveSeen = true;
            wavesPlayed += 1;
          }
          applyCastPose(model, animator);
          actor.frozen = false;
          animating = true;
        } else if (!actor.frozen) {
          restPose(actor);
          changed = true;
        }
        if (!animator.waving) actor.waveSeen = false;
        actor.live = live;
      }
      return { animating, changed };
    },
    /**
     * 球球靠近時揮手一次。回傳：'played' 開始播揮手動畫、'static' 減少動態效果（不播動畫，由畫面文字提示）、
     * 'skipped' 還沒建好（沒有這位 NPC）。
     */
    wave(role) {
      const actor = byRole.get(role);
      if (!actor) return 'skipped';
      if (reduced) return 'static';
      actor.animator.wave();
      return 'played';
    },
    /** 聊天開始／結束：轉向球球、停下工作動作並揮手。 */
    setTalking(role, value) {
      const actor = byRole.get(role);
      if (!actor) return;
      actor.talking = Boolean(value);
      actor.animator.setTalking(actor.talking);
      if (actor.talking && !reduced) actor.animator.wave();
    },
    setReducedMotion(value) {
      reduced = Boolean(value);
      for (const actor of actors) actor.animator.setReducedMotion(reduced);
    },
    get reducedMotion() {
      return reduced;
    },
    get wavesPlayed() {
      return wavesPlayed;
    },
    /**
     * 點擊判定：射線（世界座標）打到的最近 NPC。
     * @param {THREE.Ray} ray
     * @returns {{ actor: object, distance: number } | null}
     */
    pick(ray) {
      let best = null;
      const hit = new THREE.Vector3();
      for (const actor of actors) {
        if (!ray.intersectBox(pickBox(actor.member), hit)) continue;
        const distance = hit.distanceTo(ray.origin);
        if (!best || distance < best.distance) best = { actor, distance };
      }
      return best;
    },
    /** 畫面上離 (sx, sy) 最近、在 tolerance 像素內的 NPC（總覽畫面角色很小時用）。 */
    pickNear(sx, sy, camera, viewport, tolerance) {
      let best = null;
      for (const actor of actors) {
        const rect = this.screenRect(actor.member, camera, viewport);
        if (!rect) continue;
        const dx = Math.max(rect.x - sx, 0, sx - (rect.x + rect.w));
        const dy = Math.max(rect.y - sy, 0, sy - (rect.y + rect.h));
        const d = Math.hypot(dx, dy);
        if (d <= tolerance && (!best || d < best.d)) best = { actor, d };
      }
      return best;
    },
    /** NPC 在畫面上的外接矩形（名牌避開人物用）；不在畫面內時回傳 null。 */
    screenRect(member, camera, viewport) {
      const b = pickBox(member);
      let x1 = Infinity;
      let y1 = Infinity;
      let x2 = -Infinity;
      let y2 = -Infinity;
      for (let i = 0; i < 8; i += 1) {
        const s = project(corner.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z), camera, viewport);
        x1 = Math.min(x1, s.x);
        y1 = Math.min(y1, s.y);
        x2 = Math.max(x2, s.x);
        y2 = Math.max(y2, s.y);
      }
      if (x2 < 0 || y2 < 0 || x1 > viewport.width || y1 > viewport.height) return null;
      return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
    },
    /** 九位的畫面範圍（不論是否已建好，名牌一開始就避開）。 */
    screenRects(camera, viewport) {
      return members.map((member) => this.screenRect(member, camera, viewport)).filter(Boolean);
    },
    /** 頭頂上方的畫面位置（名字標籤用）。 */
    headPoint(role, camera, viewport) {
      const member = members.find((m) => m.role === role);
      if (!member) return null;
      const b = pickBox(member);
      return project(corner.set(member.wx, b.max.y + 0.08, member.wz), camera, viewport);
    },
    stats() {
      const levels = { near: 0, far: 0 };
      let nearTriangles = 0;
      let farTriangles = 0;
      for (const actor of actors) {
        const s = actor.model.stats();
        levels[actor.model.lod] += 1;
        nearTriangles += s.triangles;
        farTriangles += s.farTriangles ?? s.triangles;
      }
      return {
        built: actors.length,
        total: members.length,
        live: actors.filter((actor) => actor.live).length,
        levels,
        nearTriangles,
        farTriangles,
        buildMs: builds.reduce((sum, b) => sum + b.ms, 0),
        maxBuildMs: builds.reduce((max, b) => Math.max(max, b.ms), 0),
        builds: builds.map((b) => ({ ...b })),
      };
    },
    dispose() {
      for (const actor of actors) actor.model.dispose();
      shadowGeometry.dispose();
      shadowMaterial.dispose();
      shadows.dispose();
      scene.remove(group);
    },
  };
}

export { BOSS_ROOM_ID };
