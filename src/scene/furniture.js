// 依 layout.js 把每件道具放到正確位置與朝向。道具尺寸直接取自占地矩形，
// 所以畫面上的家具和第 3 階段的碰撞範圍一致。
import * as THREE from 'three';
import { WALL } from './layout.js';
import { PROP_BUILDERS } from './props/index.js';

const ROTATION = { S: 0, N: Math.PI, E: Math.PI / 2, W: -Math.PI / 2 };

/**
 * @param {object} item layout 的家具（含 worldRect）
 * @param {object} ctx 房間主色、螢幕貼圖等
 */
export function buildItem(item, ctx) {
  const builder = PROP_BUILDERS[item.prop];
  if (!builder) throw new Error(`找不到道具「${item.prop}」的建造方式`);
  const [x1, z1, x2, z2] = item.worldRect;
  const sideways = item.face === 'E' || item.face === 'W';
  const w = sideways ? z2 - z1 : x2 - x1;
  const d = sideways ? x2 - x1 : z2 - z1;
  const group = new THREE.Group();
  group.name = item.id;
  builder(group, { w, d, h: item.h ?? 1 }, { ...ctx, wallTop: WALL.partition });
  group.position.set((x1 + x2) / 2, item.y ?? 0, (z1 + z2) / 2);
  group.rotation.y = ROTATION[item.face] ?? 0;
  return group;
}
