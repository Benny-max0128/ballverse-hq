// 等角正交鏡頭：從東南方上空看向總部，並依可用畫面自動完整入鏡。
import * as THREE from 'three';

export const VIEW_DIRECTION = new THREE.Vector3(1, 1, 1).normalize();

export function createCamera() {
  return new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 400);
}

const corner = new THREE.Vector3();

/**
 * 讓一或多個立方體（{min, max}）剛好放進扣掉 insets 後的畫面中央。
 * @returns {number} 每公尺幾個 CSS 像素
 */
export function frameBoxes(camera, viewport, insets, boxes) {
  const min = new THREE.Vector3(Infinity, Infinity, Infinity);
  const max = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
  for (const b of boxes) {
    min.min(b.min);
    max.max(b.max);
  }
  const target = new THREE.Vector3().addVectors(min, max).multiplyScalar(0.5);
  camera.position.copy(target).addScaledVector(VIEW_DIRECTION, 150);
  camera.up.set(0, 1, 0);
  camera.lookAt(target);
  camera.updateMatrixWorld(true);

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const b of boxes) {
    for (let i = 0; i < 8; i += 1) {
      corner.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z);
      corner.applyMatrix4(camera.matrixWorldInverse);
      minX = Math.min(minX, corner.x);
      maxX = Math.max(maxX, corner.x);
      minY = Math.min(minY, corner.y);
      maxY = Math.max(maxY, corner.y);
    }
  }
  const availW = Math.max(1, viewport.width - insets.left - insets.right);
  const availH = Math.max(1, viewport.height - insets.top - insets.bottom);
  const scale = Math.min(availW / (maxX - minX), availH / (maxY - minY));
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  camera.left = cx - (insets.left + availW / 2) / scale;
  camera.right = camera.left + viewport.width / scale;
  camera.top = cy + (insets.top + availH / 2) / scale;
  camera.bottom = camera.top - viewport.height / scale;
  camera.updateProjectionMatrix();
  return scale;
}

const SIDES = ['top', 'right', 'bottom', 'left'];

/**
 * 兩次排版的畫面是否完全相同：畫面大小、繪圖倍率、總覽留白（insets）與跟隨留白（followInsets）四邊都一樣。
 * 相同時鏡頭入鏡結果不會變（frameBoxes 每次從頭算），不需要重設畫布或重畫。
 * @param {{ width: number, height: number, pixelRatio: number, insets: object, followInsets: object }} a
 * @param {{ width: number, height: number, pixelRatio: number, insets: object, followInsets: object }} b
 */
export function sameFrame(a, b) {
  return a.width === b.width && a.height === b.height && a.pixelRatio === b.pixelRatio
    && SIDES.every((side) => a.insets[side] === b.insets[side] && a.followInsets[side] === b.followInsets[side]);
}

const projected = new THREE.Vector3();

/** 世界座標 → 畫面 CSS 像素。 */
export function toScreen(camera, viewport, point) {
  projected.copy(point).project(camera);
  return {
    x: ((projected.x + 1) / 2) * viewport.width,
    y: ((1 - projected.y) / 2) * viewport.height,
  };
}

/** 立方體投影到畫面上的外接矩形。 */
export function boxToScreenRect(camera, viewport, box3) {
  let x1 = Infinity;
  let y1 = Infinity;
  let x2 = -Infinity;
  let y2 = -Infinity;
  for (let i = 0; i < 8; i += 1) {
    const p = toScreen(camera, viewport, new THREE.Vector3(
      i & 1 ? box3.max.x : box3.min.x,
      i & 2 ? box3.max.y : box3.min.y,
      i & 4 ? box3.max.z : box3.min.z,
    ));
    x1 = Math.min(x1, p.x);
    y1 = Math.min(y1, p.y);
    x2 = Math.max(x2, p.x);
    y2 = Math.max(y2, p.y);
  }
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}
