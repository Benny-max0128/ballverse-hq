// 原創背景音樂（5B）：籃球辦公室 Lo-Fi Jazz／Chill Hop。86 BPM、24 小節（約 67 秒）無縫循環，
// 段落 A（8 小節）→ B（8）→ 留白（4）→ A'（4，最後一小節轉回開頭）。和弦、旋律、節奏型全部是自己寫的固定資料，
// 不重現任何既有歌曲。整首只有一條時間軸（同一主題不中斷）；換區時只改各聲部的音量，約 1.5 秒交叉淡化。
// 這裡只有資料與純邏輯（可在 Node 測試）；實際發聲在 synth.js，接線在 engine.js。

export const MUSIC = {
  bpm: 86,
  beatsPerBar: 4,
  bars: 24,
  beatsPerLoop: 96,
  /** 搖擺：第 2、4 個十六分音符往後延（拍） */
  swing: 0.06,
  lookahead: 0.45, // 秒：往前排多遠的音符
  interval: 120, // ms：排程器多久檢查一次
  crossfade: 1.5, // 秒：換區交叉淡化
  /** 音樂內部總音量（再乘上使用者的音樂音量）；依量測校準，讓預設 25% 時音樂明顯在提示音之下 */
  level: 1.7,
};

export const loopSeconds = () => (MUSIC.beatsPerLoop * 60) / MUSIC.bpm;

export const SECTIONS = [
  { name: 'A', from: 0, to: 8 },
  { name: 'B', from: 8, to: 16 },
  { name: 'break', from: 16, to: 20 },
  { name: 'A2', from: 20, to: 24 },
];

export function sectionOf(bar) {
  const b = ((bar % MUSIC.bars) + MUSIC.bars) % MUSIC.bars;
  return SECTIONS.find((s) => b >= s.from && b < s.to).name;
}

const chord = (bar, root, tones, name, at = 0, len = 4) => ({ beat: bar * 4 + at, len, root, tones, name });

/** 和弦（F 大調為主的爵士進行）：beat 為循環內的絕對拍、len 為長度（拍）、root 為低音、tones 為電鋼琴的無根音配置 */
export const CHORDS = [
  // A
  chord(0, 41, [57, 60, 64, 67], 'Fmaj9'),
  chord(1, 45, [55, 59, 60, 64], 'Am9'),
  chord(2, 38, [53, 57, 60, 64], 'Dm9'),
  chord(3, 43, [53, 57, 59, 64], 'G13'),
  chord(4, 46, [57, 60, 62, 65], 'Bbmaj9'),
  chord(5, 45, [55, 60, 64, 67], 'Am7'),
  chord(6, 43, [53, 57, 58, 62], 'Gm9'),
  chord(7, 36, [53, 58, 62, 67], 'C7sus4'),
  // B
  chord(8, 38, [53, 57, 60, 64], 'Dm9'),
  chord(9, 46, [57, 60, 62, 65], 'Bbmaj9'),
  chord(10, 45, [53, 57, 60, 64], 'F/A'),
  chord(11, 43, [53, 58, 62, 65], 'Gm7'),
  chord(12, 39, [55, 58, 62, 65], 'Ebmaj9'),
  chord(13, 38, [54, 57, 60, 63], 'D7b9'),
  chord(14, 43, [53, 57, 58, 62], 'Gm9'),
  chord(15, 36, [52, 55, 58, 62], 'C9'),
  // 留白
  chord(16, 46, [57, 60, 62, 65], 'Bbmaj9'),
  chord(17, 45, [55, 59, 60, 64], 'Am9'),
  chord(18, 43, [53, 57, 58, 62], 'Gm9'),
  chord(19, 36, [53, 58, 62, 67], 'C7sus4'),
  // A'（最後一小節 G13 → C9，轉回第 1 小節的 Fmaj9）
  chord(20, 41, [57, 60, 64, 67], 'Fmaj9'),
  chord(21, 45, [55, 59, 60, 64], 'Am9'),
  chord(22, 38, [53, 57, 60, 64], 'Dm9'),
  chord(23, 43, [53, 57, 59, 64], 'G13', 0, 2),
  chord(23, 36, [52, 55, 58, 62], 'C9', 2, 2),
];

/** 旋律：[起拍（循環內絕對拍）, MIDI, 長度（拍）]。句子之間刻意留空；留白段只有兩個長音。 */
export const MELODY = [
  // A
  [0.5, 72, 0.5], [1, 76, 1], [2.5, 74, 0.5], [3, 72, 1.5],
  [5, 69, 0.5], [5.5, 67, 0.5], [6, 64, 1.5],
  [9.5, 69, 0.5], [10, 72, 0.5], [10.5, 74, 0.5], [11, 77, 1],
  [12.5, 76, 0.5], [13, 74, 2.5],
  [16.5, 74, 0.5], [17, 72, 0.5], [17.5, 69, 1], [19, 72, 0.5],
  [20, 76, 1.5], [21.5, 74, 0.5], [22, 72, 1.5],
  [25, 70, 0.5], [25.5, 69, 0.5], [26, 67, 1], [27, 69, 0.5],
  [28, 72, 2], [30.5, 67, 0.5], [31, 70, 0.75],
  // B
  [32, 77, 0.5], [32.5, 76, 0.5], [33, 74, 0.5], [33.5, 72, 0.5], [34, 74, 1.5], [35.75, 69, 0.25],
  [36, 72, 0.5], [36.5, 74, 1], [38, 77, 0.5], [38.5, 81, 1.5],
  [40.5, 79, 0.5], [41, 77, 0.5], [41.5, 76, 1], [43, 72, 0.5],
  [44, 74, 2], [46.5, 70, 0.5], [47, 69, 0.5],
  [48, 70, 0.5], [48.5, 74, 0.5], [49, 79, 1.5], [51, 77, 0.5],
  [52, 78, 1], [53, 75, 0.5], [53.5, 74, 0.5], [54, 72, 1], [55, 69, 0.5],
  [56.5, 70, 0.5], [57, 74, 0.5], [57.5, 77, 1], [59, 74, 0.5],
  [60, 76, 1.5], [62, 72, 0.5], [62.5, 70, 0.5], [63, 67, 0.75],
  // 留白
  [65, 69, 2.5], [73, 70, 2],
  // A'
  [80.5, 72, 0.5], [81, 76, 1], [82.5, 74, 0.5], [83, 72, 1.5],
  [85, 69, 0.5], [85.5, 67, 0.5], [86, 64, 1.5],
  [89.5, 69, 0.5], [90, 72, 0.5], [90.5, 74, 0.5], [91, 77, 1.5],
  [93, 74, 0.5], [93.5, 76, 0.5], [94, 70, 1], [95, 67, 0.75],
];

/** 聲部 → 樂器（synth.js 的 INSTRUMENTS） */
export const PARTS = {
  ep: 'ep', piano: 'piano', pad: 'pad', lead: 'lead', bass: 'bass', bassStreet: 'bass',
  arp: 'arp', pluck: 'pluck', bell: 'bell', mallet: 'mallet', wood: 'wood',
  kick: 'kick', boom: 'boom', snare: 'snare', clap: 'clap', brush: 'brush', hat: 'hat', hat16: 'hat', shaker: 'shaker', crackle: 'crackle',
};
export const PART_NAMES = Object.keys(PARTS);

/** 不搖擺的聲部（數據部的電子節奏要規律、Hip-Hop 十六分音符踏鈸也直拍） */
const STRAIGHT = new Set(['arp', 'hat16']);

/**
 * 區域風格：各聲部的音量（0–1）。同一條時間軸，只是誰大聲、誰安靜。
 * 大廳溫暖／老闆室沉穩爵士鋼琴／數據部規律電子節奏／賽程部木質打擊／設計部夢幻／影片部 Hip-Hop 鼓／社群部俏皮／球場街頭律動。
 */
export const STYLES = {
  lobby: { ep: 1, bass: 1, lead: 0.9, kick: 0.9, snare: 0.8, hat: 0.8, pad: 0.8, crackle: 1 },
  boss: { piano: 1, ep: 0.2, bass: 0.95, lead: 0.5, kick: 0.45, brush: 1, hat: 0.3, pad: 0.35 },
  data: { ep: 0.75, bass: 1, lead: 0.6, kick: 1, snare: 0.6, hat16: 1, arp: 1 },
  schedule: { ep: 0.85, bass: 1, lead: 0.75, kick: 0.7, snare: 0.35, wood: 1, mallet: 0.9, shaker: 0.9 },
  design: { ep: 0.8, bass: 0.8, lead: 0.7, kick: 0.45, snare: 0.4, hat: 0.5, pad: 1, bell: 1 },
  video: { ep: 0.8, bass: 1.05, lead: 0.7, boom: 1, clap: 1, snare: 0.25, hat16: 0.9 },
  social: { ep: 0.8, bass: 0.95, lead: 0.85, kick: 0.9, snare: 0.7, hat: 0.8, pluck: 1 },
  court: { ep: 0.6, bassStreet: 1, lead: 0.7, boom: 1, clap: 0.9, hat16: 0.8, hat: 0.3 },
};
/** 各風格的整體音量微調（依量測，讓換區時響度接近，不會忽大忽小） */
export const STYLE_TRIM = { lobby: 1, boss: 1.12, data: 1.05, schedule: 1.05, design: 1.23, video: 0.84, social: 1.07, court: 1 };

/** 區域（{ kind, id }）→ 風格名稱。房間以固定 ID 配對（老闆室與五部門）；球場一種；大廳、走廊、前院用大廳的溫暖風格。 */
export function styleFor(zone) {
  if (!zone) return 'lobby';
  if (zone.kind === 'room' && Object.hasOwn(STYLES, zone.id)) return zone.id;
  if (zone.kind === 'court') return 'court';
  return 'lobby';
}

export function levelOf(style, part) {
  const s = STYLES[style] ?? STYLES.lobby;
  return (s[part] ?? 0) * (STYLE_TRIM[style] ?? 1);
}

// 固定種子的亂數（力度的微小變化），每次結果相同
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** 一個循環的所有事件：{ beat, part, midi | midis, dur（拍）, gain }，依起拍排序。 */
export function loopEvents() {
  const events = [];
  const rand = rng(86);
  const push = (part, beat, props) => {
    const swung = !STRAIGHT.has(part) && Math.abs(((beat * 4) % 2) - 1) < 1e-6 ? beat + MUSIC.swing : beat;
    events.push({ beat: swung, part, ...props, gain: props.gain * (0.94 + rand() * 0.12) });
  };
  const at = (list, base, len, fn) => list.filter(([x]) => x < len - 1e-9).forEach((item) => fn(base + item[0], ...item.slice(1)));

  CHORDS.forEach((c, i) => {
    const sec = sectionOf(Math.floor(c.beat / 4));
    const next = CHORDS[(i + 1) % CHORDS.length];
    const brk = sec === 'break';
    // 電鋼琴伴奏
    const comp = brk ? [[0, c.len - 0.2, 0.7]] : sec === 'B' ? [[0, 0.9, 1], [1.5, 0.45, 0.8], [2.5, 1.3, 0.9]] : [[0, 1.6, 1], [2.75, 1, 0.75]];
    at(comp, c.beat, c.len, (b, d, g) => push('ep', b, { midis: c.tones, dur: d, gain: 0.05 * g }));
    // 鋼琴（老闆室）：較沉穩的切分伴奏，加上低一個八度的根音
    const piano = brk ? [[0, c.len - 0.1, 0.8]] : sec === 'B' ? [[0, 0.9, 1], [1.5, 0.5, 0.75], [3, 0.8, 0.85]] : [[0, 1.8, 1], [2.5, 1.2, 0.8]];
    at(piano, c.beat, c.len, (b, d, g) => push('piano', b, { midis: [c.root + 12, ...c.tones], dur: d, gain: 0.05 * g }));
    // 墊音
    push('pad', c.beat, { midis: c.tones, dur: c.len, gain: brk ? 0.026 : 0.02 });
    // 貝斯
    const approach = next.root - 1;
    const bass = brk ? [[0, c.root, c.len - 0.1, 0.85]] : [[0, c.root, 1.4, 1], [2, c.root + 7, 0.9, 0.8], [3.5, approach, 0.45, 0.6]];
    at(bass, c.beat, c.len, (b, m, d, g) => push('bass', b, { midi: m, dur: d, gain: 0.2 * g }));
    const street = brk
      ? [[0, c.root, 1.5, 0.9], [2.5, c.root + 7, 0.4, 0.7]]
      : [[0, c.root, 0.45, 1], [0.75, c.root + 12, 0.2, 0.7], [1.5, c.root, 0.4, 0.85], [2.5, c.root + 7, 0.4, 0.8], [3.25, c.root + 10, 0.2, 0.65], [3.5, c.root, 0.4, 0.8]];
    at(street, c.beat, c.len, (b, m, d, g) => push('bassStreet', b, { midi: m, dur: d, gain: 0.2 * g }));
    // 各房間的特色聲部（用和弦音，高八度）
    const up = c.tones.map((m) => m + 12);
    if (!brk) {
      for (let k = 0; k < c.len * 4; k += 1) push('arp', c.beat + k / 4, { midi: up[k % 4] + (k % 8 >= 4 ? 12 : 0), dur: 0.2, gain: 0.022 * (k % 4 === 0 ? 1 : 0.7) });
      at([[0.5, 0], [1, 2], [1.75, 1], [2.5, 3], [3.25, 2]], c.beat, c.len, (b, k) => push('pluck', b, { midi: up[k], dur: 0.25, gain: 0.05 }));
    } else {
      for (let k = 0; k < c.len * 2; k += 1) push('arp', c.beat + k / 2, { midi: up[k % 4], dur: 0.3, gain: 0.014 });
    }
    at(brk ? [[0, 0], [2, 2]] : [[0, 0], [1.5, 2], [3, 3]], c.beat, c.len, (b, k) => push('bell', b, { midi: up[k] + 12, dur: 1, gain: 0.03 }));
    const malletOrder = [0, 1, 2, 3, 2, 1, 0, 2];
    if (!brk) for (let k = 0; k < c.len * 2; k += 1) push('mallet', c.beat + k / 2, { midi: up[malletOrder[k % 8]], dur: 0.4, gain: 0.042 * (k % 2 === 0 ? 1 : 0.7) });
    else at([[0, 0], [2, 2]], c.beat, c.len, (b, k) => push('mallet', b, { midi: up[k], dur: 0.6, gain: 0.035 }));
  });

  // 旋律
  for (const [beat, midi, dur] of MELODY) push('lead', beat, { midi, dur, gain: 0.1 });

  // 鼓與打擊（以小節為單位）
  for (let bar = 0; bar < MUSIC.bars; bar += 1) {
    const b0 = bar * 4;
    const sec = sectionOf(bar);
    const brk = sec === 'break';
    const odd = bar % 2 === 1;
    const fill = bar === 15 || bar === 23;
    const notes = (part, list, gain, extra = {}) => list.forEach(([x, g = 1]) => push(part, b0 + x, { dur: extra.dur ?? 0.1, gain: gain * g }));
    if (!brk) {
      notes('kick', [[0], [2.5], ...(odd ? [[1.75, 0.7]] : [])], 0.4);
      notes('boom', [[0], [0.75, 0.8], [2.5], ...(bar % 4 === 3 ? [[3.5, 0.7]] : [])], 0.5, { dur: 0.6 });
      notes('snare', [[1], [3], ...(fill ? [[3.25, 0.45], [3.5, 0.6], [3.75, 0.8]] : [])], 0.13);
      notes('clap', [[1], [3]], 0.15);
      notes('brush', [[0, 0.6], [0.5, 0.4], [1, 1], [1.5, 0.4], [2, 0.6], [2.5, 0.4], [3, 1], [3.5, 0.4]], 0.05, { dur: 0.3 });
      notes('hat', [[0], [0.5, 0.55], [1], [1.5, 0.55], [2], [2.5, 0.55], [3], [3.5, 0.55], ...(odd ? [[3.75, 0.4]] : [])], 0.035, { dur: 0.05 });
      notes('hat16', Array.from({ length: 16 }, (_, k) => [k / 4, [1, 0.35, 0.6, 0.35][k % 4]]), 0.03, { dur: 0.05 });
      notes('shaker', Array.from({ length: 16 }, (_, k) => [k / 4, [0.5, 1, 0.6, 1][k % 4]]), 0.024);
      notes('wood', odd ? [[0.5], [1.5, 0.7], [2.25, 0.8], [3, 0.7]] : [[0.5], [1.75, 0.7], [2.5], [3.25, 0.7]], 0.05);
    } else {
      // 留白：大部分鼓停下，只剩輕輕的時間感；最後一小節小鼓帶回來
      notes('hat', [[1, 0.5], [3, 0.5]], 0.035, { dur: 0.05 });
      notes('hat16', [[0, 0.5], [1, 0.5], [2, 0.5], [3, 0.5]], 0.03, { dur: 0.05 });
      notes('brush', [[0, 0.5], [2, 0.5]], 0.05, { dur: 0.4 });
      notes('shaker', [[0.5, 0.5], [1.5, 0.5], [2.5, 0.5], [3.5, 0.5]], 0.024);
      notes('wood', [[0.5, 0.6], [2.5, 0.6]], 0.05);
      notes('boom', [[0, 0.7]], 0.5, { dur: 0.6 });
      if (bar === 19) {
        notes('snare', [[3, 0.6]], 0.13);
        notes('clap', [[3, 0.6]], 0.15);
      }
    }
    // 黑膠劈啪聲：每小節幾下、位置固定
    for (let k = 0; k < 5; k += 1) push('crackle', b0 + rand() * 4, { dur: 0.01, gain: 0.006 + rand() * 0.012 });
  }
  // 木塊的音高：高低兩種輪流
  let w = 0;
  for (const e of events) if (e.part === 'wood') e.midi = w++ % 2 === 0 ? 84 : 79;
  return events.sort((a, b) => a.beat - b.beat || a.part.localeCompare(b.part));
}

/**
 * 混音（純邏輯）：每個聲部一個音量，換區時從「目前音量」線性淡到新風格的音量。
 * 快速連續換區時，從當下的中間值重新開始淡化，不會跳音量。
 */
export function createMixer(style = 'lobby', t = 0) {
  const fades = new Map();
  let current = Object.hasOwn(STYLES, style) ? style : 'lobby';
  for (const part of PART_NAMES) {
    const v = levelOf(current, part);
    fades.set(part, { from: v, to: v, t0: t, t1: t });
  }
  const level = (part, time) => {
    const f = fades.get(part);
    if (!f) return 0;
    if (time >= f.t1) return f.to;
    if (time <= f.t0) return f.from;
    return f.from + ((f.to - f.from) * (time - f.t0)) / (f.t1 - f.t0);
  };
  return {
    get style() {
      return current;
    },
    level,
    target: (part) => fades.get(part)?.to ?? 0,
    /** 在 time 時這個聲部有沒有聲音（正在淡出的也算） */
    audible: (part, time) => level(part, time) > 0.001 || (fades.get(part)?.to ?? 0) > 0.001,
    /** @returns {{ part: string, from: number, to: number, t0: number, t1: number }[]} 有變化的聲部 */
    fadeTo(style, time, duration = MUSIC.crossfade) {
      const next = Object.hasOwn(STYLES, style) ? style : 'lobby';
      current = next;
      const changes = [];
      for (const part of PART_NAMES) {
        const from = level(part, time);
        const to = levelOf(next, part);
        const f = { from, to, t0: time, t1: time + (Math.abs(to - from) > 1e-6 ? duration : 0) };
        const old = fades.get(part);
        fades.set(part, f);
        if (Math.abs(to - from) > 1e-6 || old.to !== to) changes.push({ part, ...f });
      }
      return changes;
    },
  };
}

/**
 * 音樂排程器：用 ctx.currentTime 往前排音符（lookahead），可以停止、之後從目前小節開頭繼續。
 * audible(part, when)：該聲部在那個時間有沒有聲音；沒聲音的就不排（省效能）。
 * @param {{ schedule: (note: object, when: number) => void, now: () => number, audible?: (part: string, when: number) => boolean,
 *   setTimer?: typeof setInterval, clearTimer?: typeof clearInterval }} deps
 */
export function createMusicScheduler({ schedule, now, audible = () => true, setTimer = setInterval, clearTimer = clearInterval }) {
  const events = loopEvents();
  const secondsPerBeat = 60 / MUSIC.bpm;
  let timer = null;
  let loopStart = 0; // 目前這個循環第 0 拍的時間
  let index = 0; // 下一個要排的事件
  let resumeBar = 0;
  let scheduled = 0;
  let skipped = 0;

  function pump() {
    const horizon = now() + MUSIC.lookahead;
    for (let guard = 0; guard < 800; guard += 1) {
      const event = events[index];
      const when = loopStart + event.beat * secondsPerBeat;
      if (when > horizon) break;
      if (when >= now() - 0.05) {
        if (audible(event.part, when)) {
          schedule({ ...event, instrument: PARTS[event.part], dur: event.dur * secondsPerBeat }, Math.max(when, now()));
          scheduled += 1;
        } else skipped += 1;
      }
      index += 1;
      if (index >= events.length) {
        index = 0;
        loopStart += MUSIC.beatsPerLoop * secondsPerBeat;
      }
    }
  }

  return {
    get running() {
      return timer !== null;
    },
    get scheduled() {
      return scheduled;
    },
    get skipped() {
      return skipped;
    },
    /** 目前在循環中的第幾拍（除錯、測試用） */
    beatAt(time) {
      return (((time - loopStart) / secondsPerBeat) % MUSIC.beatsPerLoop + MUSIC.beatsPerLoop) % MUSIC.beatsPerLoop;
    },
    start() {
      if (timer !== null) return;
      const barBeat = resumeBar * MUSIC.beatsPerBar;
      loopStart = now() + 0.08 - barBeat * secondsPerBeat;
      index = events.findIndex((event) => event.beat >= barBeat);
      if (index < 0) index = 0;
      pump();
      timer = setTimer(pump, MUSIC.interval);
    },
    stop() {
      if (timer === null) return;
      clearTimer(timer);
      timer = null;
      const beat = (((now() - loopStart) / secondsPerBeat) % MUSIC.beatsPerLoop + MUSIC.beatsPerLoop) % MUSIC.beatsPerLoop;
      resumeBar = Math.floor(beat / MUSIC.beatsPerBar) % MUSIC.bars;
    },
  };
}
