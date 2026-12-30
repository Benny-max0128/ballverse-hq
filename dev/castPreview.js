// 開發用：第 4A 階段角色美術驗收預覽頁（不進正式網站；vite build 只打包 index.html）。
// 用法（npm run dev 後）：
//   /ballverse-hq/dev/cast.html                  展示台：正面、側面、背面、比例比較
//   /ballverse-hq/dev/cast.html?mode=anim        動作：所有角色同時播放待機與工作動作
//   /ballverse-hq/dev/cast.html?mode=scene&debug 放進真正的總部場景（站位為 4B 規劃的位置）
// 角色名字與部門名稱讀 company.json；自動截圖腳本透過 window.__preview 控制畫面。
import * as THREE from 'three';
import { applyPose, createBallAnimator, staticPose } from '../src/characters/ballAnimator.js';
import { createBallModel } from '../src/characters/ballModel.js';
import { basePose, CAST_ROLES, CH, STAFF_DEPARTMENT, STAFF_ROLES } from '../src/characters/castDesign.js';
import { applyCastPose, createCastAnimator, sampleClip } from '../src/characters/castAnimator.js';
import { createCastModel } from '../src/characters/castModel.js';
import { loadCompany } from '../src/data/loadCompany.js';
import { addLights } from '../src/scene/lighting.js';
import { officeChair } from '../src/scene/props/common.js';
import { COLORS } from '../src/scene/theme.js';

const params = new URLSearchParams(location.search);
const ISO = new THREE.Vector3(1, 1, 1).normalize();
const company = await loadCompany(import.meta.env.BASE_URL);
const departments = new Map(company.departments.map((d) => [d.id, d]));

/** 角色鍵 → 部門色（總管不需要）。 */
function colorOf(role) {
  if (role === 'manager') return undefined;
  return departments.get(STAFF_ROLES.includes(role) ? STAFF_DEPARTMENT : role).color;
}

/** 角色鍵 → 畫面上的說明文字（名字全部來自 company.json）。 */
export function labelOf(role) {
  if (role === 'ball') return '球球（玩家）';
  if (role === 'manager') return `總管｜${company.company.manager}`;
  if (STAFF_ROLES.includes(role)) return `${departments.get(STAFF_DEPARTMENT).name}工作人員 ${role.slice(-1).toUpperCase()}`;
  const d = departments.get(role);
  return `${d.name}｜${d.leader}`;
}

function build(role, pose = 'base', time = null) {
  if (role === 'ball') {
    const model = createBallModel();
    applyPose(model, staticPose('idle'));
    return { model, ball: true };
  }
  const model = createCastModel(role, { color: colorOf(role) });
  // stand：工作人員站姿（全部通道為 0），三視圖用來看清楚比例
  // time：取動作循環在該秒的姿勢（不含呼吸），檢查單一格動作用
  if (time != null) model.applyPose(sampleClip(role, time));
  else model.applyPose(pose === 'stand' ? new Float32Array(basePose(role).length) : basePose(role));
  return { model, ball: false };
}

function caption(text, x, y, size = 20) {
  const node = document.createElement('div');
  node.className = 'cap';
  node.textContent = text;
  node.style.cssText = `position:fixed;left:${x}px;top:${y}px;transform:translateX(-50%);font:700 ${size}px/1.3 system-ui,"PingFang TC","Noto Sans TC",sans-serif;color:#3a2418;white-space:nowrap;pointer-events:none`;
  document.body.append(node);
  return node;
}

function setOrtho(camera, viewW, width, height) {
  const viewH = (viewW * height) / width;
  camera.left = -viewW / 2;
  camera.right = viewW / 2;
  camera.top = viewH / 2;
  camera.bottom = -viewH / 2;
  camera.updateProjectionMatrix();
}

function mountStage() {
  document.body.style.cssText = `margin:0;overflow:hidden;background:${COLORS.background}`;
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(innerWidth, innerHeight);
  document.body.append(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(COLORS.background);
  addLights(scene, new THREE.Vector3(0, 0, 0));
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  const floorMat = new THREE.MeshLambertMaterial({ color: '#d9b98e' });
  const gridMat = new THREE.LineBasicMaterial({ color: '#b08a5e' });
  let actors = [];
  let extras = [];
  let animated = null;

  function clear() {
    for (const actor of actors) {
      scene.remove(actor.model.root);
      actor.model.dispose();
    }
    for (const o of extras) scene.remove(o);
    actors = [];
    extras = [];
    animated = null;
    document.querySelectorAll('.cap').forEach((n) => n.remove());
  }

  /**
   * 一排角色。items：[{ role, yaw, label? }]；view：front（略俯視 elevation 度）或 iso（遊戲視角）。
   * ruler：畫 0.5 m 一格的高度刻度線（比例比較用）。
   */
  function sheet({ title, items, spacing = 1.3, view = 'front', viewW, elevation = 8, ruler = false, labelY = -0.28, targetY = 0.6 }) {
    clear();
    cells = null;
    const span = spacing * items.length;
    const floor = new THREE.Mesh(new THREE.BoxGeometry(span + 0.6, 0.08, view === 'iso' ? span + 0.6 : 2.2), floorMat);
    floor.position.y = -0.04;
    scene.add(floor);
    extras.push(floor);
    if (ruler) {
      for (const h of [0.5, 1, 1.5]) {
        const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-span / 2 - 0.3, h, -0.6), new THREE.Vector3(span / 2 + 0.3, h, -0.6)]);
        const line = new THREE.Line(g, gridMat);
        scene.add(line);
        extras.push(line);
      }
    }
    items.forEach((item, index) => {
      const { model, ball } = build(item.role, item.pose, item.time);
      model.root.rotation.y = item.yaw ?? 0;
      const offset = (index - (items.length - 1) / 2) * spacing;
      if (view === 'iso') model.root.position.set(offset * 0.7071, 0, -offset * 0.7071);
      else model.root.position.x = offset;
      scene.add(model.root);
      actors.push({ model, item, ball });
    });
    const target = new THREE.Vector3(0, targetY, 0);
    if (view === 'iso') camera.position.copy(target).addScaledVector(ISO, 60);
    else {
      const e = (elevation * Math.PI) / 180;
      camera.position.set(0, target.y + 60 * Math.sin(e), 60 * Math.cos(e));
    }
    camera.lookAt(target);
    setOrtho(camera, viewW ?? span + 0.3, innerWidth, innerHeight);
    camera.updateMatrixWorld(true);
    renderer.render(scene, camera);
    if (title) caption(title, innerWidth / 2, 14, 24);
    for (const { model, item } of actors) {
      const p = model.root.position.clone().setY(labelY).project(camera);
      caption(item.label ?? labelOf(item.role), ((p.x + 1) / 2) * innerWidth, ((1 - p.y) / 2) * innerHeight + 4, item.size ?? 18);
    }
    if (ruler) {
      for (const h of [0.5, 1, 1.5]) {
        const p = new THREE.Vector3(-span / 2 - 0.05, h, -0.6).project(camera);
        caption(`${h} m`, ((p.x + 1) / 2) * innerWidth + 18, ((1 - p.y) / 2) * innerHeight - 22, 14);
      }
    }
    return actors.map(({ model, item }) => ({ role: item.role, ...model.stats() }));
  }

  // ---- 格狀動作展示：每個角色一格，各自的鏡頭；坐著的工作人員配一張辦公椅 ----
  let cells = null;

  function grid({ items, cols = 3, viewW = 2.1, elevation = 24, targetY = 0.62, captions = true }) {
    clear();
    items.forEach((item, index) => {
      const { model, ball } = build(item.role, item.pose, item.time);
      const x = index * 20;
      model.root.position.set(x, 0, 0);
      model.root.rotation.y = item.yaw ?? 0.55;
      scene.add(model.root);
      const floor = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.08, 3.4), floorMat);
      floor.position.set(x, -0.04, 0);
      scene.add(floor);
      extras.push(floor);
      if (!ball && basePose(item.role)[CH.thighRx] < -1) {
        // 椅子中心在角色後方 0.12 m（與總部站位相同），椅背在後
        const chair = new THREE.Group();
        officeChair(chair, 0.8, 0.7, { color: '#334155' });
        chair.position.set(x - 0.12 * Math.sin(model.root.rotation.y), 0, -0.12 * Math.cos(model.root.rotation.y));
        chair.rotation.y = model.root.rotation.y;
        scene.add(chair);
        extras.push(chair);
      }
      actors.push({ model, item, ball });
    });
    cells = { cols, rows: Math.ceil(items.length / cols), viewW, elevation, targetY };
    drawGrid();
    if (captions) {
      const cw = innerWidth / cols;
      const ch = innerHeight / cells.rows;
      actors.forEach(({ item }, i) => caption(item.label ?? labelOf(item.role), (i % cols) * cw + cw / 2, Math.floor(i / cols) * ch + 8, 17));
    }
    return actors.map(({ model, item }) => ({ role: item.role, ...model.stats() }));
  }

  const gridTarget = new THREE.Vector3();
  function drawGrid() {
    const { cols, rows, viewW, elevation, targetY } = cells;
    const cw = Math.floor(innerWidth / cols);
    const ch = Math.floor(innerHeight / rows);
    const e = (elevation * Math.PI) / 180;
    renderer.setScissorTest(true);
    actors.forEach((a, i) => {
      const x = (i % cols) * cw;
      const y = innerHeight - (Math.floor(i / cols) + 1) * ch;
      renderer.setViewport(x, y, cw, ch);
      renderer.setScissor(x, y, cw, ch);
      gridTarget.set(a.model.root.position.x, targetY, 0);
      camera.position.set(gridTarget.x, targetY + 60 * Math.sin(e), 60 * Math.cos(e));
      camera.lookAt(gridTarget);
      setOrtho(camera, viewW, cw, ch);
      camera.updateMatrixWorld(true);
      renderer.render(scene, camera);
    });
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, innerWidth, innerHeight);
  }

  /** 開始播放動作：每個角色一個動作控制器（固定種子，可重現）。 */
  function animate({ phase = 0 } = {}) {
    animated = actors
      .filter((a) => !a.ball)
      .map((a, i) => ({ a, anim: createCastAnimator(a.item.role, { phase, seed: i + 1 }) }));
    step(0);
  }

  /** 推進 dt 秒並重畫；回傳這一格動作計算花的毫秒數（不含繪製）。 */
  function step(dt, input) {
    const t0 = performance.now();
    for (const { a, anim } of animated) {
      anim.update(dt, input);
      applyCastPose(a.model, anim);
    }
    const ms = performance.now() - t0;
    if (cells) drawGrid();
    else renderer.render(scene, camera);
    return ms;
  }

  return {
    sheet,
    grid,
    animate,
    step,
    wave: () => animated.forEach(({ anim }) => anim.wave()),
    renderer,
    scene,
    camera,
    clear: () => {
      cells = null;
      clear();
    },
    actors: () => actors,
  };
}

// ---------- 放進總部場景 ----------
// 站位：第 4 階段規劃時用 layout.js 與導航格子驗證過的位置（世界座標，公尺）。
// 這裡只給預覽用；第 4B 階段會移到 layout.js，並納入碰撞與測試。
const SPOTS = [
  { role: 'manager', x: 19.25, z: 14.9, yaw: 0.3 },
  { role: 'data', x: 8.3, z: 4.65, yaw: 0.5 },
  { role: 'schedule', x: 13.6, z: 4.9, yaw: 1.0 },
  { role: 'design', x: 29.0, z: 3.15, yaw: 1.9 },
  { role: 'video', x: 3.0, z: 14.45, yaw: 0.6 },
  { role: 'social', x: 27.5, z: 14.2, yaw: 0.5 },
  // 坐著的工作人員：在椅子中心往書桌方向（北）移 0.12 m，坐在椅面前半
  { role: 'staff-a', x: 12.6, z: 2.83, yaw: Math.PI },
  { role: 'staff-b', x: 19.4, z: 2.83, yaw: Math.PI },
  { role: 'staff-c', x: 19.1, z: 5.1, yaw: Math.PI / 2 },
];

async function mountScene() {
  await import('../src/main.js');
  await new Promise((resolve) => {
    const wait = () => (window.__ballverse?.scene?.stats.renders > 0 ? resolve() : setTimeout(wait, 50));
    wait();
  });
  const api = window.__ballverse.scene;
  const style = document.createElement('style');
  style.textContent = '.perf-panel{display:none!important}';
  document.head.append(style);
  const actors = SPOTS.map((spot, i) => {
    const model = createCastModel(spot.role, { color: colorOf(spot.role) });
    model.root.position.set(spot.x, 0, spot.z);
    model.root.rotation.y = spot.yaw;
    const animator = createCastAnimator(spot.role, { phase: i * 1.7, seed: i + 1 });
    animator.update(0);
    applyCastPose(model, animator);
    api.scene.add(model.root);
    return { ...spot, model, animator };
  });

  function info() {
    const r = api.renderer.info.render;
    return { calls: r.calls, triangles: r.triangles };
  }

  /** 鏡頭看著 at（世界座標 x、z），畫面寬 viewW 公尺；screenY：目標在畫面上的高度比例。 */
  function look({ at, viewW, screenY = 0.5, y = 0.6 }) {
    const camera = api.camera;
    const { width, height } = api.renderer.domElement.getBoundingClientRect();
    setOrtho(camera, viewW, width, height);
    const target = new THREE.Vector3(at[0], y, at[1]);
    const up = new THREE.Vector3(-1, 2, -1).normalize();
    target.addScaledVector(up, -(0.5 - screenY) * ((viewW * height) / width));
    camera.position.copy(target).addScaledVector(ISO, 150);
    camera.lookAt(target);
    camera.updateMatrixWorld(true);
    api.renderNow();
    return info();
  }

  /** 推進所有角色的動作 dt 秒並畫一格。 */
  function step(dt) {
    for (const a of actors) {
      a.animator.update(dt);
      applyCastPose(a.model, a.animator);
    }
    api.renderNow();
  }

  return {
    actors: () => actors.map(({ role, x, z, yaw }) => ({ role, x, z, yaw, label: labelOf(role) })),
    look,
    step,
    info,
    render: () => (api.renderNow(), info()),
    wave: (role) => actors.find((a) => a.role === role).animator.wave(),
    /** 只留下指定角色（其他暫時隱藏），量測單一角色的成本。 */
    only(roles) {
      for (const a of actors) a.model.root.visible = !roles || roles.includes(a.role);
    },
    stats: () => actors.map((a) => ({ role: a.role, ...a.model.stats() })),
  };
}

const mode = params.get('mode');
window.__preview = mode === 'scene' ? await mountScene() : mountStage();
if (mode === 'anim') {
  // 直接開頁面看動作：九位角色各一格，持續播放
  window.__preview.grid({ items: CAST_ROLES.map((role) => ({ role })) });
  window.__preview.animate();
  let last = performance.now();
  const loop = (now) => {
    window.__preview.step(Math.min(0.1, (now - last) / 1000));
    last = now;
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
} else if (!mode) {
  window.__preview.sheet({ title: '全角色正面', items: CAST_ROLES.map((role) => ({ role, yaw: 0, pose: role.startsWith('staff') ? 'stand' : 'base' })), spacing: 1.12, targetY: 0.72 });
}
window.__previewReady = true;
export { CAST_ROLES };
