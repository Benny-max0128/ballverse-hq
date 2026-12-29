// 3D 招牌：立在每間房南側矮牆上，文字取自 company.json。
import * as THREE from 'three';
import { BOSS_ROOM_ID, ROOMS, WALL, getSignPlacement } from './layout.js';
import { box, plane, textured } from './kit.js';
import { signTexture } from './textures.js';

const RATIO = 4; // 貼圖 1024×256

export function buildSigns(content) {
  const group = new THREE.Group();
  group.name = 'signs';
  for (const room of ROOMS) {
    const sign = content.get(room.id);
    const { x, z, width } = getSignPlacement(room);
    const h = width / RATIO;
    const y = WALL.low + 0.06;
    box(group, width + 0.12, h + 0.12, 0.1, sign.color, x, y - 0.06, z);
    for (const dx of [-width / 3, width / 3]) box(group, 0.08, 0.12, 0.14, '#4a2c1d', x + dx, WALL.low - 0.04, z);
    const texture = signTexture({ ...sign, dark: room.id === BOSS_ROOM_ID });
    const face = plane(group, width, h, textured(texture), x, y + h / 2, z + 0.055);
    face.name = `${room.id}-sign`;
  }
  return group;
}
