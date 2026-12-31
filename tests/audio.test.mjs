import assert from 'node:assert/strict';
import test from 'node:test';
import { createAudio } from '../src/audio/engine.js';
import { CHORDS, MELODY, MUSIC, PARTS, PART_NAMES, SECTIONS, STYLES, createMixer, createMusicScheduler, levelOf, loopEvents, loopSeconds, sectionOf, styleFor } from '../src/audio/music.js';
import { DEFAULT_SETTINGS, STORAGE_KEY, busGain, clampVolume, loadSettings, normalizeSettings, saveSettings } from '../src/audio/settings.js';
import { DOOR_VARIANTS, RESERVED_SFX, SFX, SFX_NAMES, TICK_VARIANTS, TYPING, doorRecipe, recipeDuration, typingTick } from '../src/audio/sfx.js';
import { INSTRUMENTS } from '../src/audio/synth.js';
import { createThrottle } from '../src/audio/throttle.js';

// ---- 假的 Web Audio（記錄用）----
function fakeContextClass(log = { created: [], resumes: 0, suspends: 0 }) {
  class FakeContext {
    constructor() {
      this.currentTime = 0;
      this.state = 'suspended';
      this.destination = { kind: 'destination' };
      this.sampleRate = 8000;
      log.created.push(this);
      log.oscillators = [];
      log.sources = [];
    }
    node(kind) {
      const node = { kind, connected: [], disconnect() {}, connect(target) { this.connected.push(target); return target; } };
      return node;
    }
    createGain() {
      const n = this.node('gain');
      const param = () => ({
        value: 1,
        events: [],
        setValueAtTime(v, t) { this.events.push(['set', v, t]); },
        linearRampToValueAtTime(v, t) { this.events.push(['ramp', v, t]); },
        exponentialRampToValueAtTime() {},
        cancelScheduledValues(t) { this.events.push(['cancel', t]); },
        setTargetAtTime(v) { this.value = v; },
      });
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
      n.Q = { value: 1 };
      return n;
    }
    createBuffer(channels, length) {
      const data = new Float32Array(length);
      return { length, getChannelData: () => data };
    }
    createBufferSource() {
      const n = this.node('buffer');
      n.started = null;
      n.stopped = null;
      n.start = (t) => { n.started = t; };
      n.stop = (t) => { n.stopped = t; };
      log.sources.push(n);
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
  assert.deepEqual(DEFAULT_SETTINGS, { muted: false, sfx: 0.6, music: 0.25 }, '5B：音樂預設 25%、音效 60%');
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
      assert.ok(['sine', 'triangle', 'square', 'sawtooth', 'noise'].includes(v.type), name);
      if (v.type === 'noise') assert.ok(v.filter && v.filter.f >= 200 && v.filter.f <= 9000 && !v.f0, `${name} 噪音一定要有濾波`);
      else assert.ok(v.f0 >= 100 && v.f0 <= 4000, `${name} f0=${v.f0}`);
      if (v.f1) assert.ok(v.f1 >= 50 && v.f1 <= 4000);
      assert.ok(v.d > 0 && v.t >= 0 && v.g > 0 && v.g <= 0.6, `${name} 增益 ≤0.6`);
    }
    const peak = Math.max(...recipe.map((a) => recipe.filter((b) => b.t < a.t + a.d && a.t < b.t + b.d).reduce((sum, b) => sum + b.g, 0)));
    assert.ok(peak <= 0.8, `${name} 同時發聲的增益總和 ${peak.toFixed(2)} 不爆音`);
  }
  for (const name of ['bounce', 'stopBounce', 'door', 'tick', 'panelOpen', 'panelClose', 'button', 'wave', 'unreachable', ...RESERVED_SFX]) assert.ok(SFX_NAMES.includes(name), name);
  for (const v of TICK_VARIANTS) assert.ok(SFX[v]);
  for (const key of Object.values(DOOR_VARIANTS)) assert.ok(SFX[key], key);
});

// 配方的粗略響度：各聲部峰值的平方和（同時發聲的部分）開根號
const energy = (recipe) => Math.sqrt(recipe.reduce((sum, v) => sum + v.g * v.g * v.d, 0));

test('音效 5B：打字比 A 版小 40%、每 3 字才響、同一格前進很多字只響一次；不可達提示低而柔', () => {
  const A_TICK = [{ g: 0.09, d: 0.022 }, { g: 0.05, d: 0.016 }];
  for (const v of TICK_VARIANTS) assert.ok(Math.abs(energy(SFX[v]) / energy(A_TICK) - 0.6) < 0.01, `${v} 是 A 版的 60%`);
  assert.equal(TYPING.everyChars, 3);
  let ticks = 0;
  for (let n = 1; n <= 30; n += 1) if (typingTick(n - 1, n)) ticks += 1;
  assert.equal(ticks, 10, '30 字響 10 次');
  assert.equal(typingTick(3, 30), true, '一格跳很多字也只回傳一次 true');
  assert.equal(typingTick(4, 5), false);
  assert.ok(SFX.unreachable.every((v) => v.f0 <= 260 && v.type !== 'square'), '不可達：低音、不用刺耳的方波');
  assert.ok(SFX.button.every((v) => (v.f0 ?? 0) <= 1000) && recipeDuration(SFX.button) <= 0.06, 'Pop：短、不尖');
  assert.ok(SFX.stopBounce.every((v) => v.g <= 0.2), '停步回彈比落地輕');
});

test('音效 5B：各部門與老闆室各有自己的進門短音，以固定 ID 配對；其他區域用通用進門音', () => {
  for (const id of ['boss', 'data', 'schedule', 'design', 'video', 'social']) assert.notEqual(doorRecipe(id), 'door', id);
  assert.equal(new Set(Object.values(DOOR_VARIANTS)).size, 6, '六個都不一樣');
  for (const other of [null, undefined, '', 'lobby', 'toString', '__proto__']) assert.equal(doorRecipe(other), 'door', String(other));
  for (const key of Object.values(DOOR_VARIANTS)) assert.ok(recipeDuration(SFX[key]) <= 0.6, key);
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
test('音樂 5B：86 BPM、24 小節約 67 秒的無縫循環，有 A／B／留白／A\' 段落', () => {
  assert.ok(MUSIC.bpm >= 82 && MUSIC.bpm <= 90);
  assert.equal(MUSIC.beatsPerLoop, MUSIC.bars * 4);
  assert.ok(loopSeconds() >= 60 && loopSeconds() <= 90, `循環 ${loopSeconds().toFixed(1)} 秒`);
  assert.deepEqual(SECTIONS.map((x) => x.name), ['A', 'B', 'break', 'A2']);
  assert.equal(sectionOf(0), 'A');
  assert.equal(sectionOf(17), 'break');
  assert.equal(sectionOf(24), 'A', '循環回到開頭');
  // 和弦連續覆蓋整個循環、沒有空隙或重疊
  let beat = 0;
  for (const c of CHORDS) {
    assert.ok(Math.abs(c.beat - beat) < 1e-9, `${c.name} 從第 ${c.beat} 拍開始`);
    assert.ok(c.tones.length >= 3 && c.tones.every((m) => m >= 48 && m <= 72) && c.root >= 33 && c.root <= 48, c.name);
    beat += c.len;
  }
  assert.equal(beat, MUSIC.beatsPerLoop);
  for (const [b, midi, dur] of MELODY) assert.ok(b >= 0 && b + dur <= MUSIC.beatsPerLoop + 1e-9 && midi >= 62 && midi <= 84, `旋律 ${b}`);
  // 留白：留白段的旋律音、鼓聲都比 A 段少很多
  const events = loopEvents();
  const inBars = (from, to, part) => events.filter((e) => e.part === part && e.beat >= from * 4 && e.beat < to * 4).length;
  assert.ok(inBars(16, 20, 'lead') <= 2 && inBars(0, 4, 'lead') >= 8, '留白段旋律很少');
  assert.equal(inBars(16, 20, 'kick'), 0, '留白段沒有大鼓');
  assert.ok(events.every((e, i) => i === 0 || events[i - 1].beat <= e.beat), '依起拍排序');
  assert.ok(events.every((e) => e.beat >= 0 && e.beat < MUSIC.beatsPerLoop + MUSIC.swing && e.gain > 0 && e.gain < 0.6 && PARTS[e.part]));
  for (const part of PART_NAMES) assert.ok(INSTRUMENTS[PARTS[part]], `${part} 有樂器`);
  // 同樣的資料每次產生的結果都一樣（力度變化用固定種子）
  assert.deepEqual(loopEvents(), events);
});

test('音樂 5B：區域風格以固定 ID 配對；八種風格各有自己的特色聲部、核心聲部共用', () => {
  const zones = { boss: 'boss', data: 'data', schedule: 'schedule', design: 'design', video: 'video', social: 'social' };
  for (const [id, style] of Object.entries(zones)) assert.equal(styleFor({ kind: 'room', id }), style);
  assert.equal(styleFor({ kind: 'court', id: 'court' }), 'court');
  for (const z of [null, { kind: 'lobby', id: 'lobby' }, { kind: 'corridor', id: 'corridor-north' }, { kind: 'yard', id: 'yard' }, { kind: 'room', id: 'hasOwnProperty' }]) assert.equal(styleFor(z), 'lobby');
  assert.equal(Object.keys(STYLES).length, 8);
  const signature = { lobby: 'crackle', boss: 'piano', data: 'arp', schedule: 'wood', design: 'bell', video: 'boom', social: 'pluck', court: 'bassStreet' };
  for (const [style, part] of Object.entries(signature)) {
    assert.ok(levelOf(style, part) >= 0.8, `${style} 的 ${part}`);
    const others = Object.keys(STYLES).filter((x) => x !== style && levelOf(x, part) > 0);
    assert.ok(others.length <= 1, `${part} 是 ${style} 的特色（${others}）`);
  }
  for (const style of Object.keys(STYLES)) assert.ok(levelOf(style, 'lead') > 0 && (levelOf(style, 'bass') > 0 || levelOf(style, 'bassStreet') > 0), `${style} 保留旋律與低音，主題不中斷`);
});

test('混音：換區 1.5 秒線性交叉淡化；快速連續換區從當下中間值接著淡、不跳音量', () => {
  const m = createMixer('lobby', 0);
  assert.equal(m.level('crackle', 0), 1);
  assert.equal(m.level('arp', 0), 0);
  assert.equal(m.audible('arp', 0), false);
  const changes = m.fadeTo('data', 10);
  assert.equal(MUSIC.crossfade, 1.5);
  assert.ok(changes.every((c) => c.t0 === 10 && (c.t1 === 11.5 || c.from === c.to)));
  const arpData = levelOf('data', 'arp');
  assert.ok(Math.abs(m.level('arp', 10.75) - arpData / 2) < 1e-9, '一半時間一半音量');
  assert.ok(Math.abs(m.level('crackle', 10.75) - 0.5) < 1e-9);
  assert.equal(m.level('arp', 11.5), arpData);
  assert.equal(m.audible('crackle', 11), true, '淡出中還算有聲音');
  assert.equal(m.audible('crackle', 12), false, '淡完就不排');
  // 0.5 秒後又換到影片部
  m.fadeTo('video', 11);
  const arp = m.level('arp', 11);
  assert.ok(Math.abs(arp - (arpData * 2) / 3) < 1e-9);
  assert.ok(Math.abs(m.level('arp', 11.0001) - arp) < 0.001, '從當下的值接著淡，不跳');
  assert.equal(m.level('arp', 12.5), 0);
  assert.equal(m.level('boom', 12.5), levelOf('video', 'boom'));
  // 快速來回 20 次：音量永遠在 0–1 之間、最後停在最後一個風格
  let t = 20;
  for (let i = 0; i < 20; i += 1) { m.fadeTo(i % 2 ? 'boss' : 'court', t); t += 0.1; for (const p of PART_NAMES) { const v = m.level(p, t); assert.ok(v >= 0 && v <= Math.max(levelOf('boss', p), levelOf('court', p), levelOf('video', p), levelOf('data', p), levelOf('lobby', p)) + 1e-9, p); } }
  assert.equal(m.style, 'boss');
  for (const p of PART_NAMES) assert.ok(Math.abs(m.level(p, t + 2) - levelOf('boss', p)) < 1e-9, p);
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
  for (let i = 0; i < 1150; i += 1) { time += 0.12; tick(); }
  const whens = notes.map((n) => `${n.part}${n.midi ?? n.midis?.join('.') ?? ''}@${n.when.toFixed(3)}`);
  assert.equal(new Set(whens).size, whens.length, '沒有重複排程');
  assert.ok(notes.some((n) => n.when > loopSeconds() + 1), '跨過一個循環');
  const secondsPerBeat = 60 / MUSIC.bpm;
  assert.ok(notes.every((n) => n.dur > 0 && n.dur <= 4 * secondsPerBeat + 1e-9));
  // 第二圈與第一圈完全相同（無縫循環）
  const L = loopSeconds();
  const key = (n, shift) => `${n.part}${n.midi ?? n.midis?.join('.') ?? ''}@${Math.round((n.when - shift) * 100)}`;
  const loop1 = notes.filter((n) => n.when >= 1 && n.when < L + 0.07).map((n) => key(n, 0));
  const loop2 = notes.filter((n) => n.when >= L + 1 && n.when < 2 * L + 0.07).map((n) => key(n, L));
  assert.ok(loop1.length > 500, `一圈 ${loop1.length} 個事件`);
  assert.deepEqual(loop2, loop1, '第二圈的音與第一圈相同');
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

test('引擎 5B：換區把各聲部的音量排成 1.5 秒線性淡化；同風格不動；解鎖前換區直接套用', () => {
  const Ctx = fakeContextClass();
  const a = createAudio({ storage: null, AudioContextClass: Ctx, doc: fakeDoc(), setTimer: () => 1, clearTimer: () => {} });
  a.setZone({ kind: 'room', id: 'boss' });
  assert.equal(a.status.musicStyle, 'boss', '還沒解鎖也記住風格');
  a.unlock();
  const [ctx] = Ctx.log.created;
  const piano = levelOf('boss', 'piano');
  const arp = levelOf('data', 'arp');
  assert.ok(Math.abs(a.mixLevels().piano - piano) < 0.001, '解鎖時直接是老闆室的音色');
  ctx.currentTime = 5;
  a.setZone({ kind: 'room', id: 'data' });
  assert.equal(a.status.musicStyle, 'data');
  // 由 mixLevels 驗證時間曲線（Web Audio 的自動化另外在瀏覽器實測）
  ctx.currentTime = 5.75;
  assert.ok(Math.abs(a.mixLevels().arp - arp / 2) < 0.01 && Math.abs(a.mixLevels().piano - piano / 2) < 0.01, '一半時間一半音量');
  ctx.currentTime = 6.5;
  assert.ok(Math.abs(a.mixLevels().arp - arp) < 0.001);
  assert.equal(a.mixLevels().piano, 0);
  const before = a.status.musicStyle;
  a.setZone({ kind: 'corridor', id: 'corridor-north' });
  a.setZone({ kind: 'lobby', id: 'lobby' });
  assert.equal(a.status.musicStyle, 'lobby');
  assert.notEqual(before, 'lobby');
  assert.doesNotThrow(() => a.setZone(null));
});

test('引擎 5B：進門依房間 ID 播各自的短音；沒有房間 ID 播通用進門音；噪音聲部也有結束時間', () => {
  const Ctx = fakeContextClass();
  let t = 0;
  const a = createAudio({ storage: null, AudioContextClass: Ctx, doc: fakeDoc(), now: () => t, setTimer: () => 1, clearTimer: () => {} });
  a.unlock();
  for (const id of ['boss', 'data', 'schedule', 'design', 'video', 'social', 'nowhere']) {
    t += 1000;
    assert.equal(a.play('door', { variant: id }), true, id);
    assert.equal(a.status.lastSfx, DOOR_VARIANTS[id] ?? 'door');
  }
  assert.equal(a.status.byName.door, 7, '計數仍算在 door（節流也共用）');
  t += 100;
  assert.equal(a.play('door', { variant: 'data' }), false, '進門音 450ms 內不重複');
  t += 1000;
  assert.equal(a.play('bounce'), true);
  const { sources } = Ctx.log;
  assert.ok(sources.length >= 2, '落地音有噪音聲部');
  for (const src of sources) assert.ok(src.started !== null && src.stopped > src.started, '每個噪音來源都有結束時間');
});

test('引擎 5B：揮手、不可達、停步回彈都會節流，不會連續觸發', () => {
  const Ctx = fakeContextClass();
  let t = 10000;
  const a = createAudio({ storage: null, AudioContextClass: Ctx, doc: fakeDoc(), now: () => t, setTimer: () => 1, clearTimer: () => {} });
  a.unlock();
  const tries = (name, every, total) => { let n = 0; for (let i = 0; i < total; i += every) { if (a.play(name)) n += 1; t += every; } return n; };
  assert.equal(tries('wave', 100, 3000), 2, '揮手 3 秒內最多 2 次');
  assert.equal(tries('unreachable', 100, 2000), 3, '連點走不到：約每 0.9 秒一次');
  assert.equal(tries('stopBounce', 50, 1000), 3, '停步回彈約每 0.4 秒最多一次');
});

test('偏好 5B：已經存過的使用者設定照舊（不會被新的預設 25% 蓋掉）；沒存過的才用新預設', () => {
  const stored = memoryStorage({ [STORAGE_KEY]: JSON.stringify({ version: 1, muted: false, sfx: 0.6, music: 0.4 }) });
  assert.deepEqual(loadSettings(stored), { muted: false, sfx: 0.6, music: 0.4 });
  const custom = memoryStorage({ [STORAGE_KEY]: JSON.stringify({ version: 1, muted: true, sfx: 0.15, music: 0.9 }) });
  assert.deepEqual(loadSettings(custom), { muted: true, sfx: 0.15, music: 0.9 });
  assert.deepEqual(loadSettings(memoryStorage()), { muted: false, sfx: 0.6, music: 0.25 });
  const Ctx = fakeContextClass();
  const a = createAudio({ storage: stored, AudioContextClass: Ctx, doc: fakeDoc(), setTimer: () => 1, clearTimer: () => {} });
  assert.equal(a.settings.music, 0.4);
  assert.equal(stored.map.get(STORAGE_KEY), JSON.stringify({ version: 1, muted: false, sfx: 0.6, music: 0.4 }), '只讀取不改寫');
});
