// 球球（B 版街頭籃球吉祥物）的尺寸、配色與五官位置。
// 只放外觀設定；模型組裝在 ballModel.js，球面貼圖在 ballTexture.js，動作在 ballAnimator.js。
//
// 座標：單位公尺，y 向上；球球正面朝 +z，腳底在 y = 0。

/** 球身半徑；碰撞半徑沿用 layout.js 的 CHARACTER_RADIUS（0.45 m）。 */
export const BALL_RADIUS = 0.42;

export const BODY = {
  radius: BALL_RADIUS,
  /** 站立時球心高度（鞋底到球心）。 */
  centerY: 0.61,
  widthSegments: 40,
  heightSegments: 28,
};

export const PALETTE = {
  body: '#e8772a',
  bodyGrainLight: '#f08a3a',
  bodyGrainDark: '#d9681f',
  seam: '#4a2618',
  ink: '#2a1710', // 眼睛、眉毛、嘴巴
  sparkle: '#fff8ee',
  headband: '#7d1f36',
  /** 頭帶羅紋凹處與收邊的深色。 */
  headbandRib: '#5e1528',
  limb: '#e06f24',
  shoeUpper: '#241b18',
  shoeCream: '#efe5d1',
  shoeSole: '#f4ecdc',
  shoeRubber: '#3b2c25',
  shadow: '#28180e',
};

/**
 * 五官中心在球面上的方向：正面略高於球心。
 * 五官形狀以「臉部平面」座標描述：x 向右（觀看者的右方）、y 向上，單位公尺，原點在 FACE 方向的球面點。
 */
export const FACE = {
  latitude: 0, // 度
  eyes: {
    offsetX: 0.118,
    y: 0.045,
    rx: 0.06,
    ry: 0.076,
    /** 上眼瞼往鼻側壓低，眼神有自信但不兇。 */
    lidY: 0.04,
    lidSlope: 0.2,
    sparkle: { x: -0.019, y: 0.024, r: 0.019 },
    sparkleSmall: { x: 0.02, y: -0.028, r: 0.009 },
  },
  brows: {
    inner: { x: 0.058, y: 0.14 },
    outer: { x: 0.172, y: 0.163 },
    halfWidth: 0.019,
    /** 眉毛中段微微上拱。 */
    arch: 0.01,
  },
  smile: {
    cx: 0.012,
    cy: 0,
    radius: 0.095,
    fromDeg: 240,
    toDeg: 302,
    halfWidth: 0.011,
  },
};

/**
 * 球線：球面上的圓（大圓或小圓），以「圓心方向」與「角半徑」描述。
 * 兩條互相垂直的大圓都往後傾，讓臉部正好落在一整片球皮中間，球線不會切過五官。
 */
const TILT = 38; // 度
const rad = (deg) => (deg * Math.PI) / 180;
export const SEAMS = {
  halfWidth: 0.012,
  circles: [
    // 下巴下方往後上揚的大圓（從正面看像一道托住笑臉的弧線）
    { normal: [0, Math.cos(rad(TILT)), Math.sin(rad(TILT))], radiusDeg: 90 },
    // 額頭上方往後下降的大圓（前段大多藏在頭帶後面）
    { normal: [0, -Math.sin(rad(TILT)), Math.cos(rad(TILT))], radiusDeg: 90 },
    // 兩側弧線：以左右偏後的方向為中心
    { normal: [1, 0, -0.42], radiusDeg: 50 },
    { normal: [-1, 0, -0.42], radiusDeg: 50 },
  ],
};

/**
 * 頭帶：貼著球面的運動布質頭帶，前高後低（前面在額頭、後面往下繞）。
 * 緯度相對頭帶自己的軸線；軸線頂端往後倒 tiltDeg，所以正面緯度 = 緯度 + tiltDeg，背面 = 緯度 − tiltDeg。
 * 厚度只有 1 cm：太厚的話，等角鏡頭從上往下看會越過球頂看到頭帶背面，像一圈游泳圈。
 */
export const HEADBAND = {
  fromLatitude: 22,
  toLatitude: 36,
  thickness: 0.01,
  tiltDeg: 8,
  radialSegments: 48,
  /** 布料直向羅紋的條數（畫在頭帶貼圖上，不增加三角形）。 */
  ribs: 96,
};

export const ARM = {
  /** 手臂根部在球面上的位置（相對球心）。 */
  shoulder: { x: 0.25, y: -0.2, z: 0.14 },
  radius: 0.066,
  length: 0.08,
  handRadius: 0.08,
  /** 手掌中心相對肩膀的位置（向外、向下、略向前）。 */
  hand: { x: 0.05, y: -0.08, z: 0.07 },
  /** 拇指讓手看起來像握拳的手套。 */
  thumb: { x: -0.035, y: 0.035, z: 0.05, r: 0.034 },
};

export const LEG = {
  hipX: 0.125,
  hipY: 0.23,
  radius: 0.062,
};

export const SHOE = {
  width: 0.18,
  length: 0.28,
  soleHeight: 0.06,
  upperHeight: 0.12,
  /** 鞋子中心相對腳的前後偏移（鞋頭往前）。 */
  forward: 0.035,
};

/** 外觀檢查用的上限：任何姿勢下，水平方向都不應明顯超出碰撞半徑。 */
export const LIMITS = {
  collisionRadius: 0.45,
  horizontalTolerance: 0.01,
  height: { min: 1.0, max: 1.1 },
  maxMeshes: 8,
  maxTriangles: 8000,
};
