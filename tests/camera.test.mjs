import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createCamera, frameBoxes, sameFrame } from '../src/scene/camera.js';

const base = () => ({
  width: 390,
  height: 844,
  pixelRatio: 2,
  insets: { top: 60.5, right: 12, bottom: 12, left: 12 },
  followInsets: { top: 60.5, right: 12, bottom: 122, left: 12 },
});

test('sameFrame：大小、繪圖倍率、兩組留白都相同就算相同（比的是數值，不是同一個物件）', () => {
  assert.equal(sameFrame(base(), base()), true);
  const a = base();
  assert.equal(sameFrame(a, { ...a, insets: { ...a.insets }, followInsets: { ...a.followInsets } }), true);
});

test('sameFrame：任何一項不同就不算相同（寬、高、繪圖倍率、兩組留白的每一邊，含小數差異）', () => {
  const changes = [
    (f) => { f.width += 1; },
    (f) => { f.height -= 1; },
    (f) => { f.pixelRatio = 1.5; },
    ...['top', 'right', 'bottom', 'left'].flatMap((side) => [
      (f) => { f.insets[side] += 0.25; },
      (f) => { f.followInsets[side] += 0.25; },
    ]),
  ];
  for (const change of changes) {
    const next = base();
    change(next);
    assert.equal(sameFrame(base(), next), false, change.toString());
    assert.equal(sameFrame(next, base()), false, change.toString());
  }
});

test('frameBoxes：同樣的畫面大小與留白，不管鏡頭原本在哪，算出來完全一樣（所以沒變時可以不重算、不重畫）', () => {
  const boxes = [{ min: new THREE.Vector3(-0.6, 0, -0.6), max: new THREE.Vector3(32.6, 2.9, 26.4) }];
  const viewport = { width: 390, height: 844 };
  const insets = { top: 60.5, right: 12, bottom: 12, left: 12 };
  const a = createCamera();
  // 另一台鏡頭先放在別處、朝別的方向、視野也不同（遊戲不改 camera.zoom，縮放是改視野範圍）
  const b = createCamera();
  b.position.set(3, 40, -7);
  b.lookAt(10, 0, 30);
  b.left = -1;
  b.top = 33;
  b.updateProjectionMatrix();
  const sa = frameBoxes(a, viewport, insets, boxes);
  const sb = frameBoxes(b, viewport, insets, boxes);
  assert.equal(sa, sb);
  assert.deepEqual(b.position.toArray(), a.position.toArray());
  assert.deepEqual(b.quaternion.toArray(), a.quaternion.toArray());
  assert.deepEqual([b.left, b.right, b.top, b.bottom], [a.left, a.right, a.top, a.bottom]);
  // 再算一次也一樣
  assert.equal(frameBoxes(a, viewport, insets, boxes), sa);
  assert.deepEqual(b.projectionMatrix.elements, a.projectionMatrix.elements);
});
