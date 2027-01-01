// 第 6C 階段的 3D 部分（只驗幾何與內容，不需要 WebGL）：
// 球場燈的位置對準路燈燈頭、不增加真實光源、平常不繪製；白板橫幅只在比賽日顯示；比分牆只在顯示內容改變時重畫。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import { opsModel } from '../src/data/opsView.js';
import { createScoreState, scoreView } from '../src/data/scoreView.js';
import { STALE_HINT, scoreboardModel } from '../src/data/games.js';
import { VIEW_DIRECTION } from '../src/scene/camera.js';
import { GROUND, OUTDOOR, getPlacedItems } from '../src/scene/layout.js';
import { installFakeDom } from './helpers/fakeDom.mjs';

installFakeDom();
const { buildItem } = await import('../src/scene/furniture.js');
const { createGameDayLights, lampHeads } = await import('../src/scene/gameDay.js');
const { createOpsBoards } = await import('../src/scene/opsBoards.js');
const { createScoreWall, wallText } = await import('../src/scene/scoreWall.js');

const demo = () => JSON.parse(readFileSync(new URL('./fixtures/stage6-demo.json', import.meta.url), 'utf8'));
const taipei = (text) => new Date(`${text}+08:00`);
const at10 = () => taipei('2027-01-02T10:00:00');

test('球場燈：兩盞都對準路燈的燈頭（搬動路燈時跟著走）', () => {
  const heads = lampHeads();
  const lamps = OUTDOOR.filter((item) => item.prop === 'streetLamp');
  assert.equal(lamps.length, 2);
  assert.deepEqual(heads.map((head) => head.id), lamps.map((item) => item.id));
  for (const [i, item] of lamps.entries()) {
    const placed = getPlacedItems().find((one) => one.id === item.id);
    const object = buildItem(placed, { color: '#8a5a3a', screen: () => null });
    object.updateMatrixWorld(true);
    let bulb = null;
    object.traverse((node) => { if (node.name === 'court-lamp-bulb') bulb = node; });
    const at = bulb.getWorldPosition(new THREE.Vector3());
    assert.ok(at.distanceTo(new THREE.Vector3(heads[i].x, heads[i].y, heads[i].z)) < 0.05, `${item.id} ${JSON.stringify(at)}`);
  }
});

test('球場燈：一個網格、不受光的發光材質、沒有真實光源與陰影；預設不亮，開關只改 visible', () => {
  const lights = createGameDayLights();
  const all = [];
  lights.mesh.traverse((node) => all.push(node));
  assert.equal(all.length, 1, '亮燈時只多一次繪製');
  assert.equal(all.some((node) => node.isLight), false);
  assert.equal(lights.mesh.material.isMeshBasicMaterial, true);
  assert.equal(Array.isArray(lights.mesh.material), false);
  assert.equal(lights.mesh.castShadow || lights.mesh.receiveShadow, false);
  assert.equal(lights.mesh.visible, false);
  assert.equal(lights.on, false);
  const { geometry } = lights.mesh;
  lights.set(true);
  assert.equal(lights.on, true);
  lights.set(false);
  assert.equal(lights.on, false);
  assert.equal(lights.mesh.geometry, geometry, '開關不重建幾何');
  lights.dispose();
});

test('球場燈的幾何：在球場附近、不沉到地面下、UV 與透明度都在範圍內；光暈正對固定鏡頭', () => {
  const lights = createGameDayLights();
  const { position, uv, color } = lights.mesh.geometry.attributes;
  const box = new THREE.Box3().setFromBufferAttribute(position);
  const heads = lampHeads();
  assert.ok(box.min.y > GROUND.court, '高於球場地面');
  assert.ok(box.max.y < heads[0].y + 1.5);
  assert.ok(box.min.x > Math.min(...heads.map((h) => h.x)) - 4 && box.max.x < Math.max(...heads.map((h) => h.x)) + 4);
  for (let i = 0; i < uv.count; i += 1) assert.ok(uv.getX(i) >= 0 && uv.getX(i) <= 1 && uv.getY(i) >= 0 && uv.getY(i) <= 1);
  for (let i = 0; i < color.count; i += 1) assert.ok(color.getW(i) > 0 && color.getW(i) <= 1);
  // 每個三角形的法線：至少有兩片（兩盞燈的光暈）正對鏡頭
  const a = new THREE.Vector3(); const b = new THREE.Vector3(); const c = new THREE.Vector3();
  let facing = 0;
  for (let i = 0; i < position.count; i += 3) {
    a.fromBufferAttribute(position, i); b.fromBufferAttribute(position, i + 1); c.fromBufferAttribute(position, i + 2);
    const normal = b.sub(a).cross(c.sub(a)).normalize();
    if (Math.abs(normal.dot(VIEW_DIRECTION)) > 0.9999) facing += 1;
  }
  assert.equal(facing, 4, '兩盞燈各一片光暈（各兩個三角形）');
  lights.dispose();
});

test('白板橫幅：獨立網格、共用圖集材質；比賽日才顯示，跨到非比賽日就收起', () => {
  const boards = createOpsBoards();
  assert.equal(boards.banner.visible, false, '還沒畫內容之前不顯示');
  let inGroup = false;
  boards.group.traverse((node) => { if (node === boards.banner) inGroup = true; });
  assert.equal(inGroup, false, '不合併進靜態場景（才能開關）');
  assert.equal(boards.banner.material.map, boards.texture, '同一張圖集，不多一張貼圖');
  const data = demo();
  boards.draw(opsModel(data, '2027-01-01'));
  assert.equal(boards.banner.visible, false);
  boards.draw(opsModel(data, '2027-01-02'));
  assert.equal(boards.banner.visible, true);
  boards.draw(opsModel(data, '2027-01-03'));
  assert.equal(boards.banner.visible, false);
  boards.draw(opsModel({ ...data, gameDays: [] }, '2027-01-02'));
  assert.equal(boards.banner.visible, false);
  boards.draw(null);
  assert.equal(boards.banner.visible, false);
  boards.dispose();
});

test('白板橫幅：在白板正上方、不蓋住白板牌面，朝東（和白板同一面）', () => {
  const boards = createOpsBoards();
  const board = getPlacedItems().find((item) => item.id === 'boss-whiteboard');
  const [x1, z1, x2, z2] = board.worldRect;
  const frame = new THREE.Box3().setFromObject(buildItem(board, { color: '#8a5a3a', screen: () => null }));
  const box = new THREE.Box3().setFromObject(boards.banner);
  assert.ok(box.min.y > 1.7, `下緣 ${box.min.y.toFixed(2)}`);
  assert.ok(box.min.y < frame.max.y + 0.15 && box.max.y > frame.max.y, '接在白板上緣');
  const center = box.getCenter(new THREE.Vector3());
  assert.ok(Math.abs(center.z - (z1 + z2) / 2) < 0.01 && Math.abs(center.x - (x1 + x2) / 2) < 0.1);
  assert.ok(box.min.z >= z1 - 0.05 && box.max.z <= z2 + 0.05, '不比白板寬');
  const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(boards.banner.quaternion);
  assert.ok(normal.x > 0.999, '正面朝東');
  boards.dispose();
});

// ---------- 比分牆 ----------
/** 記錄畫上去的文字。 */
function recordingWall() {
  const original = document.createElement;
  const texts = [];
  document.createElement = (tag) => {
    const canvas = original(tag);
    const ctx = canvas.getContext('2d');
    return { ...canvas, getContext: () => new Proxy(ctx, {
      get: (target, key) => (key === 'fillText' ? (text) => texts.push(text) : target[key]),
      set: (target, key, value) => { target[key] = value; return true; },
    }) };
  };
  const wall = createScoreWall();
  document.createElement = original;
  return { wall, texts };
}

test('比分牆：畫的就是面板那一份內容；任何情況都有「手動更新／非即時」', () => {
  const { wall, texts } = recordingWall();
  const view = scoreView(scoreboardModel(demo().games, at10()));
  wall.draw(view);
  for (const text of ['示範隊 C1', '示範隊 C2', '10', '8', '進行中', '第 1 節', '1/2 12:10', '4／7 場', '手動更新／非即時']) {
    assert.ok(texts.includes(text), `畫了「${text}」`);
  }
  for (let i = 0; i < view.total; i += 1) {
    texts.length = 0;
    wall.draw(scoreView(scoreboardModel(demo().games, at10()), (i + 4) % 7));
    assert.ok(texts.includes('手動更新／非即時'), `第 ${i + 1} 場`);
  }
  texts.length = 0;
  wall.draw(scoreView(scoreboardModel([], at10())));
  assert.deepEqual(texts, ['目前沒有場次資料', '手動更新／非即時']);
  assert.deepEqual(wall.shown, { notice: '手動更新／非即時', empty: '目前沒有場次資料' });
});

test('比分牆：未開始的場次畫 VS、不畫 0；時間已過的有提示', () => {
  const { wall, texts } = recordingWall();
  const view = scoreView(scoreboardModel(demo().games, taipei('2027-01-02T10:01:00')), 2);
  assert.equal(view.game.id, 'game-d');
  wall.draw(view);
  assert.ok(texts.includes('VS') && texts.includes('未開始'));
  assert.equal(texts.includes('0'), false);
  for (const part of STALE_HINT.split('、')) assert.ok(texts.includes(part), part);
});

test('比分牆：內容沒變就不重畫；切換、跨日改變內容時各重畫一次', () => {
  const { wall } = recordingWall();
  const state = createScoreState(demo(), { now: at10 });
  assert.equal(wall.draw(state.view), true);
  assert.equal(wall.draw(state.view), false);
  assert.equal(wall.draw(scoreView(scoreboardModel(demo().games, at10()))), false, '另一個物件、同樣內容也不重畫');
  // 10:00 的場次過了時間：清單裡多了提示，但牆上顯示的是進行中的那一場，不需要重畫
  assert.equal(wall.draw(scoreView(scoreboardModel(demo().games, taipei('2027-01-02T10:01:00')))), false);
  state.step(1);
  assert.equal(wall.draw(state.view), true);
  assert.equal(wall.draws, 2);
  assert.equal(wallText(null), null);
});

test('數據部大螢幕的畫面就是比分牆的貼圖；其他家具不受影響', () => {
  const wall = createScoreWall();
  const item = getPlacedItems().find((one) => one.id === 'data-scoreboard');
  const maps = new Set();
  buildItem(item, { color: '#2F80ED', screen: () => null, scoreboard: wall.texture }).traverse((node) => {
    if (node.isMesh && node.material.map) maps.add(node.material.map);
  });
  assert.deepEqual([...maps], [wall.texture]);
  assert.doesNotThrow(() => buildItem(item, { color: '#2F80ED', screen: () => null }), '沒有給貼圖也建得起來（碰撞掃描工具用）');
  wall.dispose();
});
