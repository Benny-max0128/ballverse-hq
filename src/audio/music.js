// 原創背景音樂：16 拍（4 小節）的輕快短循環，C 大調五聲音階旋律、爵士感的和弦與簡單低音。
// 旋律與和弦都是自己寫的固定資料，不重現任何既有歌曲。音色依所在區域輕微變化。

export const MUSIC = {
  bpm: 96,
  beatsPerLoop: 16,
  lookahead: 0.45, // 秒：往前排多遠的音符
  interval: 120, // ms：排程器多久檢查一次
};

/** 每小節的和弦（MIDI 音高）：Fmaj7、Em7、Dm7、G7sus4 */
export const CHORDS = [
  { root: 41, tones: [57, 60, 64, 67] },
  { root: 40, tones: [55, 59, 62, 67] },
  { root: 38, tones: [57, 60, 65, 69] },
  { root: 43, tones: [55, 60, 62, 65] },
];

/** 旋律：[起拍, MIDI, 長度（拍）]；只用 C D E G A */
export const MELODY = [
  [0, 69, 0.5], [0.5, 72, 0.5], [1, 76, 1], [2.5, 72, 0.5], [3, 69, 1],
  [4, 67, 0.5], [4.5, 76, 0.5], [5, 74, 1], [6.5, 67, 0.5], [7, 64, 1],
  [8, 69, 0.5], [8.5, 74, 0.5], [9, 72, 1], [10.5, 69, 0.5], [11, 74, 1],
  [12, 67, 0.5], [12.5, 72, 0.5], [13, 74, 0.5], [13.5, 76, 0.5], [14, 79, 1], [15, 76, 1],
];

export const MELODY_PITCH_CLASSES = [0, 2, 4, 7, 9];

/** 區域音色：輕微變化（波形、濾波、旋律音量）。 */
export const TIMBRES = [
  { name: 'bright', lead: 'triangle', cutoff: 3600, leadGain: 1 },
  { name: 'soft', lead: 'sine', cutoff: 2600, leadGain: 1.2 },
  { name: 'warm', lead: 'triangle', cutoff: 1900, leadGain: 1.1 },
  { name: 'glass', lead: 'sine', cutoff: 4600, leadGain: 0.9 },
  { name: 'pluck', lead: 'square', cutoff: 1500, leadGain: 0.45 },
];

/** 區域（{ kind, id }）換成固定的音色編號：同一區域永遠同一音色，不寫死任何區域名稱。 */
export function timbreFor(zone) {
  if (!zone) return TIMBRES[0];
  const key = `${zone.kind}:${zone.id}`;
  let hash = 0;
  for (let i = 0; i < key.length; i += 1) hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  return TIMBRES[hash % TIMBRES.length];
}

/** 一個循環的所有音符：{ beat, midi, dur（拍）, part, gain }，依起拍排序。 */
export function loopEvents() {
  const events = [];
  for (const [beat, midi, dur] of MELODY) events.push({ beat, midi, dur, part: 'lead', gain: 0.16 });
  CHORDS.forEach((chord, bar) => {
    const base = bar * 4;
    events.push({ beat: base, midi: chord.root, dur: 1.5, part: 'bass', gain: 0.2 });
    events.push({ beat: base + 2, midi: chord.root, dur: 1.5, part: 'bass', gain: 0.16 });
    for (const midi of chord.tones) events.push({ beat: base, midi, dur: 3.6, part: 'pad', gain: 0.045 });
  });
  return events.sort((a, b) => a.beat - b.beat || a.midi - b.midi);
}

/**
 * 音樂排程器：用 ctx.currentTime 往前排音符（lookahead），可以停止、之後從目前小節開頭繼續。
 * @param {{ schedule: (note: object, when: number) => void, now: () => number,
 *   setTimer?: typeof setInterval, clearTimer?: typeof clearInterval }} deps
 */
export function createMusicScheduler({ schedule, now, setTimer = setInterval, clearTimer = clearInterval }) {
  const events = loopEvents();
  const secondsPerBeat = 60 / MUSIC.bpm;
  let timer = null;
  let loopStart = 0; // 目前這個循環第 0 拍的時間
  let index = 0; // 下一個要排的音符
  let resumeBar = 0;
  let scheduled = 0;

  function pump() {
    const horizon = now() + MUSIC.lookahead;
    for (let guard = 0; guard < 200; guard += 1) {
      const event = events[index];
      const when = loopStart + event.beat * secondsPerBeat;
      if (when > horizon) break;
      if (when >= now() - 0.05) {
        schedule({ ...event, dur: event.dur * secondsPerBeat }, Math.max(when, now()));
        scheduled += 1;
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
    start() {
      if (timer !== null) return;
      const barBeat = resumeBar * 4;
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
      resumeBar = Math.floor(beat / 4) % 4;
    },
  };
}
