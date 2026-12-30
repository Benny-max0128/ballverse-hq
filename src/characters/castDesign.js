// 第 4 階段角色（五位部門長、總管、schedule 部門三位工作人員）的外觀設定。
//
// 這裡只有造型：尺寸、配色、五官、服裝與道具。角色名字、部門名稱與公司資料一律在執行時讀 company.json，
// 本檔以固定的角色鍵（部門 ID、manager、staff-a/b/c）對應造型。部門長的球身顏色由呼叫端傳入 JSON 的 color。
//
// 座標：單位公尺，y 向上；角色正面朝 +z，腳底在 y = 0。
// 「角色的右手」在 −x（角色面向觀看者時，他的右手在觀看者左邊）。
// 五官座標是「臉部平面」：x 向觀看者右方、y 向上，原點在臉部正中央的球面點。
import { DEPARTMENT_IDS } from '../data/validateCompany.js';
import { BALL_RADIUS } from './ballDesign.js';

/** 角色的右手、左手在 x 軸上的方向。 */
export const RIGHT = -1;
export const LEFT = 1;

export const STAFF_ROLES = ['staff-a', 'staff-b', 'staff-c'];
/** 工作人員所屬部門：識別證掛繩用這個部門在 JSON 的顏色。 */
export const STAFF_DEPARTMENT = 'schedule';
export const LEADER_ROLES = [...DEPARTMENT_IDS];
export const CAST_ROLES = ['manager', ...LEADER_ROLES, ...STAFF_ROLES];

/** 全部角色共用的顏色（不是公司資料）。 */
export const COMMON = {
  ink: '#2a1710',
  sparkle: '#fff8ee',
  blush: '#ef7f7a',
  mouth: '#5a1f18',
  tongue: '#e0776c',
  shadow: '#28180e',
  white: '#ffffff',
};

/** 效能上限（每個角色）：一次繪製（蒙皮網格）＋一片地面影子。 */
export const BUDGET = {
  mascot: { triangles: 7000, drawCalls: 2, textureMB: 1.5 },
  staff: { triangles: 5000, drawCalls: 2, textureMB: 1.5 },
};

// ---------- 五官 ----------
// 每個形狀：{ k: 顏色種類, s: 形狀, ...參數 }。顏色種類：ink、sparkle、blush、mouth、tongue、shade（球身暗色）。
// 形狀：ellipse（可用 lid 切掉上緣）、arc（弧線筆畫）、stroke（粗細漸變的筆畫，眉毛與嘴角）、circle、
// smile（開口笑：圓形切掉上緣）。

const mirror = (shape) => {
  const m = { ...shape };
  for (const key of ['cx', 'x']) if (key in m) m[key] = -m[key];
  if (m.a) m.a = { x: -m.a.x, y: m.a.y };
  if (m.b) m.b = { x: -m.b.x, y: m.b.y };
  if (m.lid) m.lid = { ...m.lid, slope: -m.lid.slope };
  if (m.s === 'arc' && 'from' in m) {
    // 對 y 軸鏡射：角度 θ → 180° − θ
    const from = 180 - m.to;
    const to = 180 - m.from;
    m.from = (from + 360) % 360;
    m.to = (to + 360) % 360;
    if (m.to < m.from) m.to += 360;
  }
  return m;
};
/** 觀看者右邊（+x）的形狀，複製一份到左邊。 */
const pair = (...shapes) => shapes.flatMap((s) => [mirror(s), s]);

/** 一般睜眼：深色橢圓＋兩顆反光。 */
function openEye(cx, cy, rx, ry, { lid, sparkle = 0.32 } = {}) {
  return [
    { k: 'ink', s: 'ellipse', cx, cy, rx, ry, lid },
    { k: 'sparkle', s: 'circle', cx: cx - rx * 0.3, cy: cy + ry * 0.3, r: rx * sparkle },
    { k: 'sparkle', s: 'circle', cx: cx + rx * 0.34, cy: cy - ry * 0.38, r: rx * sparkle * 0.48 },
  ];
}
/** 閉眼：向下微彎的弧線（眨眼）。 */
const closedEye = (cx, cy, r, w = 0.0085) => ({ k: 'ink', s: 'arc', cx, cy: cy + r * 0.85, r, from: 242, to: 298, w });
/** 笑瞇瞇的眼睛：向上拱起的弧線。 */
const happyEye = (cx, cy, r, w = 0.011) => ({ k: 'ink', s: 'arc', cx, cy: cy - r * 0.55, r, from: 28, to: 152, w });

const FACES = {
  // 總管：沉穩、有禮。眼皮放鬆（平靜），眉毛細而微彎，小而含蓄的微笑。
  manager: {
    open: [
      ...pair(...openEye(0.112, 0.048, 0.05, 0.064, { lid: { y: 0.026, slope: -0.08 } })),
      ...pair({ k: 'ink', s: 'stroke', a: { x: 0.062, y: 0.132 }, b: { x: 0.165, y: 0.142 }, w: 0.0125, arch: 0.012 }),
      { k: 'ink', s: 'arc', cx: 0, cy: 0.012, r: 0.068, from: 247, to: 293, w: 0.0095 },
    ],
    closed: [
      ...pair(closedEye(0.112, 0.04, 0.056)),
      ...pair({ k: 'ink', s: 'stroke', a: { x: 0.062, y: 0.132 }, b: { x: 0.165, y: 0.142 }, w: 0.0125, arch: 0.012 }),
      { k: 'ink', s: 'arc', cx: 0, cy: 0.012, r: 0.068, from: 247, to: 293, w: 0.0095 },
    ],
  },
  // data 部門：冷靜、精準。圓眼（在眼鏡後面）、平直的眉毛、短而篤定的嘴。
  data: {
    open: [
      ...pair(...openEye(0.118, 0.045, 0.046, 0.054)),
      ...pair({ k: 'ink', s: 'stroke', a: { x: 0.07, y: 0.142 }, b: { x: 0.168, y: 0.146 }, w: 0.013, arch: 0 }),
      { k: 'ink', s: 'arc', cx: 0.004, cy: 0.032, r: 0.07, from: 254, to: 290, w: 0.0095 },
    ],
    closed: [
      ...pair(closedEye(0.118, 0.04, 0.05)),
      ...pair({ k: 'ink', s: 'stroke', a: { x: 0.07, y: 0.142 }, b: { x: 0.168, y: 0.146 }, w: 0.013, arch: 0 }),
      { k: 'ink', s: 'arc', cx: 0.004, cy: 0.032, r: 0.07, from: 254, to: 290, w: 0.0095 },
    ],
  },
  // schedule 部門：隨和、可靠。笑瞇瞇的眼睛、開口笑、臉頰紅暈。眼睛本來就是瞇著，不另外眨眼。
  schedule: {
    open: [
      ...pair(happyEye(0.118, 0.05, 0.052)),
      ...pair({ k: 'ink', s: 'stroke', a: { x: 0.064, y: 0.142 }, b: { x: 0.17, y: 0.156 }, w: 0.0125, arch: 0.014 }),
      { k: 'mouth', s: 'smile', cx: 0, cy: 0.006, r: 0.078, cut: -0.004 },
      { k: 'tongue', s: 'ellipse', cx: 0.004, cy: -0.058, rx: 0.038, ry: 0.024, clip: { cx: 0, cy: 0.006, r: 0.078 } },
      ...pair({ k: 'blush', s: 'ellipse', cx: 0.2, cy: -0.024, rx: 0.042, ry: 0.024 }),
    ],
    closed: null,
  },
  // design 部門：有想法、講究細節。一邊眉毛挑起，嘴角斜斜一笑。
  design: {
    open: [
      ...pair(...openEye(0.116, 0.044, 0.054, 0.07, { lid: { y: 0.05, slope: 0.12 } })),
      { k: 'ink', s: 'stroke', a: { x: -0.062, y: 0.13 }, b: { x: -0.168, y: 0.142 }, w: 0.0125, arch: 0.006 },
      { k: 'ink', s: 'stroke', a: { x: 0.06, y: 0.148 }, b: { x: 0.17, y: 0.19 }, w: 0.0125, arch: 0.02 },
      { k: 'ink', s: 'arc', cx: 0.034, cy: 0.022, r: 0.074, from: 252, to: 306, w: 0.0095 },
    ],
    closed: [
      ...pair(closedEye(0.116, 0.038, 0.056)),
      { k: 'ink', s: 'stroke', a: { x: -0.062, y: 0.13 }, b: { x: -0.168, y: 0.142 }, w: 0.0125, arch: 0.006 },
      { k: 'ink', s: 'stroke', a: { x: 0.06, y: 0.148 }, b: { x: 0.17, y: 0.19 }, w: 0.0125, arch: 0.02 },
      { k: 'ink', s: 'arc', cx: 0.034, cy: 0.022, r: 0.074, from: 252, to: 306, w: 0.0095 },
    ],
  },
  // video 部門：酷、夜貓子。半垂的眼皮、淡淡的黑眼圈、壓低的眉毛、嘴角一邊上揚。
  video: {
    open: [
      ...pair(...openEye(0.116, 0.04, 0.058, 0.068, { lid: { y: 0.006, slope: -0.18 }, sparkle: 0.26 })),
      ...pair({ k: 'shade', s: 'arc', cx: 0.116, cy: 0.02, r: 0.062, from: 238, to: 302, w: 0.007 }),
      ...pair({ k: 'ink', s: 'stroke', a: { x: 0.062, y: 0.1 }, b: { x: 0.172, y: 0.094 }, w: 0.0135, arch: -0.004 }),
      { k: 'ink', s: 'stroke', a: { x: -0.045, y: -0.036 }, b: { x: 0.052, y: -0.018 }, w: 0.0085, arch: -0.008 },
    ],
    closed: [
      ...pair(closedEye(0.116, 0.034, 0.058)),
      ...pair({ k: 'shade', s: 'arc', cx: 0.116, cy: 0.02, r: 0.062, from: 238, to: 302, w: 0.007 }),
      ...pair({ k: 'ink', s: 'stroke', a: { x: 0.062, y: 0.1 }, b: { x: 0.172, y: 0.094 }, w: 0.0135, arch: -0.004 }),
      { k: 'ink', s: 'stroke', a: { x: -0.045, y: -0.036 }, b: { x: 0.052, y: -0.018 }, w: 0.0085, arch: -0.008 },
    ],
  },
  // social 部門：活潑、反應快。眨一隻眼、另一隻眼又大又亮、開口笑、臉頰紅暈。
  social: {
    open: [
      happyEye(-0.116, 0.05, 0.05, 0.012),
      ...openEye(0.116, 0.05, 0.06, 0.078, { sparkle: 0.36 }),
      { k: 'ink', s: 'stroke', a: { x: 0.16, y: 0.112 }, b: { x: 0.19, y: 0.13 }, w: 0.007, arch: 0 },
      ...pair({ k: 'ink', s: 'stroke', a: { x: 0.064, y: 0.15 }, b: { x: 0.168, y: 0.168 }, w: 0.012, arch: 0.016 }),
      { k: 'mouth', s: 'smile', cx: 0.01, cy: 0.002, r: 0.072, cut: -0.008 },
      { k: 'tongue', s: 'ellipse', cx: 0.02, cy: -0.054, rx: 0.034, ry: 0.022, clip: { cx: 0.01, cy: 0.002, r: 0.072 } },
      ...pair({ k: 'blush', s: 'ellipse', cx: 0.2, cy: -0.02, rx: 0.04, ry: 0.024 }),
    ],
    closed: [
      ...pair(closedEye(0.116, 0.042, 0.056)),
      ...pair({ k: 'ink', s: 'stroke', a: { x: 0.064, y: 0.15 }, b: { x: 0.168, y: 0.168 }, w: 0.012, arch: 0.016 }),
      { k: 'mouth', s: 'smile', cx: 0.01, cy: 0.002, r: 0.072, cut: -0.008 },
      { k: 'tongue', s: 'ellipse', cx: 0.02, cy: -0.054, rx: 0.034, ry: 0.022, clip: { cx: 0.01, cy: 0.002, r: 0.072 } },
      ...pair({ k: 'blush', s: 'ellipse', cx: 0.2, cy: -0.02, rx: 0.04, ry: 0.024 }),
    ],
  },
};

/** 工作人員的五官（頭的半徑約 0.2 m，比例比球族小）。 */
function staffFace({ eyeY = -0.004, eyeX = 0.066, smile = 0.034, browLift = 0, nose = true, open = true }) {
  const eyes = open
    ? pair(...openEye(eyeX, eyeY, 0.02, 0.027, { sparkle: 0.34 }))
    : pair(closedEye(eyeX, eyeY - 0.004, 0.024, 0.006));
  return [
    ...eyes,
    ...pair({ k: 'ink', s: 'stroke', a: { x: eyeX - 0.03, y: eyeY + 0.05 + browLift }, b: { x: eyeX + 0.03, y: eyeY + 0.054 + browLift }, w: 0.0065, arch: 0.004 }),
    ...(nose ? [{ k: 'shade', s: 'arc', cx: 0, cy: eyeY - 0.022, r: 0.012, from: 220, to: 320, w: 0.004 }] : []),
    { k: 'ink', s: 'arc', cx: 0, cy: eyeY - 0.045 + smile * 0.25, r: smile, from: 240, to: 300, w: 0.0055 },
    ...pair({ k: 'blush', s: 'ellipse', cx: eyeX + 0.03, cy: eyeY - 0.034, rx: 0.022, ry: 0.012 }),
  ];
}

// ---------- 球族角色 ----------
// tones：'department' 代表球身用 JSON 的部門色（經 mascotTones 調成有層次的皮革色）；或直接給球身色。
// body.scale：球身的長寬比（輪廓差異），radius：球身半徑。
// shoes：厚底籃球鞋配色；arms：袖子與手的顏色（limb 代表球身暗色）。

const LIMB = 'limb';

export const MASCOTS = {
  manager: {
    tones: { body: '#e6d7ba', seam: '#5b3a26', limb: '#d9c7a4', grain: 0.42, stitches: true },
    body: { radius: 0.42, scale: [0.98, 1.06, 0.98], lean: -0.04 },
    face: FACES.manager,
    arms: { sleeve: '#f3eee3', hand: '#fbf8f2', cuff: '#c9a43a', length: 0.1 },
    shoes: { upper: '#4b2c1d', toe: '#6d412a', sole: '#efe5d2', rubber: '#3a281e', lace: '#e8dcc3', collar: '#e8dcc3', upperHeight: 0.12 },
    outfit: {
      vest: '#6b1f2f', vestEdge: '#55172a', shirt: '#f4efe4', bow: '#c9a43a', bowKnot: '#a8862c', button: '#c9a43a', pocket: '#f4efe4',
    },
    prop: { kind: 'tablet', case: '#3a2a22', screen: '#22303a', trim: '#b08d3c', hand: LEFT },
  },
  data: {
    tones: 'department',
    body: { radius: 0.4, scale: [1, 1, 1], lean: -0.1 },
    face: FACES.data,
    arms: { sleeve: LIMB, hand: LIMB, length: 0.1 },
    shoes: { upper: '#f1eee7', toe: '#22355f', sole: '#f4ecdc', rubber: '#2b3652', lace: '#22355f', collar: '#22355f', upperHeight: 0.12 },
    outfit: { polo: '#eef0f1', poloShade: '#dfe3e6', collar: '#22355f', button: '#f8f8f6' },
    head: { glasses: '#1d1a18', band: '#2b2d33', cup: '#3a3d45', cushion: '#1b1c20', mic: '#2b2d33', micTip: '#5a5d66' },
    prop: { kind: 'chartTablet', case: '#2c3440', screen: '#132440', bars: ['#7fb2ff', '#f2b84b', '#6fd3a8'], hand: LEFT },
  },
  schedule: {
    tones: 'department',
    body: { radius: 0.43, scale: [1.05, 0.97, 1.03], lean: -0.1 },
    face: FACES.schedule,
    arms: { sleeve: '#cdbb9c', hand: LIMB, cuff: '#b9a585', length: 0.095 },
    shoes: { upper: '#5d6968', toe: '#efe5d1', sole: '#f4ecdc', rubber: '#3b2c25', lace: '#efe5d1', collar: '#efe5d1', upperHeight: 0.12 },
    outfit: { cardigan: '#cdbb9c', rib: '#b6a283', toggle: '#8a5a36', cord: '#3c4746', watch: '#c9ccd1', watchFace: '#fbfaf6' },
    head: { pencil: '#f2c14e', eraser: '#e98a9a', ferrule: '#c0c4c8', wood: '#e8c99a', lead: '#3a3a3a' },
    prop: { kind: 'clipboard', board: '#a8794e', clip: '#c0c4c8', paper: '#fbf8f1', grid: '#c9d3d2', hand: LEFT },
  },
  design: {
    tones: 'department',
    body: { radius: 0.41, scale: [1, 1.02, 1], lean: -0.12 },
    face: FACES.design,
    arms: { sleeve: LIMB, hand: LIMB, length: 0.1 },
    shoes: { upper: '#c38f2d', toe: '#efe5d1', sole: '#f4ecdc', rubber: '#4a3424', lace: '#efe5d1', collar: '#efe5d1', upperHeight: 0.12 },
    outfit: { apron: '#e8dcc4', apronShade: '#d6c8ab', tie: '#c4b494', splats: ['#e0545f', '#f0b545', '#3f7fd9'], pocket: '#d8cbb0' },
    head: { beret: '#2e2a31', beretRim: '#25222a' },
    prop: { kind: 'palette', wood: '#c99a63', dabs: ['#e0545f', '#f0b545', '#3f7fd9', '#f7f3ea'], brush: '#d9ae78', ferrule: '#c0c4c8', hand: LEFT },
  },
  video: {
    tones: 'department',
    body: { radius: 0.42, scale: [1, 0.98, 1], lean: -0.08 },
    face: FACES.video,
    arms: { sleeve: '#302e35', hand: LIMB, cuff: '#26242a', length: 0.1 },
    shoes: { upper: '#1d1c21', toe: '#2c2b31', sole: '#e9e3d7', rubber: '#8f2323', lace: '#e9e3d7', collar: '#8f2323', upperHeight: 0.165 },
    outfit: { hoodie: '#302e35', hoodieShade: '#27252b', hoodInner: '#46434b', string: '#ddd6c8', phones: '#1b1a1e', phoneCup: '#28272c' },
    prop: { kind: 'clapper', board: '#e9e5dc', stripe: '#3a3740', sticks: '#1f1f24', stickStripe: '#f2efe8', hand: LEFT },
  },
  social: {
    tones: 'department',
    body: { radius: 0.4, scale: [1, 1, 1], lean: -0.14 },
    face: FACES.social,
    arms: { sleeve: LIMB, hand: LIMB, length: 0.1 },
    shoes: { upper: '#fbf3f4', toe: '#e7a2ba', sole: '#fff6ef', rubber: '#c24e79', lace: '#e7a2ba', collar: '#e7a2ba', upperHeight: 0.12, soleHeight: 0.085 },
    outfit: { scarf: '#e1a52c', scarfShade: '#c98f1f' },
    head: { horn: '#5e1d3a', hornTip: '#7f2a50', band: '#2a1f24' },
    prop: { kind: 'selfie', phone: '#fbe6ed', screen: '#1d2530', stick: '#c9ccd1', grip: '#2a2a2e', heart: '#ff5f7e', hand: RIGHT },
  },
};

// ---------- schedule 部門工作人員（成年 Q 版人形） ----------
// 三人的膚色、髮型、體型、穿著都不同；共同點是部門色的識別證掛繩。不顯示名字（JSON 沒有工作人員資料）。

export const STAFF_BODY = {
  headRadius: 0.2,
  hipY: 0.62,
  thigh: 0.27,
  shin: 0.26,
  upperArm: 0.19,
  forearm: 0.16,
  shoulderX: 0.185,
  shoulderY: 0.9,
  neckY: 0.95,
  headY: 1.14,
};

export const STAFF = {
  'staff-a': {
    // 坐在座位 1：短髮、方框眼鏡、灰色開襟毛衣，看螢幕打字
    skin: '#c79469',
    hair: { style: 'short', color: '#1f1a17' },
    glasses: '#2b2523',
    shirt: '#f2f0ea',
    top: { kind: 'cardigan', color: '#8a8e96', shade: '#777b83' },
    trousers: '#343740',
    shoes: '#5a3a28',
    build: { width: 1.04, height: 1 },
    face: { open: staffFace({ smile: 0.03 }), closed: staffFace({ smile: 0.03, open: false }) },
  },
  'staff-b': {
    // 坐在座位 3：長髮綁馬尾、淺藍襯衫、單耳耳麥，用滑鼠、核對紙本
    skin: '#f0cdb0',
    hair: { style: 'ponytail', color: '#4a2f22' },
    headset: { band: '#2b2d33', cup: '#3a3d45', mic: '#2b2d33' },
    shirt: '#a9c5e2',
    top: { kind: 'shirt', color: '#a9c5e2', shade: '#97b4d2' },
    trousers: '#c7b796',
    shoes: '#f0ede6',
    build: { width: 0.94, height: 0.97 },
    face: { open: staffFace({ smile: 0.036, browLift: 0.004 }), closed: staffFace({ smile: 0.036, browLift: 0.004, open: false }) },
  },
  'staff-c': {
    // 站在印表機旁：捲髮、白襯衫捲起袖子、橄欖綠長褲，整理文件、釘上賽程板
    skin: '#6c4530',
    hair: { style: 'curly', color: '#171315' },
    shirt: '#f6f4ee',
    top: { kind: 'rolled', color: '#f6f4ee', shade: '#e2ded4' },
    trousers: '#5c6650',
    shoes: '#2b2a2f',
    build: { width: 1.1, height: 1.03 },
    face: { open: staffFace({ smile: 0.04, eyeX: 0.068 }), closed: staffFace({ smile: 0.04, eyeX: 0.068, open: false }) },
  },
};

export const STAFF_COMMON = { card: '#fbf8f1', cardStripe: 'department', lanyard: 'department' };

/** 球族角色的地面基準：沿用球球的腳長，球身底部高度固定。 */
export const MASCOT_BASE = { bottom: 0.19, ballRadius: BALL_RADIUS };

/** 角色鍵 → 'mascot' 或 'staff'。 */
export function castKind(role) {
  if (role in MASCOTS) return 'mascot';
  if (role in STAFF) return 'staff';
  throw new Error(`沒有這個角色：${role}`);
}

// ---------- 姿勢通道 ----------
// 動作以「通道」描述：數值是骨架的絕對角度（弧度）或位移，動作檔（castAnimator.js）每格寫入，模型（castModel.js）讀取。
// 手臂角度：x 負值把手往前、往上抬；z 正值把手往 +x 方向擺（對左手是往外，對右手是往內）。
export const CHANNELS = [
  // 球族
  'lift', 'sy', 'sxz', 'lean', 'roll', 'yaw', 'legR', 'legL', 'aux', 'fx',
  // 兩者共用的手臂
  'armRx', 'armRy', 'armRz', 'armLx', 'armLy', 'armLz',
  // 工作人員
  'hipY', 'spineX', 'spineY', 'spineZ', 'headX', 'headY', 'headZ', 'foreR', 'foreL',
  'thighRx', 'thighRz', 'shinR', 'thighLx', 'thighLz', 'shinL',
  // 動作強度（0–1），由動作檔的程序化細節使用，不直接對應骨架
  'tap', 'nod', 'type', 'tick', 'stroke', 'mouse', 'pin', 'bob', 'wiggle',
];
export const CH = Object.fromEntries(CHANNELS.map((name, i) => [name, i]));

const MASCOT_REST = { sy: 1, sxz: 1 };
const SEATED = { hipY: 0.03, thighRx: -1.52, thighLx: -1.52, thighRz: 0.05, thighLz: -0.05, shinR: 1.62, shinL: 1.62, spineX: 0.12, headX: 0.04 };

/**
 * 每個角色的基本姿勢（綁定骨架時的姿勢，也是動作的起點）。拿道具的手在這裡決定角度，
 * 道具依這個姿勢直接擺在手上；沒有寫的通道為 0（球族的 sy、sxz 為 1）。
 */
export const BASE_POSES = {
  manager: { ...MASCOT_REST, lean: -0.04, armLx: -0.95, armLy: 0.25, armLz: -0.45, armRx: -0.08, armRz: 0.05 },
  data: { ...MASCOT_REST, lean: -0.1, armLx: -1.05, armLy: 0.2, armLz: -0.45, armRx: -0.08, armRz: 0.05 },
  schedule: { ...MASCOT_REST, lean: -0.1, armLx: -1.0, armLy: 0.2, armLz: -0.45, armRx: -0.08, armRz: 0.05 },
  design: { ...MASCOT_REST, lean: -0.12, armLx: -0.55, armLy: 0, armLz: 0.15, armRx: -0.75, armRz: 0.1 },
  video: { ...MASCOT_REST, lean: -0.08, armLx: -0.6, armLy: 0, armLz: 0.28, armRx: -0.08, armRz: 0.05 },
  social: { ...MASCOT_REST, lean: -0.14, armRx: -0.9, armRy: -0.2, armRz: 0.25, armLx: -0.08, armLz: -0.05 },
  'staff-a': { ...SEATED, armRx: -0.62, armRz: 0.16, foreR: -1.05, armLx: -0.62, armLz: -0.16, foreL: -1.05 },
  // 手肘比 4A 稍微抬高（前臂從桌緣上方經過，不插進桌板）
  'staff-b': { ...SEATED, armRx: -0.65, armRz: 0.06, foreR: -1.3, armLx: -0.72, armLz: -0.18, foreL: -1.2 },
  'staff-c': { armRx: -0.06, armRz: -0.06, foreR: -0.2, armLx: -0.5, armLz: -0.2, foreL: -1.15, headX: 0.04 },
};

/** 基本姿勢轉成通道陣列。 */
export function basePose(role) {
  const out = new Float32Array(CHANNELS.length);
  for (const [name, value] of Object.entries(BASE_POSES[role])) out[CH[name]] = value;
  return out;
}
