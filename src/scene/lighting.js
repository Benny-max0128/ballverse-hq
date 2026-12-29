import * as THREE from 'three';

/** 半球光＋一盞投影的平行光（陽光從西側上方照入，影子落向畫面右下）。 */
export function addLights(scene, center, { shadowSize = 2048 } = {}) {
  scene.add(new THREE.HemisphereLight('#fff7ea', '#a07e5c', 1.5));
  const sun = new THREE.DirectionalLight('#fff0d8', 2.3);
  sun.position.set(center.x - 18, 30, center.z - 4);
  sun.target.position.copy(center);
  sun.castShadow = true;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  const s = sun.shadow.camera;
  s.left = -32;
  s.right = 32;
  s.top = 32;
  s.bottom = -32;
  s.near = 5;
  s.far = 80;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);
  return sun;
}
