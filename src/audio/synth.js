// 合成工具：把一個「聲部」或「音符」排進 Web Audio（AudioContext 或 OfflineAudioContext 都可以）。
// 每個振盪器／噪音來源都會設定開始與結束時間，結束後自動斷開，不會累積。沒有任何音檔。

export const midiToHz = (midi) => 440 * 2 ** ((midi - 69) / 12);

const noiseCache = new WeakMap();

/** 一秒的白噪音（固定種子，每次渲染結果相同）；環境不支援 AudioBuffer 時回傳 null（噪音聲部就略過）。 */
export function noiseBuffer(ctx) {
  if (noiseCache.has(ctx)) return noiseCache.get(ctx);
  let buffer = null;
  try {
    if (typeof ctx.createBuffer === 'function') {
      const rate = ctx.sampleRate || 48000;
      buffer = ctx.createBuffer(1, rate, rate);
      const data = buffer.getChannelData(0);
      let seed = 0x2f6b;
      for (let i = 0; i < data.length; i += 1) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        data[i] = seed / 2147483648 - 1;
      }
    }
  } catch {
    buffer = null;
  }
  noiseCache.set(ctx, buffer);
  return buffer;
}

/**
 * 一個音：振盪器或濾波噪音，衝擊式包絡（淡入 → 保持 → 指數衰減）。
 * @param {BaseAudioContext} ctx
 * @param {AudioNode} dest
 * @param {{ type: string, freq?: number, freqEnd?: number, start: number, attack?: number, hold?: number,
 *   release: number, peak: number, filter?: { type: BiquadFilterType, f: number, q?: number } }} spec
 */
export function tone(ctx, dest, spec) {
  const { start, peak } = spec;
  const attack = Math.max(0.001, spec.attack ?? 0.004);
  const hold = Math.max(0, spec.hold ?? 0);
  const end = start + attack + hold + spec.release;
  let source;
  if (spec.type === 'noise') {
    const buffer = noiseBuffer(ctx);
    if (!buffer || typeof ctx.createBufferSource !== 'function') return null;
    source = ctx.createBufferSource();
    source.buffer = buffer;
  } else {
    source = ctx.createOscillator();
    source.type = spec.type;
    source.frequency.setValueAtTime(spec.freq, start);
    if (spec.freqEnd) source.frequency.exponentialRampToValueAtTime(spec.freqEnd, start + attack + hold + spec.release * 0.7);
  }
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, start);
  env.gain.linearRampToValueAtTime(Math.max(0.0001, peak), start + attack);
  if (hold > 0) env.gain.setValueAtTime(Math.max(0.0001, peak), start + attack + hold);
  env.gain.exponentialRampToValueAtTime(0.0001, end);
  let filter = null;
  if (spec.filter) {
    filter = ctx.createBiquadFilter();
    filter.type = spec.filter.type;
    filter.frequency.value = spec.filter.f;
    if (spec.filter.q && filter.Q) filter.Q.value = spec.filter.q;
    source.connect(filter);
    filter.connect(env);
  } else source.connect(env);
  env.connect(dest);
  source.onended = () => {
    source.disconnect();
    filter?.disconnect();
    env.disconnect();
  };
  if (spec.type === 'noise') {
    // 從噪音的不同位置開始（依時間決定，可重現），避免每一下都一樣
    const offset = (Math.abs(start * 7.31) % 0.8) || 0;
    source.start(start, offset);
  } else source.start(start);
  source.stop(end + 0.02);
  return source;
}

/**
 * 音效配方的一個聲部。
 * @param {{ type: string, f0?: number, f1?: number, t: number, d: number, g: number, a?: number,
 *   filter?: { type: BiquadFilterType, f: number, q?: number } }} voice
 * @param {number} when 起點（ctx.currentTime 座標）
 * @param {{ rate?: number, gain?: number }} [opts] rate：音高倍率（用來讓同一音效略有變化）
 */
export function scheduleVoice(ctx, dest, voice, when, { rate = 1, gain = 1 } = {}) {
  const attack = Math.min(voice.a ?? 0.004, voice.d / 2);
  return tone(ctx, dest, {
    type: voice.type,
    freq: voice.f0 ? voice.f0 * rate : undefined,
    freqEnd: voice.f1 ? voice.f1 * rate : undefined,
    start: when + voice.t,
    attack,
    release: voice.d - attack,
    peak: voice.g * gain,
    filter: voice.filter ? { ...voice.filter, f: voice.filter.f * rate } : undefined,
  });
}

export function scheduleSfx(ctx, dest, recipe, when, opts) {
  for (const voice of recipe) scheduleVoice(ctx, dest, voice, when, opts);
}

// ---------------- 背景音樂的樂器（全部是振盪器與濾波噪音） ----------------

const each = (note, fn) => {
  for (const midi of note.midis ?? [note.midi]) fn(midiToHz(midi), midi);
};

/** 樂器：依 note.part 決定音色。note.dur 單位：秒。 */
export const INSTRUMENTS = {
  /** 電鋼琴：正弦基音＋快速衰減的泛音與「金屬片」高泛音 */
  ep(ctx, dest, note, when) {
    const g = note.gain;
    each(note, (f) => {
      tone(ctx, dest, { type: 'sine', freq: f, start: when, attack: 0.008, hold: note.dur * 0.3, release: note.dur * 0.7 + 0.35, peak: g });
      tone(ctx, dest, { type: 'sine', freq: f * 2, start: when, attack: 0.004, release: 0.45, peak: g * 0.22 });
      tone(ctx, dest, { type: 'sine', freq: f * 7.02, start: when, attack: 0.002, release: 0.09, peak: g * 0.05 });
    });
  },
  /** 原聲鋼琴感：三角波＋泛音，衰減較長，觸鍵較硬 */
  piano(ctx, dest, note, when) {
    const g = note.gain;
    each(note, (f) => {
      tone(ctx, dest, { type: 'triangle', freq: f, start: when, attack: 0.004, release: Math.min(2.4, note.dur + 0.6), peak: g, filter: { type: 'lowpass', f: 2600 } });
      tone(ctx, dest, { type: 'sine', freq: f * 2, start: when, attack: 0.003, release: 0.6, peak: g * 0.3 });
      tone(ctx, dest, { type: 'sine', freq: f * 3.01, start: when, attack: 0.002, release: 0.25, peak: g * 0.1 });
    });
  },
  /** 柔和貝斯：正弦＋低通三角波 */
  bass(ctx, dest, note, when) {
    each(note, (f) => {
      tone(ctx, dest, { type: 'sine', freq: f, start: when, attack: 0.012, hold: note.dur * 0.7, release: note.dur * 0.3 + 0.12, peak: note.gain });
      tone(ctx, dest, { type: 'triangle', freq: f, start: when, attack: 0.01, hold: note.dur * 0.4, release: 0.2, peak: note.gain * 0.35, filter: { type: 'lowpass', f: 650 } });
    });
  },
  /** 柔和墊音：兩個微微走音的三角波，慢起慢收 */
  pad(ctx, dest, note, when) {
    each(note, (f) => {
      for (const detune of [0.996, 1.004]) tone(ctx, dest, { type: 'triangle', freq: f * detune, start: when, attack: 0.5, hold: Math.max(0, note.dur - 0.5), release: 0.9, peak: note.gain, filter: { type: 'lowpass', f: 1300 } });
    });
  },
  /** 旋律：柔和三角波（低通） */
  lead(ctx, dest, note, when) {
    each(note, (f) => {
      tone(ctx, dest, { type: 'triangle', freq: f, start: when, attack: 0.02, hold: note.dur * 0.5, release: note.dur * 0.5 + 0.25, peak: note.gain, filter: { type: 'lowpass', f: 2400 } });
      tone(ctx, dest, { type: 'sine', freq: f * 2, start: when, attack: 0.02, hold: note.dur * 0.3, release: 0.3, peak: note.gain * 0.15 });
    });
  },
  /** 電子琶音：低通方波短音（數據部） */
  arp(ctx, dest, note, when) {
    each(note, (f) => tone(ctx, dest, { type: 'square', freq: f, start: when, attack: 0.003, release: 0.13, peak: note.gain, filter: { type: 'lowpass', f: 1700, q: 2 } }));
  },
  /** 俏皮撥弦：短促、音頭微微往上滑（社群部） */
  pluck(ctx, dest, note, when) {
    each(note, (f) => {
      tone(ctx, dest, { type: 'triangle', freq: f * 0.97, freqEnd: f, start: when, attack: 0.003, release: 0.2, peak: note.gain });
      tone(ctx, dest, { type: 'sine', freq: f * 2, start: when, attack: 0.002, release: 0.08, peak: note.gain * 0.3 });
    });
  },
  /** 玻璃鐘聲：非整數泛音、長尾（設計部） */
  bell(ctx, dest, note, when) {
    each(note, (f) => {
      tone(ctx, dest, { type: 'sine', freq: f, start: when, attack: 0.004, release: 1.6, peak: note.gain });
      tone(ctx, dest, { type: 'sine', freq: f * 2.76, start: when, attack: 0.002, release: 0.5, peak: note.gain * 0.25 });
    });
  },
  /** 木琴：兩個泛音、短衰減（賽程部） */
  mallet(ctx, dest, note, when) {
    each(note, (f) => {
      tone(ctx, dest, { type: 'sine', freq: f, start: when, attack: 0.002, release: 0.32, peak: note.gain });
      tone(ctx, dest, { type: 'sine', freq: f * 3.98, start: when, attack: 0.001, release: 0.05, peak: note.gain * 0.3 });
    });
  },
  /** 木魚／木塊：短正弦＋一點噪音（賽程部） */
  wood(ctx, dest, note, when) {
    each(note, (f) => tone(ctx, dest, { type: 'sine', freq: f, start: when, attack: 0.001, release: 0.06, peak: note.gain }));
    tone(ctx, dest, { type: 'noise', start: when, attack: 0.001, release: 0.012, peak: note.gain * 0.4, filter: { type: 'bandpass', f: 2600, q: 3 } });
  },
  /** Lo-Fi 大鼓：圓潤、短 */
  kick(ctx, dest, note, when) {
    tone(ctx, dest, { type: 'sine', freq: 115, freqEnd: 48, start: when, attack: 0.003, release: 0.2, peak: note.gain });
    tone(ctx, dest, { type: 'noise', start: when, attack: 0.001, release: 0.012, peak: note.gain * 0.12, filter: { type: 'lowpass', f: 1800 } });
  },
  /** Hip-Hop 大鼓：低沉、尾巴較長 */
  boom(ctx, dest, note, when) {
    tone(ctx, dest, { type: 'sine', freq: 88, freqEnd: 42, start: when, attack: 0.004, hold: 0.04, release: 0.42, peak: note.gain });
    tone(ctx, dest, { type: 'triangle', freq: 180, freqEnd: 70, start: when, attack: 0.002, release: 0.05, peak: note.gain * 0.25 });
  },
  /** 小鼓（柔和、像邊擊） */
  snare(ctx, dest, note, when) {
    tone(ctx, dest, { type: 'noise', start: when, attack: 0.002, release: 0.13, peak: note.gain, filter: { type: 'bandpass', f: 1900, q: 0.9 } });
    tone(ctx, dest, { type: 'triangle', freq: 200, freqEnd: 160, start: when, attack: 0.002, release: 0.06, peak: note.gain * 0.5 });
  },
  /** 拍手：三下很快的噪音＋尾巴 */
  clap(ctx, dest, note, when) {
    for (const [dt, g, r] of [[0, 0.8, 0.012], [0.011, 0.7, 0.012], [0.022, 1, 0.14]]) {
      tone(ctx, dest, { type: 'noise', start: when + dt, attack: 0.001, release: r, peak: note.gain * g, filter: { type: 'bandpass', f: 1250, q: 1.2 } });
    }
  },
  /** 鼓刷：柔和的「刷」 */
  brush(ctx, dest, note, when) {
    tone(ctx, dest, { type: 'noise', start: when, attack: 0.035, release: note.dur || 0.22, peak: note.gain, filter: { type: 'bandpass', f: 3200, q: 0.6 } });
  },
  /** 腳踏鈸 */
  hat(ctx, dest, note, when) {
    tone(ctx, dest, { type: 'noise', start: when, attack: 0.001, release: note.dur || 0.035, peak: note.gain, filter: { type: 'highpass', f: 7200 } });
  },
  /** 沙鈴（賽程部） */
  shaker(ctx, dest, note, when) {
    tone(ctx, dest, { type: 'noise', start: when, attack: 0.018, release: 0.05, peak: note.gain, filter: { type: 'bandpass', f: 6200, q: 1.4 } });
  },
  /** 黑膠底噪的「劈啪」聲（大廳） */
  crackle(ctx, dest, note, when) {
    tone(ctx, dest, { type: 'noise', start: when, attack: 0.001, release: 0.004, peak: note.gain, filter: { type: 'highpass', f: 2500 } });
  },
};

/** 背景音樂的一個事件：{ part, instrument?, midi | midis, dur（秒）, gain }。 */
export function scheduleNote(ctx, dest, note, when) {
  const play = INSTRUMENTS[note.instrument ?? note.part];
  if (play) play(ctx, dest, note, when);
}
