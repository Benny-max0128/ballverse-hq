// 總部的唯一空間配置：房間、門、走道、家具與碰撞邊界都從這裡產生。
// 第 2 階段用來建場景，第 3 階段的碰撞與點地移動也讀同一份資料，不另外維護。
//
// 座標：單位公尺；x 向東、z 向南、y 向上；建築西北角為原點。
// 房間座標為整棟建築座標；家具的 rect 為 [x1, z1, x2, z2]，相對房間西北角。
// 這裡只放空間資料，部門名稱、部門長與主色一律從 company.json 讀取。

export const BUILDING = { width: 32, depth: 26 };

export const WALL = {
  thickness: 0.2,
  exterior: 0.3,
  tall: 2.8, // 建築北側、西側外牆（模型屋的背牆）
  partition: 1.0, // 室內隔間（房間的北側、西側）
  low: 0.5, // 靠鏡頭的南側、東側矮牆
  doorPost: 1.4,
};

export const DOOR_WIDTH = 2;
export const DOOR_CLEARANCE = 2; // 門內側淨空的深度
export const CHARACTER_RADIUS = 0.45; // 第 3 階段球球的預定碰撞半徑
export const BOSS_ROOM_ID = 'boss';

/** 主入口位於南側外牆。 */
export const ENTRANCE = { from: 15, to: 17 };

/**
 * 室外半場（建築座標）：底線在西側 x1，中線在東側 x2，籃框朝東。
 * 鏡頭從東南方看，籃板正面、籃圈與籃網才不會被籃板背面擋住。
 * 深 11 m（x）× 寬 14 m（z），中心對齊主入口。
 */
export const COURT = { x1: 10.5, z1: 28.5, x2: 21.5, z2: 42.5 };

/** 籃框立柱到籃板、籃圈中心的水平距離與籃圈高度（立柱在底線外 0.65 m，籃板距底線 1.2 m，籃圈中心距底線 1.575 m）。 */
export const HOOP_GEOMETRY = { boardOffset: 1.85, rimOffset: 2.225, rimRadius: 0.225, rimHeight: 3.05 };

/**
 * 家具類型：
 * - solid：大型家具，會擋住角色。
 * - seat：第 4 階段工作人員的座位，目前放空椅子，同樣會擋住角色。
 * - wall：掛在高外牆上的道具，不占地面。
 * - floor：地毯等地面裝飾，可以走過。
 * - deco：放在隔間牆頂的小裝飾，不占地面。
 * face：道具正面朝向（S 南、N 北、E 東、W 西）。
 */
export const ROOMS = [
  {
    id: 'data',
    x: 0, z: 0, w: 10, d: 8,
    floor: 'slate',
    doors: [{ side: 'S', from: 4, to: 6 }],
    sign: { from: 6.4, to: 9.6 },
    labelAnchor: { x: 5, z: 5.4 },
    mainProp: 'data-scoreboard',
    furniture: [
      { id: 'data-scoreboard', prop: 'scoreboard', type: 'wall', rect: [2, 0, 8, 0.15], face: 'S' },
      { id: 'data-sheet-screen', prop: 'sheetScreen', type: 'wall', rect: [0, 1, 0.15, 4], face: 'E' },
      { id: 'data-record-desk', prop: 'recordDesk', type: 'solid', rect: [2.5, 2, 7.5, 3], face: 'S', h: 1.25 },
      { id: 'data-broadcast-chairs', prop: 'chairRow', type: 'solid', rect: [2.8, 3.1, 7.2, 3.7], face: 'N', h: 1.0 },
      { id: 'data-server-rack', prop: 'serverRack', type: 'solid', rect: [8.7, 0.2, 9.8, 1.4], face: 'S', h: 2.0 },
      { id: 'data-computer-desk', prop: 'computerDesk', type: 'solid', rect: [0.2, 4.6, 1.3, 7.6], face: 'E', h: 1.3 },
    ],
  },
  {
    id: 'schedule',
    x: 11, z: 0, w: 10, d: 8,
    floor: 'tile',
    doors: [{ side: 'S', from: 4, to: 6 }],
    sign: { from: 0.4, to: 3.6 },
    labelAnchor: { x: 5, z: 5.2 },
    mainProp: 'schedule-calendar-wall',
    furniture: [
      { id: 'schedule-calendar-wall', prop: 'calendarWall', type: 'wall', rect: [1, 0, 9, 0.15], face: 'S' },
      { id: 'schedule-desk-1', prop: 'workDesk', type: 'solid', rect: [0.6, 1.5, 2.6, 2.5], face: 'S', h: 1.3 },
      { id: 'schedule-desk-2', prop: 'workDesk', type: 'solid', rect: [4, 1.5, 6, 2.5], face: 'S', h: 1.3 },
      { id: 'schedule-desk-3', prop: 'workDesk', type: 'solid', rect: [7.4, 1.5, 9.4, 2.5], face: 'S', h: 1.3 },
      { id: 'schedule-seat-1', prop: 'officeChair', type: 'seat', rect: [1.2, 2.6, 2.0, 3.3], face: 'N', h: 1.1 },
      { id: 'schedule-seat-2', prop: 'officeChair', type: 'seat', rect: [4.6, 2.6, 5.4, 3.3], face: 'N', h: 1.1 },
      { id: 'schedule-seat-3', prop: 'officeChair', type: 'seat', rect: [8.0, 2.6, 8.8, 3.3], face: 'N', h: 1.1 },
      { id: 'schedule-document-rack', prop: 'documentRack', type: 'solid', rect: [0.2, 4.5, 0.8, 7.6], face: 'E', h: 1.8 },
      { id: 'schedule-printer', prop: 'bigPrinter', type: 'solid', rect: [8.6, 4.8, 9.8, 6], face: 'W', h: 1.2 },
      { id: 'schedule-poster-board', prop: 'posterBoard', type: 'solid', rect: [8.2, 6.5, 9.8, 6.9], face: 'S', h: 1.9 },
    ],
  },
  {
    id: 'design',
    x: 22, z: 0, w: 10, d: 8,
    floor: 'lightWood',
    doors: [{ side: 'S', from: 4, to: 6 }],
    sign: { from: 0.4, to: 3.6 },
    labelAnchor: { x: 5.4, z: 5 },
    mainProp: 'design-easel',
    furniture: [
      { id: 'design-poster-wall', prop: 'posterWall', type: 'wall', rect: [0.6, 0, 4.4, 0.15], face: 'S' },
      { id: 'design-swatch-wall', prop: 'swatchWall', type: 'wall', rect: [5.4, 0, 9.4, 0.15], face: 'S' },
      { id: 'design-drawing-table', prop: 'drawingTable', type: 'solid', rect: [1, 1.4, 4.2, 2.6], face: 'S', h: 1.3 },
      { id: 'design-stool', prop: 'stool', type: 'solid', rect: [2.3, 2.7, 2.9, 3.3], face: 'N', h: 0.7 },
      { id: 'design-easel', prop: 'easel', type: 'solid', rect: [7.1, 1.3, 8.7, 2.6], face: 'S', h: 2.1 },
      { id: 'design-paint-rack', prop: 'paintRack', type: 'solid', rect: [8.8, 4, 9.8, 6.6], face: 'W', h: 1.6 },
    ],
  },
  {
    id: 'video',
    x: 0, z: 10, w: 8.5, d: 12,
    floor: 'darkWood',
    doors: [{ side: 'E', from: 5, to: 7 }],
    sign: { from: 2.2, to: 5.4 },
    labelAnchor: { x: 4.2, z: 6.6 },
    mainProp: 'video-camera',
    furniture: [
      { id: 'video-timeline-screen', prop: 'timelineScreen', type: 'wall', rect: [0, 1.2, 0.15, 4.8], face: 'E' },
      { id: 'video-edit-desk', prop: 'editDesk', type: 'solid', rect: [0.2, 1, 1.4, 5], face: 'E', h: 1.3 },
      { id: 'video-edit-chair', prop: 'officeChair', type: 'solid', rect: [1.5, 2.6, 2.1, 3.3], face: 'W', h: 1.1 },
      { id: 'video-camera', prop: 'tripodCamera', type: 'solid', rect: [4.6, 1.3, 6.2, 2.7], face: 'S', h: 1.9 },
      { id: 'video-softbox', prop: 'softbox', type: 'solid', rect: [6.9, 0.8, 7.8, 1.7], face: 'S', h: 2.0 },
      { id: 'video-drive-rack', prop: 'driveRack', type: 'solid', rect: [0.2, 8, 0.9, 11.2], face: 'E', h: 1.6 },
      { id: 'video-beanbag', prop: 'beanBag', type: 'solid', rect: [4.8, 9.4, 6.6, 11.1], face: 'N', h: 0.8 },
    ],
  },
  {
    id: BOSS_ROOM_ID,
    x: 10.5, z: 10, w: 11, d: 12,
    floor: 'royalWood',
    doors: [
      { side: 'N', from: 4.5, to: 6.5 },
      { side: 'S', from: 4.5, to: 6.5 },
    ],
    sign: { from: 7.0, to: 10.2 },
    labelAnchor: { x: 5.5, z: 7 },
    mainProp: 'boss-desk',
    furniture: [
      { id: 'boss-rug', prop: 'royalRug', type: 'floor', rect: [2.6, 4.8, 8.6, 9], face: 'S' },
      { id: 'boss-desk', prop: 'bossDesk', type: 'solid', rect: [7.1, 3, 10.4, 4.4], face: 'S', h: 1.2 },
      { id: 'boss-chair', prop: 'highBackChair', type: 'solid', rect: [8.2, 1.8, 9.3, 2.8], face: 'S', h: 1.6 },
      { id: 'boss-trophy-cabinet', prop: 'trophyCabinet', type: 'solid', rect: [0.2, 1, 0.9, 4], face: 'E', h: 2.1 },
      { id: 'boss-ball-rack', prop: 'ballRack', type: 'solid', rect: [0.2, 5, 0.9, 6.5], face: 'E', h: 1.2 },
      { id: 'boss-whiteboard', prop: 'whiteboard', type: 'solid', rect: [0.25, 7.4, 0.75, 10.2], face: 'E', h: 2.0 },
      { id: 'boss-coffee-table', prop: 'coffeeTable', type: 'solid', rect: [2.3, 8.7, 3.8, 9.5], face: 'S', h: 0.45 },
      { id: 'boss-sofa', prop: 'leatherSofa', type: 'solid', rect: [1.8, 10.1, 4.3, 11.1], face: 'N', h: 0.9 },
      { id: 'boss-gacha', prop: 'gachaMachine', type: 'solid', rect: [9.5, 9.6, 10.5, 10.6], face: 'W', h: 1.6 },
      { id: 'boss-plant-1', prop: 'plant', type: 'solid', rect: [0.2, 0.2, 0.9, 0.9], face: 'S', h: 1.5 },
      { id: 'boss-plant-2', prop: 'plant', type: 'solid', rect: [10.1, 0.2, 10.8, 0.9], face: 'S', h: 1.5 },
    ],
  },
  {
    id: 'social',
    x: 23.5, z: 10, w: 8.5, d: 12,
    floor: 'blush',
    doors: [{ side: 'W', from: 5, to: 7 }],
    sign: { from: 4.2, to: 7.4 },
    labelAnchor: { x: 4, z: 6.2 },
    mainProp: 'social-phone',
    furniture: [
      { id: 'social-rug', prop: 'roundRug', type: 'floor', rect: [0.8, 8.8, 4.2, 11.6], face: 'S' },
      { id: 'social-screen', prop: 'tvStand', type: 'solid', rect: [2, 0.25, 5, 0.8], face: 'S', h: 2.0 },
      { id: 'social-phone', prop: 'bigPhone', type: 'solid', rect: [6.3, 0.5, 8.0, 1.3], face: 'S', h: 2.4 },
      { id: 'social-ring-light', prop: 'ringLight', type: 'solid', rect: [4.9, 2, 5.8, 2.9], face: 'S', h: 1.9 },
      { id: 'social-post-desk', prop: 'postDesk', type: 'solid', rect: [7, 5.2, 8.3, 9.2], face: 'W', h: 1.2 },
      { id: 'social-chair', prop: 'officeChair', type: 'solid', rect: [6.3, 6.8, 6.9, 7.6], face: 'E', h: 1.1 },
      { id: 'social-sofa', prop: 'smallSofa', type: 'solid', rect: [1, 10.2, 3.6, 11.2], face: 'N', h: 0.85 },
      { id: 'social-heart', prop: 'heartDeco', type: 'deco', rect: [0.5, 0, 1.5, 0.2], face: 'S' },
      { id: 'social-bubble', prop: 'bubbleDeco', type: 'deco', rect: [5.3, 0, 6.2, 0.2], face: 'S' },
    ],
  },
];

/** 走道、大廳與房間之間的花台；家具座標為建築座標。 */
export const AREAS = [
  { id: 'corridor-north', kind: 'corridor', x: 0, z: 8, w: 32, d: 2 },
  { id: 'corridor-west', kind: 'corridor', x: 8.5, z: 10, w: 2, d: 12 },
  { id: 'corridor-east', kind: 'corridor', x: 21.5, z: 10, w: 2, d: 12 },
  { id: 'lobby', kind: 'lobby', x: 0, z: 22, w: 32, d: 4 },
];

export const STRUCTURES = [
  { id: 'planter-west', prop: 'planter', type: 'solid', rect: [10, 0, 11, 8], face: 'S', h: 0.6 },
  { id: 'planter-east', prop: 'planter', type: 'solid', rect: [21, 0, 22, 8], face: 'S', h: 0.6 },
  { id: 'lobby-bench-west', prop: 'bench', type: 'solid', rect: [3, 24.8, 7, 25.5], face: 'N', h: 0.5 },
  { id: 'lobby-bench-east', prop: 'bench', type: 'solid', rect: [25, 24.8, 29, 25.5], face: 'N', h: 0.5 },
  { id: 'lobby-plant-west', prop: 'plant', type: 'solid', rect: [0.3, 22.3, 1, 23], face: 'S', h: 1.5 },
  { id: 'lobby-plant-east', prop: 'plant', type: 'solid', rect: [31, 22.3, 31.7, 23], face: 'S', h: 1.5 },
  { id: 'lobby-mat', prop: 'doormat', type: 'floor', rect: [14.8, 24.6, 17.2, 25.9], face: 'S' },
  { id: 'entrance-pillar-west', prop: 'pillar', type: 'solid', rect: [14.6, 26, 15, 26.4], face: 'S', h: 2.4 },
  { id: 'entrance-pillar-east', prop: 'pillar', type: 'solid', rect: [17, 26, 17.4, 26.4], face: 'S', h: 2.4 },
];

/** 室外：球場與周邊設施（建築座標）。y 為設施底部高度（室外地面低於室內 0.2 m）。 */
export const OUTDOOR = [
  // 籃框立柱在底線外 0.65 m；籃板、籃圈的位置由 props/outdoor.js 依此換算。
  { id: 'court-hoop', prop: 'hoop', type: 'solid', rect: [9.55, 35.05, 10.15, 35.95], face: 'E', h: 4, y: -0.18 },
  { id: 'court-lamp-west', prop: 'streetLamp', type: 'solid', rect: [12.8, 43.5, 13.2, 43.9], face: 'N', h: 4.2, y: -0.31 },
  { id: 'court-lamp-east', prop: 'streetLamp', type: 'solid', rect: [18.8, 43.5, 19.2, 43.9], face: 'N', h: 4.2, y: -0.31 },
];

const SIDES = ['N', 'S', 'W', 'E'];

export function getRoom(id) {
  return ROOMS.find((room) => room.id === id);
}

/** 房間的某一側是否落在建築外牆上。 */
export function isExteriorSide(room, side) {
  if (side === 'N') return room.z === 0;
  if (side === 'W') return room.x === 0;
  if (side === 'E') return room.x + room.w === BUILDING.width;
  return room.z + room.d === BUILDING.depth;
}

/** 牆高規則：外牆北、西側為高牆；房間北、西側隔間為半高；南、東側為矮牆。 */
export function wallHeight(side, exterior) {
  if (side === 'N' || side === 'W') return exterior ? WALL.tall : WALL.partition;
  return WALL.low;
}

/** 家具的建築座標矩形。 */
export function toWorldRect(room, rect) {
  const [x1, z1, x2, z2] = rect;
  return room ? [room.x + x1, room.z + z1, room.x + x2, room.z + z2] : [x1, z1, x2, z2];
}

/** 沿著某一側牆，扣掉門洞後的牆段（以該側起點為 0 的距離）。 */
function wallRuns(length, doors) {
  const runs = [];
  let cursor = 0;
  for (const door of [...doors].sort((a, b) => a.from - b.from)) {
    if (door.from > cursor) runs.push([cursor, door.from]);
    cursor = door.to;
  }
  if (cursor < length) runs.push([cursor, length]);
  return runs;
}

/** 房間一側牆在建築座標中的矩形（牆厚落在房間內側）。 */
function sideRect(room, side, a, b) {
  const t = WALL.thickness;
  const { x, z, w, d } = room;
  if (side === 'N') return [x + a, z, x + b, z + t];
  if (side === 'S') return [x + a, z + d - t, x + b, z + d];
  if (side === 'W') return [x, z + a, x + t, z + b];
  return [x + w - t, z + a, x + w, z + b];
}

/**
 * 所有牆段。外牆一次產生，房間只產生非外牆側的隔間或矮牆，門洞處留空。
 * @returns {{ id: string, rect: number[], h: number, kind: string, side: string, roomId: string | null }[]}
 */
export function getWalls() {
  const e = WALL.exterior;
  const { width: W, depth: D } = BUILDING;
  const walls = [
    { id: 'exterior-N', rect: [-e, -e, W + e, 0], h: WALL.tall, kind: 'tall', side: 'N', roomId: null },
    { id: 'exterior-W', rect: [-e, 0, 0, D], h: WALL.tall, kind: 'tall', side: 'W', roomId: null },
    { id: 'exterior-E', rect: [W, 0, W + e, D + e], h: WALL.low, kind: 'low', side: 'E', roomId: null },
    { id: 'exterior-S-west', rect: [-e, D, ENTRANCE.from, D + e], h: WALL.low, kind: 'low', side: 'S', roomId: null },
    { id: 'exterior-S-east', rect: [ENTRANCE.to, D, W, D + e], h: WALL.low, kind: 'low', side: 'S', roomId: null },
  ];
  for (const room of ROOMS) {
    for (const side of SIDES) {
      if (isExteriorSide(room, side)) continue;
      const length = side === 'N' || side === 'S' ? room.w : room.d;
      const doors = room.doors.filter((door) => door.side === side);
      const h = wallHeight(side, false);
      wallRuns(length, doors).forEach(([a, b], index) => {
        walls.push({
          id: `${room.id}-wall-${side}-${index}`,
          rect: sideRect(room, side, a, b),
          h,
          kind: h === WALL.partition ? 'partition' : 'low',
          side,
          roomId: room.id,
        });
      });
    }
  }
  return walls;
}

/** 門框立柱：落在牆的厚度內，不會讓門變窄。 */
export function getDoorPosts() {
  const s = 0.25;
  const posts = [];
  for (const room of ROOMS) {
    room.doors.forEach((door, index) => {
      const [a, b] = [door.from - s, door.to];
      for (const [k, start] of [[0, a], [1, b]]) {
        const rect = sideRect(room, door.side, start, start + s);
        posts.push({ id: `${room.id}-door-${index}-post-${k}`, rect, h: WALL.doorPost, roomId: room.id, side: door.side });
      }
    });
  }
  return posts;
}

/** 門內側的淨空區（建築座標）。 */
export function getDoorZones() {
  const c = DOOR_CLEARANCE;
  const zones = [];
  for (const room of ROOMS) {
    room.doors.forEach((door, index) => {
      const { x, z, w, d } = room;
      const { from: a, to: b } = door;
      const rect = {
        N: [x + a, z, x + b, z + c],
        S: [x + a, z + d - c, x + b, z + d],
        W: [x, z + a, x + c, z + b],
        E: [x + w - c, z + a, x + w, z + b],
      }[door.side];
      zones.push({ id: `${room.id}-door-${index}`, roomId: room.id, side: door.side, rect });
    });
  }
  return zones;
}

/** 所有家具與設施，附建築座標。 */
export function getPlacedItems() {
  const items = [];
  for (const room of ROOMS) {
    for (const item of room.furniture) {
      items.push({ ...item, roomId: room.id, worldRect: toWorldRect(room, item.rect) });
    }
  }
  for (const item of [...STRUCTURES, ...OUTDOOR]) {
    items.push({ ...item, roomId: null, worldRect: item.rect });
  }
  return items;
}

/**
 * 第 3 階段碰撞使用的阻擋矩形：牆、門框、大型家具、座位與設施。
 * @returns {{ id: string, rect: number[], h: number }[]}
 */
export function getCollisionBoxes() {
  const boxes = [
    ...getWalls().map(({ id, rect, h }) => ({ id, rect, h })),
    ...getDoorPosts().map(({ id, rect, h }) => ({ id, rect, h })),
  ];
  for (const item of getPlacedItems()) {
    if (item.type === 'solid' || item.type === 'seat') {
      boxes.push({ id: item.id, rect: item.worldRect, h: item.h ?? 1 });
    }
  }
  return boxes;
}

/** 招牌在南側矮牆上的位置（建築座標）。 */
export function getSignPlacement(room) {
  const { from, to } = room.sign;
  return {
    x: room.x + (from + to) / 2,
    z: room.z + room.d - WALL.thickness / 2,
    width: to - from,
  };
}
