// 第 4 階段角色動作：每位角色的待機＋工作循環、呼吸、眨眼、揮手。
// 純計算產生「姿勢通道」（castDesign.js 的 CHANNELS），再由模型的 applyPose 套到骨架上。
// 每格重複使用同一個姿勢陣列，不產生暫時物件；不使用 Math.random，相同時間得到相同姿勢。
import { basePose, CH, CHANNELS, MASCOTS, RIGHT } from './castDesign.js';

const N = CHANNELS.length;
const TAU = Math.PI * 2;
const smoothstep = (t) => t * t * (3 - 2 * t);
/** 只取正半波的脈衝（點、敲、拍）。 */
const pulse = (t, hz) => Math.max(0, Math.sin(TAU * hz * t));

/**
 * 動作循環：period 秒；keys 是 [時間, 覆寫的通道]，沒寫的通道回到基本姿勢；
 * 相鄰兩個關鍵姿勢之間用 smoothstep 緩入緩出，最後一個關鍵姿勢接回第一個。
 * detail(pose, t)：依「動作強度」通道加上細節（敲平板、打字、點頭…）。
 */
const CLIPS = {
  // 總管：看平板、點兩下、抬頭、攤手示意，最後微微點頭致意
  manager: {
    period: 10,
    keys: [
      [0, {}],
      [1.2, { lean: 0.06, armRx: -0.8, armRz: 0.4 }],
      [1.6, { lean: 0.06, armRx: -0.8, armRz: 0.4, tap: 1 }],
      [3.6, { lean: 0.06, armRx: -0.8, armRz: 0.4, tap: 1 }],
      [4.2, { lean: -0.06 }],
      [5.3, { lean: -0.08, roll: -0.06, yaw: -0.12, armRx: -0.5, armRz: -1.05 }],
      [6.7, { lean: -0.08, roll: -0.06, yaw: -0.12, armRx: -0.5, armRz: -1.05 }],
      [7.5, {}],
      [8.1, { lean: 0.24 }],
      [8.9, {}],
    ],
    detail(p, t) {
      p[CH.armRx] -= 0.16 * p[CH.tap] * pulse(t, 2.6);
      p[CH.lean] += 0.015 * p[CH.tap] * pulse(t, 2.6);
    },
  },
  // data 部門：點平板、抬頭看記分板（頭稍微轉向）、點點頭，再回到平板
  data: {
    period: 9,
    keys: [
      [0, {}],
      [0.9, { lean: 0.06, armRx: -0.82, armRz: 0.42 }],
      [1.3, { lean: 0.06, armRx: -0.82, armRz: 0.42, tap: 1 }],
      [3.2, { lean: 0.06, armRx: -0.82, armRz: 0.42, tap: 1 }],
      [3.9, { lean: -0.24, yaw: 0.28 }],
      [4.8, { lean: -0.24, yaw: 0.28, nod: 1 }],
      [5.9, { lean: -0.24, yaw: 0.28, nod: 0 }],
      [6.6, { lean: 0.06, armRx: -0.82, armRz: 0.42, tap: 1 }],
      [8.3, { lean: 0.06, armRx: -0.82, armRz: 0.42, tap: 1 }],
    ],
    detail(p, t) {
      p[CH.armRx] -= 0.16 * p[CH.tap] * pulse(t, 3.2);
      p[CH.lean] += 0.09 * p[CH.nod] * Math.sin(TAU * 1.8 * t);
    },
  },
  // schedule 部門：在月曆上打勾、抬頭指向賽程表、開心地彈兩下
  schedule: {
    period: 9,
    keys: [
      [0, {}],
      [0.9, { lean: 0.08, armRx: -0.85, armRz: 0.4 }],
      [1.3, { lean: 0.08, armRx: -0.85, armRz: 0.4, tick: 1 }],
      [3.3, { lean: 0.08, armRx: -0.85, armRz: 0.4, tick: 1 }],
      [4.0, { lean: -0.16, yaw: -0.32, roll: -0.05, armRx: -0.5, armRz: -1.1 }],
      [5.1, { lean: -0.16, yaw: -0.32, roll: -0.05, armRx: -0.5, armRz: -1.1 }],
      [5.8, { armRx: -0.35, armRz: -0.2, bob: 1 }],
      [7.2, { bob: 0 }],
    ],
    detail(p, t) {
      p[CH.armRz] += 0.14 * p[CH.tick] * Math.sin(TAU * 2.2 * t);
      p[CH.armRx] -= 0.1 * p[CH.tick] * Math.abs(Math.sin(TAU * 2.2 * t));
      hop(p, t, p[CH.bob], 2.4);
    },
  },
  // design 部門：對畫架揮筆、退後一點歪頭打量、滿意地點頭
  design: {
    period: 10,
    keys: [
      [0, {}],
      [0.8, { lean: 0.06, armRx: -0.72, armRz: -0.4 }],
      [1.2, { lean: 0.06, armRx: -0.72, armRz: -0.4, stroke: 1 }],
      [4.2, { lean: 0.06, armRx: -0.72, armRz: -0.4, stroke: 1 }],
      [4.9, { lean: -0.16, roll: 0.17, armRx: -0.45 }],
      [6.6, { lean: -0.16, roll: 0.17, armRx: -0.45 }],
      [7.2, { nod: 1 }],
      [8.3, { nod: 0 }],
    ],
    detail(p, t) {
      p[CH.armRz] += 0.38 * p[CH.stroke] * Math.sin(TAU * 1.1 * t);
      p[CH.armRx] += 0.2 * p[CH.stroke] * Math.cos(TAU * 1.1 * t);
      p[CH.roll] += 0.03 * p[CH.stroke] * Math.sin(TAU * 1.1 * t);
      p[CH.lean] += 0.09 * p[CH.nod] * Math.sin(TAU * 1.6 * t);
    },
  },
  // video 部門：舉起場記板拍一下、跟著節奏點頭、伸個懶腰（夜貓子）
  video: {
    period: 9,
    keys: [
      [0, {}],
      [0.8, { armLx: -0.85, armLz: 0.8, aux: -0.75, lean: -0.1, roll: 0.05 }],
      [1.35, { armLx: -0.85, armLz: 0.8, aux: -0.75, lean: -0.1, roll: 0.05 }],
      [1.5, { armLx: -0.85, armLz: 0.8, aux: 0, lift: 0.02, lean: -0.06, roll: 0.05 }],
      [2.1, { armLx: -0.7, armLz: 0.5 }],
      [2.7, { bob: 0 }],
      [3.1, { bob: 1 }],
      [5.9, { bob: 1 }],
      [6.3, { bob: 0 }],
      [6.9, { lean: -0.18, roll: 0.06, sy: 1.06, sxz: 0.97, armRx: -0.2, armRz: -1.2, armLz: 0.75 }],
      [7.8, { lean: -0.18, roll: 0.06, sy: 1.06, sxz: 0.97, armRx: -0.2, armRz: -1.2, armLz: 0.75 }],
      [8.5, {}],
    ],
    detail(p, t) {
      const b = p[CH.bob];
      p[CH.sy] += 0.035 * b * Math.sin(TAU * 2 * t);
      p[CH.sxz] -= 0.017 * b * Math.sin(TAU * 2 * t);
      p[CH.lean] += 0.09 * b * Math.sin(TAU * 2 * t + 1);
      p[CH.armRz] -= 0.25 * b * pulse(t, 2);
    },
  },
  // social 部門：舉起自拍棒擺姿勢（愛心彈出）、低頭滑手機、開心地跳
  social: {
    period: 9,
    keys: [
      [0, {}],
      [0.9, { lean: -0.22, roll: 0.1, armRx: -1.15, armRy: -0.3, armRz: 0.05 }],
      [1.6, { lean: -0.22, roll: 0.1, armRx: -1.15, armRy: -0.3, armRz: 0.05 }],
      [1.85, { lean: -0.22, roll: 0.12, armRx: -1.15, armRy: -0.3, armRz: 0.05, fx: 1, lift: 0.04, armLx: -0.9, armLz: 0.7 }],
      [2.9, { lean: -0.22, roll: 0.1, armRx: -1.15, armRy: -0.3, armRz: 0.05, fx: 1, armLx: -0.9, armLz: 0.7 }],
      [3.3, { lean: -0.2, roll: 0.1, armRx: -1.15, armRy: -0.3, armRz: 0.05 }],
      [4.0, { lean: 0.1, armRx: -1.05, armRz: 0.35, armLx: -0.75, armLz: -0.4 }],
      [4.4, { lean: 0.1, armRx: -1.05, armRz: 0.35, armLx: -0.75, armLz: -0.4, wiggle: 1 }],
      [5.6, { lean: 0.1, armRx: -1.05, armRz: 0.35, armLx: -0.75, armLz: -0.4, wiggle: 1 }],
      [6.1, { bob: 1, armLx: -0.4, armLz: 0.3 }],
      [7.4, { bob: 0 }],
    ],
    detail(p, t) {
      p[CH.armLx] -= 0.1 * p[CH.wiggle] * pulse(t, 3.4);
      hop(p, t, p[CH.bob], 2.6);
    },
  },
  // 工作人員 A（坐著）：打字、抬頭看螢幕、推一下眼鏡、繼續打字
  'staff-a': {
    period: 10,
    keys: [
      [0, { type: 1 }],
      [4.0, { type: 1 }],
      [4.6, { headX: -0.1, spineX: 0.06 }],
      [5.4, { headX: -0.04, spineX: 0.08, armRx: -1.05, armRz: 0.3, foreR: -2.2 }],
      [6.0, { headX: -0.04, spineX: 0.08, armRx: -1.05, armRz: 0.3, foreR: -2.2 }],
      [6.7, { type: 1 }],
    ],
    detail(p, t) {
      const k = p[CH.type];
      p[CH.foreR] -= 0.14 * k * pulse(t, 5.3);
      p[CH.foreL] -= 0.14 * k * pulse(t + 0.09, 4.7);
      p[CH.armRz] += 0.05 * k * Math.sin(TAU * 0.4 * t);
      p[CH.headY] += 0.04 * k * Math.sin(TAU * 0.3 * t);
    },
  },
  // 工作人員 B（坐著）：用滑鼠、拿起文件核對、放下、繼續用滑鼠
  'staff-b': {
    period: 11,
    keys: [
      [0, { mouse: 1 }],
      [3.6, { mouse: 1 }],
      [4.3, { armLx: -1.2, armLz: -0.22, foreL: -1.55, headX: 0.16, spineX: 0.06 }],
      [6.9, { armLx: -1.2, armLz: -0.22, foreL: -1.55, headX: 0.2, headY: 0.08, spineX: 0.06 }],
      [7.6, {}],
      [8.1, { mouse: 1 }],
    ],
    detail(p, t) {
      const k = p[CH.mouse];
      // 頻率取循環長度（11 秒）的整數倍，循環接回開頭時不會跳一下
      p[CH.armRz] += 0.13 * k * Math.sin((TAU * 10 * t) / 11);
      p[CH.foreR] += 0.1 * k * Math.cos((TAU * 10 * t) / 11);
      p[CH.headY] -= 0.05 * k * Math.sin((TAU * 5 * t) / 11);
    },
  },
  // 工作人員 C（站著）：從印表機拿紙、低頭整理、轉身釘到賽程板、轉回來
  'staff-c': {
    period: 10,
    keys: [
      [0, {}],
      [0.8, { spineX: 0.2, headX: 0.12, armRx: -1.15, armRz: 0.05, foreR: -0.35 }],
      [1.6, { spineX: 0.2, headX: 0.12, armRx: -1.15, armRz: 0.05, foreR: -0.35 }],
      [2.4, { spineX: 0.06, headX: 0.2, armRx: -0.6, armRz: 0.28, foreR: -1.25 }],
      [3.8, { spineX: 0.06, headX: 0.2, armRx: -0.6, armRz: 0.28, foreR: -1.25 }],
      [4.6, { spineY: -0.9, headY: -0.35, armRx: -1.65, armRz: -0.1, foreR: -0.45 }],
      [5.1, { spineY: -0.9, headY: -0.35, armRx: -1.65, armRz: -0.1, foreR: -0.45, pin: 1 }],
      [6.4, { spineY: -0.9, headY: -0.35, armRx: -1.65, armRz: -0.1, foreR: -0.45, pin: 1 }],
      [7.0, { spineY: -0.9, headY: -0.3, armRx: -0.4 }],
      [7.9, {}],
    ],
    detail(p, t) {
      p[CH.foreR] -= 0.12 * p[CH.pin] * pulse(t, 2);
    },
  },
};

/** 開心地原地彈跳（球族）：離地、落地壓扁。 */
function hop(p, t, amount, hz) {
  if (amount <= 0) return;
  const s = Math.sin(TAU * hz * t);
  p[CH.lift] += 0.045 * amount * Math.max(0, s);
  const squash = Math.max(0, -s);
  p[CH.sy] -= 0.08 * amount * squash;
  p[CH.sxz] += 0.04 * amount * squash;
}

/** 預先算好每個關鍵姿勢的完整通道值。 */
function compile(role) {
  const clip = CLIPS[role];
  const base = basePose(role);
  const keys = clip.keys.map(([time, over]) => {
    const pose = base.slice();
    for (const [name, value] of Object.entries(over)) {
      if (!(name in CH)) throw new Error(`${role} 的動作用到不存在的通道：${name}`);
      pose[CH[name]] = value;
    }
    return { time, pose };
  });
  if (keys[0].time !== 0) throw new Error(`${role} 的動作要從 0 秒開始`);
  keys.push({ time: clip.period, pose: keys[0].pose });
  return { period: clip.period, keys, base, detail: clip.detail };
}

const COMPILED = Object.fromEntries(Object.keys(CLIPS).map((role) => [role, compile(role)]));

/** 揮手：用沒拿東西的手（social 部門右手拿著自拍棒，改用左手）。 */
const WAVE = { duration: 2.2, hz: 2.6 };
/** 工作人員揮手的手臂角度（弧度）：中心、來回幅度、前臂彎曲 */
export const STAFF_WAVE = { center: 2.4, amplitude: 0.75, forearm: -0.3 };
function waveArm(role) {
  return role in MASCOTS && MASCOTS[role].prop.hand === RIGHT && MASCOTS[role].prop.kind === 'selfie' ? 'L' : 'R';
}

export const MOTION = {
  breath: { period: 2.6, amount: 0.022 },
  staffBreath: { period: 3.2, amount: 0.012 },
  blink: { duration: 0.12, minGap: 3, maxGap: 6 },
  /** 聊天時：停下工作動作回到基本姿勢，身體輕輕上下像在說話。 */
  talk: { blend: 0.3, hz: 2.2, amount: 0.018, lean: 0.025 },
};

function nextGap(seed) {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  return MOTION.blink.minGap + (MOTION.blink.maxGap - MOTION.blink.minGap) * (x - Math.floor(x));
}

/** 取樣動作循環（不含呼吸、眨眼、揮手）：寫入 out 並回傳。測試與預覽共用。 */
export function sampleClip(role, time, out = new Float32Array(N)) {
  const c = COMPILED[role];
  const t = ((time % c.period) + c.period) % c.period;
  let i = 0;
  while (i < c.keys.length - 2 && t >= c.keys[i + 1].time) i += 1;
  const a = c.keys[i];
  const b = c.keys[i + 1];
  const s = smoothstep((t - a.time) / (b.time - a.time));
  for (let k = 0; k < N; k += 1) out[k] = a.pose[k] + (b.pose[k] - a.pose[k]) * s;
  c.detail(out, t);
  return out;
}

export function clipPeriod(role) {
  return COMPILED[role].period;
}

/**
 * @param {string} role
 * @param {{ reducedMotion?: boolean, phase?: number, seed?: number }} [options]
 *   phase：動作循環的起始秒數（讓同一間房的角色不同步）
 */
export function createCastAnimator(role, { reducedMotion = false, phase = 0, seed = 1 } = {}) {
  if (!(role in COMPILED)) throw new Error(`沒有這個角色的動作：${role}`);
  const c = COMPILED[role];
  const pose = c.base.slice();
  const mascot = role in MASCOTS;
  const arm = waveArm(role);
  const state = {
    time: phase,
    reducedMotion,
    blink: false,
    blinkAt: nextGap(seed),
    blinkCount: seed,
    waveTime: -1,
    talking: false,
    /** 0 = 工作動作、1 = 聊天姿勢；切換時 0.3 秒內平順過渡。 */
    talk: 0,
  };

  function applyWave(t) {
    const env = Math.min(1, t / 0.35, (WAVE.duration - t) / 0.45);
    const w = smoothstep(Math.max(0, env));
    const swing = state.reducedMotion ? 0 : 0.35 * Math.sin(TAU * WAVE.hz * t);
    const side = arm === 'R' ? -1 : 1;
    const x = arm === 'R' ? CH.armRx : CH.armLx;
    const z = arm === 'R' ? CH.armRz : CH.armLz;
    const y = arm === 'R' ? CH.armRy : CH.armLy;
    // 球族的手臂是貼在球身下半部的短手套：往外、往上擺到約 60°，再高會陷進球身
    const targetX = -0.25;
    // 工作人員：手臂在「略高於水平」與「垂直」之間大幅來回（約 95°–180°，中心 137°、±43°；再低會碰到站在旁邊的球球），手肘伸直讓手的弧度更大，
    // 手機畫面上才看得出是在揮手（原本 ±32°、手肘彎，擺動只有約 16 px，容易被看成在打字）
    const targetZ = mascot ? side * 1.05 + side * 0.85 * swing : side * STAFF_WAVE.center + side * STAFF_WAVE.amplitude * (swing / 0.35);
    pose[x] += (targetX - pose[x]) * w;
    pose[y] += (0 - pose[y]) * w;
    pose[z] += (targetZ - pose[z]) * w;
    if (!mascot) {
      const f = arm === 'R' ? CH.foreR : CH.foreL;
      pose[f] += (STAFF_WAVE.forearm - pose[f]) * w;
    } else {
      pose[CH.roll] += -side * 0.06 * w;
    }
  }

  /**
   * @param {number} dt 秒（呼叫端限制在 0.1 秒以內）
   * @param {{ rest?: number }} [input] rest 0–1：待機太久時逐漸回到基本姿勢，1 = 完全靜止（畫面可以停止重畫）
   */
  function update(dt, { rest = 0 } = {}) {
    state.time += dt;
    const t = state.time;
    state.talk = state.reducedMotion
      ? Number(state.talking)
      : Math.min(1, Math.max(0, state.talk + (state.talking ? dt : -dt) / MOTION.talk.blend));
    if (state.reducedMotion) {
      for (let k = 0; k < N; k += 1) pose[k] = c.base[k];
    } else {
      sampleClip(role, t, pose);
      if (state.talk > 0) {
        const w = smoothstep(state.talk);
        for (let k = 0; k < N; k += 1) pose[k] += (c.base[k] - pose[k]) * w;
        if (mascot) {
          const s = Math.sin(TAU * MOTION.talk.hz * t);
          pose[CH.sy] += MOTION.talk.amount * w * Math.abs(s);
          pose[CH.lean] += MOTION.talk.lean * w * s;
        }
      }
      // 呼吸
      if (mascot) {
        const b = MOTION.breath.amount * Math.sin((TAU * t) / MOTION.breath.period);
        pose[CH.sy] += b;
        pose[CH.sxz] -= b * 0.5;
      } else {
        pose[CH.spineX] += MOTION.staffBreath.amount * Math.sin((TAU * t) / MOTION.staffBreath.period);
      }
    }
    if (state.waveTime >= 0) {
      state.waveTime += dt;
      if (state.waveTime >= WAVE.duration) state.waveTime = -1;
      else applyWave(state.waveTime);
    }
    const live = 1 - Math.min(1, Math.max(0, rest));
    if (live < 1) for (let k = 0; k < N; k += 1) pose[k] = c.base[k] + (pose[k] - c.base[k]) * live;
    // 眨眼：靜止前或「減少動態效果」時張開眼睛，下次眨眼往後延
    if (rest > 0 || state.reducedMotion) {
      state.blink = false;
      state.blinkAt = Math.max(state.blinkAt, t + 1);
    } else if (t >= state.blinkAt) {
      state.blink = t < state.blinkAt + MOTION.blink.duration;
      if (!state.blink) {
        state.blinkCount += 1;
        state.blinkAt = t + nextGap(state.blinkCount);
      }
    }
    return pose;
  }

  return {
    pose,
    state,
    update,
    /** 揮手一次（球球靠近時觸發；正在揮就不重來）。 */
    wave() {
      if (state.waveTime < 0) state.waveTime = 0;
    },
    /** 取消揮手（切到「減少動態效果」時，避免揮手卡在半途）。 */
    stopWave() {
      state.waveTime = -1;
    },
    /** 聊天中：停下工作動作、回到基本姿勢並輕輕上下（只有球族會說話時上下）。 */
    setTalking(value) {
      state.talking = Boolean(value);
    },
    get talking() {
      return state.talking;
    },
    get waving() {
      return state.waveTime >= 0;
    },
    setReducedMotion(value) {
      state.reducedMotion = Boolean(value);
      if (state.reducedMotion) state.waveTime = -1;
    },
  };
}

/** 動作與模型的橋接：套姿勢並同步眨眼。 */
export function applyCastPose(model, animator) {
  model.applyPose(animator.pose);
  model.setBlink(animator.state.blink);
}

export { CLIPS };
