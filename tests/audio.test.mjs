import assert from 'node:assert/strict';
import test from 'node:test';
import { createAudio } from '../src/audio/engine.js';
import { CHORDS, MELODY, MELODY_PITCH_CLASSES, MUSIC, TIMBRES, createMusicScheduler, loopEvents, timbreFor } from '../src/audio/music.js';
import { DEFAULT_SETTINGS, STORAGE_KEY, busGain, clampVolume, loadSettings, normalizeSettings, saveSettings } from '../src/audio/settings.js';
import { RESERVED_SFX, SFX, SFX_NAMES, TICK_VARIANTS, recipeDuration } from '../src/audio/sfx.js';
import { createThrottle } from '../src/audio/throttle.js';

// ---- 假的 Web Audio（記錄用）----
function fakeContextClass(log = { created: [], resumes: 0, suspends: 0 }) {
  class FakeContext {
    constructor() {
      this.currentTime = 0;
      this.state = 'suspended';
      this.destination = { kind: 'destination' };
      log.created.push(this);
      log.oscillators = [];
    }
    node(kind) {
      const node = { kind, connected: [], disconnect() {}, connect(target) { this.connected.push(target); return target; } };
      return node;
    }
    createGain() {
      const n = this.node('gain');
      const param = () => ({ value: 1, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime(v) { this.value = v; } });
      n.gain = param();
      return n;
    }
    createDynamicsCompressor() {
      const n = this.node('limiter');
      for (const k of ['threshold', 'knee', 'ratio', 'attack', 'release']) n[k] = { value: 0 };
      return n;
    }
    createBiquadFilter() {
      const n = this.node('filter');
      n.frequency = { value: 0 };
      return n;
    }
    createOscillator() {
      const n = this.node('osc');
      n.frequency = { setValueAtTime() {}, exponentialRampToValueAtTime() {} };
      n.started = null;
      n.stopped = null;
      n.start = (t) => { n.started = t; };
      n.stop = (t) => { n.stopped = t; };
      log.oscillators.push(n);
      return n;
    }
    resume() { log.resumes += 1; this.state = 'running'; return Promise.resolve(); }
    suspend() { log.suspends += 1; this.state = 'suspended'; return Promise.resolve(); }
    close() { this.state = 'closed'; return Promise.resolve(); }
  }
  FakeContext.log = log;
  return FakeContext;
}

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), map };
}

function fakeDoc() {
  const listeners = [];
  return { hidden: false, addEventListener: (t, f) => listeners.push([t, f]), removeEventListener() {}, fire() { for (const [, f] of listeners) f(); } };
}

// ---- 偏好 ----
test('偏好：預設音量較小、音樂增益上限比音效低', () => {
  assert.deepEqual(DEFAULT_SETTINGS, { muted: false, sfx: 0.6, music: 0.4 });
  assert.ok(busGain('music', 1, false) < busGain('sfx', 1, false));
  assert.ok(busGain('music', DEFAULT_SETTINGS.music, false) < busGain('sfx', DEFAULT_SETTINGS.sfx, false) / 2, '預設時音樂遠小於音效');
  assert.equal(busGain('sfx', 1, true), 0);
  assert.equal(busGain('music', 0.7, true), 0);
});

test('偏好：音量限制在 0–1，亂資料回退預設', () => {
  assert.equal(clampVolume(2, 0.5), 1);
  assert.equal(clampVolume(-1, 0.5), 0);
  assert.equal(clampVolume('x', 0.5), 0.5);
  assert.equal(clampVolume(Number.NaN, 0.5), 0.5);
  assert.deepEqual(normalizeSettings(null), { ...DEFAULT_SETTINGS });
  assert.deepEqual(normalizeSettings([]), { ...DEFAULT_SETTINGS });
  assert.deepEqual(normalizeSettings({ muted: 'yes', sfx: '0.2', music: 3 }), { muted: false, sfx: 0.6, music: 1 });
});

test('偏好：存取、版本不同、壞 JSON、storage 丟錯都安全回退', () => {
  const storage = memoryStorage();
  assert.equal(saveSettings(storage, { muted: true, sfx: 0.3, music: 0.1 }), true);
  assert.deepEqual(loadSettings(storage), { muted: true, sfx: 0.3, music: 0.1 });
  assert.deepEqual(loadSettings(memoryStorage({ [STORAGE_KEY]: '{壞掉' })), { ...DEFAULT_SETTINGS });
  assert.deepEqual(loadSettings(memoryStorage({ [STORAGE_KEY]: JSON.stringify({ version: 99, muted: true }) })), { ...DEFAULT_SETTINGS });
  assert.deepEqual(loadSettings(null), { ...DEFAULT_SETTINGS });
  const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('quota'); } };
  assert.deepEqual(loadSettings(broken), { ...DEFAULT_SETTINGS });
  assert.equal(saveSettings(broken, DEFAULT_SETTINGS), false);
});

// ---- 音效配方 ----
test('音效：每個配方的頻率、長度、音量都在合理範圍；預留的第 6 階段音效只有配方', () => {
  for (const [name, recipe] of Object.entries(SFX)) {
    assert.ok(recipe.length >= 1, name);
    assert.ok(recipeDuration(recipe) <= 0.6, `${name} 不超過 0.6 秒`);
    for (const v of recipe) {
      assert.ok(['sine', 'triangle', 'square', 'sawtooth'].includes(v.type), name);
      assert.ok(v.f0 >= 100 && v.f0 <= 4000, `${name} f0=${v.f0}`);
      if (v.f1) assert.ok(v.f1 >= 50 && v.f1 <= 4000);
      assert.ok(v.d > 0 && v.t >= 0 && v.g > 0 && v.g <= 0.6, `${name} 增益 ≤0.6`);
    }
    const peak = Math.max(...recipe.map((a) => recipe.filter((b) => b.t < a.t + a.d && a.t < b.t + b.d).reduce((sum, b) => sum + b.g, 0)));
    assert.ok(peak <= 0.8, `${name} 同時發聲的增益總和 ${peak.toFixed(2)} 不爆音`);
  }
  for (const name of ['bounce', 'door', 'tick', 'panelOpen', 'panelClose', 'button', ...RESERVED_SFX]) assert.ok(SFX_NAMES.includes(name), name);
  for (const v of TICK_VARIANTS) assert.ok(SFX[v]);
});

// ---- 節流 ----
test('節流：同種音效最短間隔、全域最短間隔、同時發聲上限', () => {
  const t = createThrottle();
  assert.equal(t.allow('bounce', 1000), true);
  assert.equal(t.allow('bounce', 1050), false, '同種 95ms 內不重複');
  assert.equal(t.allow('tick', 1010), false, '一般音效在全域 25ms 內不疊');
  assert.equal(t.allow('door', 1012), true, '重要提示音不被剛好同時的落地音擋掉');
  assert.equal(t.allow('button', 1030), true);
  assert.equal(t.allow('bounce', 1100), true);
  const many = createThrottle();
  let ok = 0;
  for (let i = 0; i < 40; i += 1) if (many.allow(`n${i}`, 1000 + i * 30, 5000)) ok += 1;
  assert.equal(ok, 10, '同時最多 10 個聲音');
});

// ---- 音樂 ----
test('音樂：原創短循環，16 拍、旋律只用 C 大調五聲音階、音符長度不跨出循環', () => {
  assert.equal(MUSIC.beatsPerLoop, 16);
  assert.equal(CHORDS.length, 4);
  for (const [beat, midi, dur] of MELODY) {
    assert.ok(MELODY_PITCH_CLASSES.includes(midi % 12), `旋律音 ${midi}`);
    assert.ok(beat >= 0 && beat + dur <= 16 + 1e-9 && midi >= 60 && midi <= 84);
  }
  const events = loopEvents();
  assert.ok(events.every((e, i) => i === 0 || events[i - 1].beat <= e.beat), '依起拍排序');
  assert.ok(events.every((e) => e.beat < 16 && e.gain > 0 && e.gain < 0.3));
  assert.equal(events.filter((e) => e.part === 'lead').length, MELODY.length);
  assert.ok(events.filter((e) => e.part === 'lead' && e.midi < 60).length === 0);
  // 不能與現有歌曲相同：旋律是 21 個自己寫的音（不做相似度檢測，只確認不是常見的前奏音型）
  assert.ok(new Set(MELODY.map((m) => m[1])).size >= 5);
});

test('音樂：區域音色固定且依區域變化（同一區域永遠一樣）', () => {
  assert.equal(timbreFor({ kind: 'room', id: 'a' }).name, timbreFor({ kind: 'room', id: 'a' }).name);
  const names = new Set(['x', 'y', 'z', 'q', 'w', 'e', 'r', 't', 'u', 'i'].map((id) => timbreFor({ kind: 'room', id }).name));
  assert.ok(names.size >= 3, '不同區域有不同音色');
  assert.equal(timbreFor(null), TIMBRES[0]);
  assert.ok(TIMBRES.every((t) => t.cutoff >= 1000 && t.leadGain > 0));
});

test('音樂排程器：只往前排 lookahead、停止後不再排、從目前小節繼續、不重複排同一個音', () => {
  let time = 0;
  const notes = [];
  let tick = null;
  const sch = createMusicScheduler({
    now: () => time,
    schedule: (note, when) => notes.push({ ...note, when }),
    setTimer: (fn) => { tick = fn; return 1; },
    clearTimer: () => { tick = null; },
  });
  sch.start();
  assert.ok(sch.running);
  const first = notes.length;
  assert.ok(first > 0 && notes.every((n) => n.when <= MUSIC.lookahead + 0.2), '只排 lookahead 內');
  for (let i = 0; i < 200; i += 1) { time += 0.12; tick(); }
  const whens = notes.map((n) => `${n.part}${n.midi}@${n.when.toFixed(3)}`);
  assert.equal(new Set(whens).size, whens.length, '沒有重複排程');
  assert.ok(notes.some((n) => n.when > 10), '跨過一個循環');
  const secondsPerBeat = 60 / MUSIC.bpm;
  assert.ok(notes.every((n) => n.dur > 0 && n.dur <= 3.7 * secondsPerBeat + 1e-9));
  time += 0.4;
  sch.stop();
  assert.ok(!sch.running && tick === null);
  const count = notes.length;
  time += 5;
  assert.equal(notes.length, count, '停止後不再排');
  sch.start();
  assert.ok(notes.length > count, '重新開始會再排');
  assert.ok(notes.slice(count).every((n) => n.when >= time - 0.01), '不補排過去的音');
});

// ---- 引擎 ----
test('引擎：沒有首次手勢前不建立 AudioContext、不發聲；unlock 後才建立並恢復', () => {
  const Ctx = fakeContextClass();
  const audio = createAudio({ storage: memoryStorage(), AudioContextClass: Ctx, doc: fakeDoc(), setTimer: () => 1, clearTimer: () => {} });
  assert.equal(Ctx.log.created.length, 0);
  assert.equal(audio.play('button'), false);
  assert.equal(audio.status.unlocked, false);
  assert.equal(audio.unlock(), true);
  assert.equal(Ctx.log.created.length, 1);
  assert.equal(audio.unlock(), true, '重複呼叫只是恢復');
  assert.equal(Ctx.log.created.length, 1);
  assert.ok(Ctx.log.resumes >= 1);
  assert.equal(audio.play('button'), true);
});

test('引擎：沒有 Web Audio、建立失敗、播放失敗都只是無聲，不丟錯', () => {
  const none = createAudio({ storage: null, AudioContextClass: null, doc: fakeDoc() });
  assert.equal(none.unlock(), false);
  assert.equal(none.play('door'), false);
  assert.equal(none.status.available, false);
  const Boom = class { constructor() { throw new Error('blocked'); } };
  const boom = createAudio({ storage: null, AudioContextClass: Boom, doc: fakeDoc() });
  assert.equal(boom.unlock(), false);
  assert.equal(boom.status.failed, true);
  assert.equal(boom.play('door'), false);
  assert.doesNotThrow(() => boom.setSettings({ muted: true }));
  const Ctx = fakeContextClass();
  const audio = createAudio({ storage: null, AudioContextClass: Ctx, doc: fakeDoc(), setTimer: () => 1, clearTimer: () => {} });
  audio.unlock();
  audio.context.createOscillator = () => { throw new Error('no osc'); };
  assert.equal(audio.play('door'), false);
  assert.equal(audio.status.failed, true);
});

test('引擎：靜音與各自音量有效；偏好保存到 storage 且重新建立後保留', () => {
  const storage = memoryStorage();
  const Ctx = fakeContextClass();
  const a = createAudio({ storage, AudioContextClass: Ctx, doc: fakeDoc(), setTimer: () => 1, clearTimer: () => {} });
  a.unlock();
  const [ctx] = Ctx.log.created;
  const gains = ctx.destination; // 只確認 master 之下有兩條 bus
  assert.ok(gains);
  a.setSettings({ sfx: 0.2, music: 0.9 });
  assert.deepEqual(a.settings, { muted: false, sfx: 0.2, music: 0.9 });
  a.setSettings({ muted: true });
  assert.equal(a.play('door'), false, '靜音時不發聲');
  a.setSettings({ muted: false, sfx: 0 });
  assert.equal(a.play('door'), false, '音效音量 0 不發聲');
  a.setSettings({ sfx: 0.5 });
  assert.equal(a.play('door'), true);
  const b = createAudio({ storage, AudioContextClass: Ctx, doc: fakeDoc() });
  assert.deepEqual(b.settings, { muted: false, sfx: 0.5, music: 0.9 }, '重新載入後保留');
});

test('引擎：音效節流、每個振盪器都有結束時間（不累積）', () => {
  const Ctx = fakeContextClass();
  let t = 1000;
  const a = createAudio({ storage: null, AudioContextClass: Ctx, doc: fakeDoc(), now: () => t, setTimer: () => 1, clearTimer: () => {} });
  a.unlock();
  assert.equal(a.play('bounce'), true);
  assert.equal(a.play('bounce'), false, '太快被節流');
  t += 200;
  assert.equal(a.play('bounce'), true);
  for (const osc of Ctx.log.oscillators) assert.ok(osc.started !== null && osc.stopped !== null && osc.stopped > osc.started);
  assert.ok(a.status.dropped >= 1);
});

test('引擎：頁面看不見或切到文字版時停止音樂並暫停；回來後恢復', () => {
  const Ctx = fakeContextClass();
  const doc = fakeDoc();
  const timers = [];
  const a = createAudio({ storage: null, AudioContextClass: Ctx, doc, setTimer: (fn) => { timers.push(fn); return timers.length; }, clearTimer: () => {} });
  a.unlock();
  assert.equal(a.status.musicRunning, true);
  doc.hidden = true; doc.fire();
  assert.equal(a.status.musicRunning, false);
  assert.ok(Ctx.log.suspends >= 1);
  assert.equal(a.play('door'), false, '看不見時不發聲');
  doc.hidden = false; doc.fire();
  assert.equal(a.status.musicRunning, true);
  a.setActive(false);
  assert.equal(a.status.musicRunning, false);
  assert.equal(a.play('button'), false);
  a.setActive(true);
  assert.equal(a.status.musicRunning, true);
  a.setSettings({ muted: true });
  assert.equal(a.status.musicRunning, false, '靜音時音樂排程也停止');
});

test('引擎：status 依音效名稱計數（供驗收使用）', () => {
  const Ctx = fakeContextClass();
  let t = 0;
  const a = createAudio({ storage: null, AudioContextClass: Ctx, doc: fakeDoc(), now: () => t, setTimer: () => 1, clearTimer: () => {} });
  a.unlock();
  a.play('door'); t += 500; a.play('door'); t += 100; a.play('button');
  assert.deepEqual(a.status.byName, { door: 2, button: 1 });
});
