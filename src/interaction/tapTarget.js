// 點地板時的目標修正：點到隔間牆或門框頂端時，多半是想點牆後面的地板
// （手機總覽時房間很小，門框很容易點到）。改用同一條視線與地板的交點。
import { GROUND, getDoorPosts, getWalls, groundHeight } from '../scene/layout.js';

const TALL_EDGES = [...getWalls(), ...getDoorPosts()].filter((wall) => wall.h > 0.6);

/** 點中的位置是否在隔間牆或門框的頂面或側面。 */
export function onTallEdge({ x, y, z }) {
  return TALL_EDGES.some(({ rect: [x1, z1, x2, z2], h }) =>
    x >= x1 - 0.03 && x <= x2 + 0.03 && z >= z1 - 0.03 && z <= z2 + 0.03 && y <= h + GROUND.floor + 0.05);
}

/** 視線與地面的交點（建築內是地板，室外依地面高度再修正一次）。 */
export function floorAlong({ origin: o, direction: d }) {
  if (Math.abs(d.y) < 1e-6) return null;
  let t = (GROUND.floor - o.y) / d.y;
  let x = o.x + d.x * t;
  let z = o.z + d.z * t;
  const g = groundHeight(x, z);
  if (Math.abs(g - GROUND.floor) > 1e-3) {
    t = (g - o.y) / d.y;
    x = o.x + d.x * t;
    z = o.z + d.z * t;
  }
  return { x, z };
}

/**
 * 決定點地的實際目標。hit 為 scene.pick() 的結果（含 ray）；accept(floor) 回傳該地板點是否可以改用
 * （例如與球球在同一塊可走區域）。不需要修正或不能修正時回傳原本的 hit。
 */
export function tapTarget(hit, accept = () => true) {
  if (!hit || !hit.ray || !onTallEdge(hit)) return hit;
  const floor = floorAlong(hit.ray);
  return floor && accept(floor) ? floor : hit;
}
