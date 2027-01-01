// 室外設施：籃框與場邊路燈。座標：占地中心為原點，正面朝 +z。
import { box, cyl, mat, ring, soft } from '../kit.js';
import * as THREE from 'three';
import { C } from './common.js';
import { HOOP_GEOMETRY } from '../layout.js';

/** 籃框：立柱、伸臂、籃板（含投籃框線）、籃圈與籃網。正面（+z）朝向球場。 */
export function hoop(g) {
  const { boardOffset: boardZ, rimOffset: rimZ, rimRadius, rimHeight } = HOOP_GEOMETRY;
  box(g, 0.9, 0.12, 0.6, '#4b5563', 0, 0, 0);
  box(g, 0.5, 0.5, 0.06, '#f08a3e', 0, 0.12, 0.13);
  cyl(g, 0.09, 0.11, 3.3, '#374151', 0, 0.12, 0, 8);
  const arm = box(g, 0.12, 0.12, boardZ, '#374151', 0, 3.2, boardZ / 2);
  arm.rotation.x = 0.05;
  box(g, 1.8, 1.05, 0.06, '#f8fafc', 0, 2.9, boardZ);
  box(g, 1.86, 0.05, 0.08, '#dc2626', 0, 3.92, boardZ);
  box(g, 1.86, 0.05, 0.08, '#dc2626', 0, 2.88, boardZ);
  for (const x of [-0.92, 0.92]) box(g, 0.05, 1.05, 0.08, '#dc2626', x, 2.9, boardZ);
  // 籃板上的投籃框線
  const z = boardZ + 0.035;
  box(g, 0.59, 0.04, 0.01, '#dc2626', 0, 3.4, z);
  box(g, 0.59, 0.04, 0.01, '#dc2626', 0, 3.05, z);
  for (const x of [-0.275, 0.275]) box(g, 0.04, 0.39, 0.01, '#dc2626', x, 3.05, z);
  // 籃圈與籃網
  box(g, 0.14, 0.06, rimZ - boardZ - rimRadius + 0.04, '#ea580c', 0, rimHeight - 0.04, (boardZ + rimZ - rimRadius) / 2 + 0.02);
  const rim = ring(g, rimRadius, 0.035, '#f97316', 0, rimHeight, rimZ, 18);
  rim.rotation.x = Math.PI / 2;
  const net = new THREE.Mesh(
    new THREE.CylinderGeometry(rimRadius - 0.01, 0.13, 0.45, 12, 3, true),
    new THREE.MeshBasicMaterial({ color: '#ffffff', wireframe: true }),
  );
  net.position.set(0, rimHeight - 0.24, rimZ);
  g.add(net);
}

/** 場邊路燈（關燈的樣子）；比賽日的發光燈面與光暈在 scene/gameDay.js，位置和這裡的燈頭一致。 */
export function streetLamp(g, size, ctx) {
  cyl(g, 0.12, 0.15, 0.2, '#4b5563', 0, 0, 0, 8);
  cyl(g, 0.05, 0.06, 3.8, '#374151', 0, 0.2, 0, 8);
  const arm = box(g, 0.06, 0.06, 0.8, '#374151', 0, 3.95, 0.35);
  arm.rotation.x = -0.1;
  soft(g, 0.42, 0.14, 0.6, '#1f2937', 0, 3.95, 0.7, 0.04);
  const lamp = box(g, 0.34, 0.03, 0.5, mat(ctx.lampColor ?? '#d6d3c4'), 0, 3.92, 0.7, { cast: false });
  lamp.name = 'court-lamp-bulb';
  box(g, 0.1, 0.1, 0.1, C.metalDark, 0, 3.98, 0.02);
}
