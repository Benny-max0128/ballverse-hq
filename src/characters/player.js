// 遊戲中的球球：模型＋動作，加上被家具擋住時的剪影、腳下影子貼合坡道，以及點地目標標記。
import * as THREE from 'three';
import { applyPose, createBallAnimator } from './ballAnimator.js';
import { createBallModel } from './ballModel.js';
import { groundHeight } from '../scene/layout.js';

/** 球球在畫面上要保護的範圍（名牌不可蓋住）：以腳下為準的立方體。 */
const SCREEN_BOX = { half: 0.5, top: 1.15 };

/**
 * @param {THREE.Scene} scene
 * @param {{ reducedMotion?: boolean }} [options]
 */
export function createPlayer(scene, { reducedMotion = false } = {}) {
  const model = createBallModel();
  const animator = createBallAnimator({ reducedMotion });
  const holder = new THREE.Group();
  holder.name = 'player';
  holder.add(model.root);
  // 影子不跟著轉身，才能依地面坡度傾斜
  holder.add(model.blob);
  scene.add(holder);

  // 被擋住時的剪影：球球看得到的地方寫入模板值 1；剪影只畫在「前面有東西」而且模板不是 1 的地方。
  const materials = new Set();
  model.root.traverse((object) => {
    if (object.isMesh && object !== model.blob) materials.add(object.material);
  });
  for (const material of materials) {
    material.stencilWrite = true;
    material.stencilRef = 1;
    material.stencilFunc = THREE.AlwaysStencilFunc;
    material.stencilZPass = THREE.ReplaceStencilOp;
  }
  const silhouetteMaterial = new THREE.MeshBasicMaterial({
    color: '#ffb066',
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    depthFunc: THREE.GreaterDepth,
    stencilWrite: true,
    stencilRef: 1,
    stencilFunc: THREE.NotEqualStencilFunc,
  });
  const silhouette = new THREE.Mesh(model.body.geometry, silhouetteMaterial);
  silhouette.name = 'player-silhouette';
  silhouette.scale.setScalar(0.98);
  silhouette.renderOrder = 10;
  model.bodyTilt.add(silhouette);

  // 點地目標：地上的圓環
  const markerMaterial = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, depthWrite: false });
  const marker = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.34, 32), markerMaterial);
  marker.name = 'tap-marker';
  marker.rotation.x = -Math.PI / 2;
  marker.renderOrder = 2;
  marker.visible = false;
  scene.add(marker);
  let markerTime = 0;

  const corner = new THREE.Vector3();

  return {
    model,
    animator,
    holder,
    marker,
    silhouette,
    /** 依移動狀態更新姿勢與位置。 */
    update(dt, { x, y, z, yaw, speed, rest = 0 }) {
      const pose = animator.update(dt, { speed, rest });
      applyPose(model, pose);
      holder.position.set(x, y, z);
      model.root.rotation.y = yaw;
      // 影子貼著地面：在坡道上依前後高度差傾斜
      const ahead = groundHeight(x, z + 0.2);
      const behind = groundHeight(x, z - 0.2);
      const slope = Math.atan2(ahead - behind, 0.4);
      model.blob.rotation.set(-Math.PI / 2 - slope, 0, 0);
      model.blob.position.y = groundHeight(x, z) - y + 0.012;
      if (marker.visible) {
        markerTime += dt;
        const pulse = animator.state.reducedMotion ? 1 : 1 + 0.12 * Math.sin(markerTime * 6);
        marker.scale.setScalar(pulse);
      }
      return pose;
    },
    /** 動作還在變化中（走路、停下回彈）。 */
    get animating() {
      return animator.state.mode !== 'idle';
    },
    showMarker(x, z) {
      marker.position.set(x, groundHeight(x, z) + 0.02, z);
      marker.visible = true;
      markerTime = 0;
      marker.scale.setScalar(1);
    },
    hideMarker() {
      marker.visible = false;
    },
    setReducedMotion(value) {
      animator.setReducedMotion(value);
    },
    /** 球球在畫面上的外接矩形。 */
    screenRect(camera, viewport) {
      let x1 = Infinity;
      let y1 = Infinity;
      let x2 = -Infinity;
      let y2 = -Infinity;
      const { x, y, z } = holder.position;
      for (let i = 0; i < 8; i += 1) {
        corner.set(
          x + (i & 1 ? SCREEN_BOX.half : -SCREEN_BOX.half),
          y + (i & 2 ? SCREEN_BOX.top : 0),
          z + (i & 4 ? SCREEN_BOX.half : -SCREEN_BOX.half),
        ).project(camera);
        const sx = ((corner.x + 1) / 2) * viewport.width;
        const sy = ((1 - corner.y) / 2) * viewport.height;
        x1 = Math.min(x1, sx);
        y1 = Math.min(y1, sy);
        x2 = Math.max(x2, sx);
        y2 = Math.max(y2, sy);
      }
      return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
    },
    dispose() {
      scene.remove(holder, marker);
      marker.geometry.dispose();
      markerMaterial.dispose();
      silhouetteMaterial.dispose();
      model.dispose();
    },
  };
}
