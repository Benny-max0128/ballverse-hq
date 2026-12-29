// 開發用：球球角色美術驗收預覽頁（不進正式網站；vite build 只打包 index.html）。
// 用法（npm run dev 後）：
//   /ballverse-hq/dev/character.html                 展示台：正面、側面、背面、45 度與各姿勢
//   /ballverse-hq/dev/character.html?mode=scene&debug  放進真正的總部場景，鏡頭距離可調
// 自動截圖腳本透過 window.__preview 控制畫面。
import * as THREE from 'three';
import { applyPose, createBallAnimator, staticPose } from '../src/characters/ballAnimator.js';
import { createBallModel } from '../src/characters/ballModel.js';
import { addLights } from '../src/scene/lighting.js';
import { COLORS } from '../src/scene/theme.js';

const params = new URLSearchParams(location.search);
const ISO = new THREE.Vector3(1, 1, 1).normalize();

function caption(text, x, y, size = 22) {
  const node = document.createElement('div');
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

// ---------- 展示台 ----------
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
  let actors = [];
  let floor = null;
  let animated = null;

  function clear() {
    for (const actor of actors) {
      scene.remove(actor.model.root);
      actor.model.dispose();
    }
    actors = [];
    document.querySelectorAll('body > div:not(#app)').forEach((n) => n.remove());
    if (floor) scene.remove(floor);
  }

  /**
   * @param {{ title?: string, items: { pose: string, yaw: number, label: string }[], spacing?: number,
   *   view?: 'front' | 'iso', viewW?: number, elevation?: number }} config
   */
  function sheet({ title, items, spacing = 1.5, view = 'front', viewW, elevation = 10 }) {
    clear();
    const span = spacing * items.length;
    floor = new THREE.Mesh(new THREE.BoxGeometry(span + 0.6, 0.08, view === 'iso' ? span + 0.6 : 2.2), floorMat);
    floor.position.y = -0.04;
    scene.add(floor);
    items.forEach((item, index) => {
      const model = createBallModel();
      applyPose(model, staticPose(item.pose));
      model.root.rotation.y = item.yaw;
      const offset = (index - (items.length - 1) / 2) * spacing;
      if (view === 'iso') model.root.position.set(offset * 0.7071, 0, -offset * 0.7071);
      else model.root.position.x = offset;
      scene.add(model.root);
      actors.push({ model, item });
    });
    const target = new THREE.Vector3(0, 0.55, 0);
    if (view === 'iso') camera.position.copy(target).addScaledVector(ISO, 60);
    else {
      const e = (elevation * Math.PI) / 180;
      camera.position.set(0, target.y + 60 * Math.sin(e), 60 * Math.cos(e));
    }
    camera.lookAt(target);
    setOrtho(camera, viewW ?? span + 0.4, innerWidth, innerHeight);
    camera.updateMatrixWorld(true);
    renderer.render(scene, camera);
    if (title) caption(title, innerWidth / 2, 18, 24);
    for (const { model, item } of actors) {
      const p = model.root.position.clone().setY(-0.25).project(camera);
      caption(item.label, ((p.x + 1) / 2) * innerWidth, ((1 - p.y) / 2) * innerHeight + 6);
    }
    return actors.map(({ model }) => model.stats());
  }

  /** 原地走路→停下→待機的動畫，逐格截圖用。 */
  function animation({ viewW = 3.2, yaw = Math.PI / 4 } = {}) {
    clear();
    floor = new THREE.Mesh(new THREE.BoxGeometry(4, 0.08, 4), floorMat);
    floor.position.y = -0.04;
    scene.add(floor);
    const model = createBallModel();
    model.root.rotation.y = yaw;
    scene.add(model.root);
    actors.push({ model, item: {} });
    const target = new THREE.Vector3(0, 0.6, 0);
    camera.position.copy(target).addScaledVector(ISO, 60);
    camera.lookAt(target);
    setOrtho(camera, viewW, innerWidth, innerHeight);
    camera.updateMatrixWorld(true);
    animated = { model, animator: createBallAnimator(), time: 0 };
    return model.stats();
  }

  /** 推進動畫 dt 秒並畫一格；speed 為走路速度。 */
  function step(dt, speed) {
    const { model, animator } = animated;
    animated.time += dt;
    applyPose(model, animator.update(dt, { speed }));
    renderer.render(scene, camera);
    return { mode: animator.state.mode, sy: animator.pose.sy, lift: animator.pose.lift };
  }

  return { sheet, animation, step, renderer };
}

// ---------- 放進總部場景 ----------
async function mountInHeadquarters() {
  await import('../src/main.js');
  await new Promise((resolve) => {
    const wait = () => (window.__ballverse?.scene?.stats.renders > 0 ? resolve() : setTimeout(wait, 50));
    wait();
  });
  const api = window.__ballverse.scene;
  const model = createBallModel();
  api.scene.add(model.root);
  const style = document.createElement('style');
  // 第 3 階段跟隨鏡頭會收起浮動名牌；效能面板與名牌在截圖時隱藏
  style.textContent = '.perf-panel,.room-label,.hq-leaders{display:none!important}';
  document.head.append(style);

  /**
   * @param {{ at: [number, number], y?: number, yaw?: number, pose?: string, viewW: number, screenY?: number }} shot
   * screenY：球球在畫面上的高度比例（0 頂端、1 底部），預設 0.5。
   */
  function place({ at, y = 0.02, yaw = Math.PI / 4, pose = 'idle', viewW, screenY = 0.5 }) {
    applyPose(model, staticPose(pose));
    model.root.position.set(at[0], y, at[1]);
    model.root.rotation.y = yaw;
    const camera = api.camera;
    const { width, height } = api.renderer.domElement.getBoundingClientRect();
    setOrtho(camera, viewW, width, height);
    const target = new THREE.Vector3(at[0], y + 0.5, at[1]);
    // 讓球球出現在指定的畫面高度：沿著鏡頭的「畫面上方」方向移動注視點
    const up = new THREE.Vector3(-1, 2, -1).normalize();
    const viewH = (viewW * height) / width;
    target.addScaledVector(up, -(0.5 - screenY) * viewH);
    camera.position.copy(target).addScaledVector(ISO, 150);
    camera.lookAt(target);
    camera.updateMatrixWorld(true);
    api.renderNow();
    return model.stats();
  }
  return { place };
}

window.__preview = params.get('mode') === 'scene' ? await mountInHeadquarters() : mountStage();
window.__previewReady = true;
