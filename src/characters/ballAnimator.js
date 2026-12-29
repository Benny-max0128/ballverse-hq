// 球球動作：待機呼吸、走路像運球一樣彈跳、落地壓扁、停下回彈、眨眼。
// 純計算產生「姿勢」，再由 applyPose 套到模型上；每格重複使用同一個姿勢物件，不產生暫時物件。
import { ARM, BODY, LEG, SHOE } from './ballDesign.js';

export const MOTION = {
  walkSpeed: 3.2, // m/s，使用者確認
  breathPeriod: 2.4, // 秒
  breathAmount: 0.025,
  hopsPerSecondAtFullSpeed: 3.05,
  hopsPerSecondMin: 1.6,
  hopHeight: 0.12, // m
  contactShare: 0.16, // 每次彈跳中貼地壓扁的時間比例
  landSquash: 0.14, // 落地時高度縮成 86%
  airStretch: 0.045,
  legSwing: 0.5, // rad
  armSwing: 0.4,
  lean: 0.1,
  /** 站著時身體微微後仰、抬頭看鏡頭：臉更清楚，頭帶看起來也不像帽緣。 */
  idleLean: -0.12,
  settle: { amount: 0.15, period: 0.31, damping: 8.6 }, // 停下回彈：0.35 秒內穩定
  blink: { duration: 0.12, minGap: 3, maxGap: 6 },
};

/** 停止時的回彈：彈簧式衰減的高度縮放偏移（0 表示原狀）。 */
export function settleOffset(t, { amount, period, damping } = MOTION.settle) {
  return -amount * Math.exp(-damping * t) * Math.cos((2 * Math.PI * t) / period);
}

/** 一次彈跳中的進度 p（0–1）→ 離地高度與縮放。 */
export function hopShape(p, height, { reduced = false } = {}) {
  const c = MOTION.contactShare;
  if (p < c) {
    const squash = reduced ? 0 : Math.sin((Math.PI * p) / c);
    return { lift: 0, sy: 1 - MOTION.landSquash * squash, sxz: 1 + MOTION.landSquash * 0.5 * squash };
  }
  const q = (p - c) / (1 - c);
  const stretch = reduced ? 0 : Math.sin(Math.PI * q);
  return { lift: height * 4 * q * (1 - q), sy: 1 + MOTION.airStretch * stretch, sxz: 1 - MOTION.airStretch * 0.45 * stretch };
}

export function createPose() {
  return {
    lift: 0,
    sy: 1,
    sxz: 1,
    lean: MOTION.idleLean,
    legs: [0, 0],
    arms: [0, 0],
    blink: false,
    shadowScale: 1,
    shadowOpacity: 1,
  };
}

/**
 * 腳往前後擺 angle 弧度時，鞋底最低點比站立時低多少（m）。
 * 用來抬高身體，讓擺動的鞋子不會插進地板。
 */
export function footDrop(angle) {
  const h = LEG.hipY;
  const zMin = SHOE.forward - SHOE.length / 2;
  const zMax = SHOE.forward + SHOE.length / 2;
  const s = Math.sin(angle);
  // 鞋底一點 (y = −h, z) 繞髖部轉動後的高度是 −h·cos − z·sin，取最低的一點
  return Math.max(0, h * Math.cos(angle) - h + Math.max(zMax * s, zMin * s));
}

/** 每秒彈跳次數隨速度增加，慢走時也維持可辨識的節奏。 */
export function hopsPerSecond(speed) {
  const k = Math.max(0, Math.min(1, speed / MOTION.walkSpeed));
  return MOTION.hopsPerSecondMin + (MOTION.hopsPerSecondAtFullSpeed - MOTION.hopsPerSecondMin) * k;
}

/** 可重現的眨眼間隔（不使用 Math.random，測試結果固定）。 */
function nextGap(seed) {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  const r = x - Math.floor(x);
  return MOTION.blink.minGap + (MOTION.blink.maxGap - MOTION.blink.minGap) * r;
}

/**
 * @param {{ reducedMotion?: boolean }} [options]
 */
export function createBallAnimator({ reducedMotion = false } = {}) {
  const pose = createPose();
  const state = {
    mode: 'idle', // idle | walk | settle
    time: 0,
    hop: 0, // 累計彈跳次數（小數部分是目前這次的進度）
    settleTime: 0,
    blinkAt: nextGap(1),
    blinkCount: 1,
    reducedMotion,
  };

  function decay(value, dt, rate) {
    return value * Math.exp(-rate * dt);
  }

  /**
   * @param {number} dt 秒，呼叫端應限制在 0.1 秒以內
   * @param {{ speed: number, rest?: number }} input 目前水平速度（m/s）；rest 0–1：待機太久時
   *   逐漸停止呼吸、擺手與眨眼（1 = 完全靜止，畫面可以停止重畫）
   */
  function update(dt, { speed, rest = 0 }) {
    const reduced = state.reducedMotion;
    state.time += dt;
    const moving = speed > 0.05;
    if (moving) state.mode = 'walk';
    else if (state.mode === 'walk') {
      state.mode = 'settle';
      state.settleTime = 0;
    }

    if (state.mode === 'walk') {
      const k = Math.min(1, speed / MOTION.walkSpeed);
      state.hop += dt * hopsPerSecond(speed);
      const n = Math.floor(state.hop);
      const p = state.hop - n;
      const shape = hopShape(p, MOTION.hopHeight * (reduced ? 0.3 : 0.45 + 0.55 * k), { reduced });
      pose.sy = shape.sy;
      pose.sxz = shape.sxz;
      // 腳只在騰空時擺動，落地瞬間回到正下方；每次彈跳換另一隻腳在前
      const c = MOTION.contactShare;
      const q = p < c ? 0 : (p - c) / (1 - c);
      const swing = Math.sin(Math.PI * q) * (n % 2 === 0 ? 1 : -1);
      pose.legs[0] = MOTION.legSwing * (0.4 + 0.6 * k) * swing;
      pose.legs[1] = -pose.legs[0];
      pose.arms[0] = -MOTION.armSwing * (0.4 + 0.6 * k) * swing;
      pose.arms[1] = -pose.arms[0];
      pose.lift = Math.max(shape.lift, footDrop(pose.legs[0]), footDrop(pose.legs[1]));
      pose.lean = MOTION.lean * k;
    } else {
      // 停下：先落地，再壓扁回彈；手腳回到原位
      pose.legs[0] = decay(pose.legs[0], dt, 22);
      pose.legs[1] = decay(pose.legs[1], dt, 22);
      // 腳還沒收回前維持足夠高度，鞋子不插進地板
      pose.lift = Math.max(decay(pose.lift, dt, 30), footDrop(pose.legs[0]), footDrop(pose.legs[1]));
      pose.lean = MOTION.idleLean + (pose.lean - MOTION.idleLean) * Math.exp(-10 * dt);
      let sy = 1;
      // 在空中停下時先落地，才開始壓扁回彈
      if (state.mode === 'settle' && pose.lift < 0.01) {
        state.settleTime += dt;
        if (!reduced) sy += settleOffset(state.settleTime);
        if (state.settleTime > 0.6) state.mode = 'idle';
      }
      const live = 1 - Math.min(1, Math.max(0, rest));
      const breath = reduced ? 0 : live * MOTION.breathAmount * Math.sin((2 * Math.PI * state.time) / MOTION.breathPeriod);
      pose.sy = sy + breath;
      pose.sxz = 1 - (sy - 1) * 0.5 - breath * 0.5;
      const sway = reduced ? 0 : live * 0.06 * Math.sin((2 * Math.PI * state.time) / MOTION.breathPeriod);
      const ease = Math.exp(-14 * dt);
      pose.arms[0] = sway + (pose.arms[0] - sway) * ease;
      pose.arms[1] = sway + (pose.arms[1] - sway) * ease;
    }

    if (rest > 0 && !moving) {
      // 準備靜止：張開眼睛，下次眨眼往後延
      pose.blink = false;
      state.blinkAt = Math.max(state.blinkAt, state.time + 1);
    } else if (state.time >= state.blinkAt) {
      pose.blink = state.time < state.blinkAt + MOTION.blink.duration;
      if (!pose.blink) {
        state.blinkCount += 1;
        state.blinkAt = state.time + nextGap(state.blinkCount);
      }
    }

    const air = Math.min(1, pose.lift / MOTION.hopHeight);
    pose.shadowScale = 1 - 0.3 * air;
    pose.shadowOpacity = 1 - 0.45 * air;
    return pose;
  }

  return {
    pose,
    state,
    update,
    setReducedMotion(value) {
      state.reducedMotion = value;
    },
  };
}

/** 把姿勢套到模型上。 */
export function applyPose(model, pose) {
  model.bounce.position.y = pose.lift;
  model.bodyBase.scale.set(pose.sxz, pose.sy, pose.sxz);
  model.bodyTilt.rotation.x = pose.lean;
  const R = BODY.radius;
  const bottom = model.bodyBase.position.y;
  model.arms.forEach((pivot, index) => {
    const side = index === 0 ? -1 : 1;
    // 肩膀貼著被壓扁或拉長的球面
    pivot.position.set(side * ARM.shoulder.x * (1 + (pose.sxz - 1) * 0.5), bottom + (R + ARM.shoulder.y) * pose.sy, ARM.shoulder.z);
    pivot.rotation.x = pose.arms[index];
  });
  model.legs[0].rotation.x = pose.legs[0];
  model.legs[1].rotation.x = pose.legs[1];
  model.setBlink(pose.blink);
  model.blob.scale.setScalar(pose.shadowScale);
  model.blob.material.opacity = pose.shadowOpacity;
}

/** 固定姿勢（美術驗收截圖與測試用）。 */
export function staticPose(name, { reduced = false } = {}) {
  const pose = createPose();
  pose.lean = MOTION.idleLean;
  if (name === 'idle') return pose;
  if (name === 'inhale') {
    pose.sy = 1 + MOTION.breathAmount;
    pose.sxz = 1 - MOTION.breathAmount * 0.5;
    return pose;
  }
  if (name === 'air') {
    Object.assign(pose, hopShape(0.58, MOTION.hopHeight, { reduced }));
    pose.legs[0] = MOTION.legSwing;
    pose.legs[1] = -MOTION.legSwing;
    pose.arms[0] = -MOTION.armSwing;
    pose.arms[1] = MOTION.armSwing;
    pose.lean = MOTION.lean;
    pose.shadowScale = 0.72;
    pose.shadowOpacity = 0.6;
    return pose;
  }
  if (name === 'land') {
    Object.assign(pose, hopShape(MOTION.contactShare / 2, MOTION.hopHeight, { reduced }));
    pose.lean = MOTION.lean;
    return pose;
  }
  if (name === 'rebound') {
    // 停下後約 0.15 秒：回彈越過原狀
    pose.sy = 1 + settleOffset(0.15);
    pose.sxz = 1 - (pose.sy - 1) * 0.5;
    return pose;
  }
  throw new Error(`沒有這個姿勢：${name}`);
}
