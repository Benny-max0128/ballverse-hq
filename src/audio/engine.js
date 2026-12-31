// 聲音引擎：首次使用者手勢後才建立／恢復 AudioContext；音效、音樂各自一條音量線，靜音另外控制。
// 任何一步失敗（沒有 Web Audio、被瀏覽器擋、建立失敗）都只是變成「沒有聲音」，不會丟出錯誤、不會卡住遊戲。
// 頁面看不見、切到文字版時停止音樂並暫停 AudioContext。
// 5B：音樂每個聲部各有一條音量線，換區時依區域風格交叉淡化（同一條時間軸，音樂不中斷）。
import { MUSIC, PART_NAMES, createMixer, createMusicScheduler, styleFor } from './music.js';
import { busGain, loadSettings, normalizeSettings, safeStorage, saveSettings } from './settings.js';
import { SFX, TICK_VARIANTS, doorRecipe, recipeDuration } from './sfx.js';
import { scheduleNote, scheduleSfx } from './synth.js';
import { createThrottle } from './throttle.js';

function defaultContextClass() {
  return globalThis.AudioContext ?? globalThis.webkitAudioContext ?? null;
}

/**
 * @param {{ storage?: Storage | null, AudioContextClass?: (new () => BaseAudioContext) | null,
 *   now?: () => number, doc?: Document | null, setTimer?: Function, clearTimer?: Function }} [options]
 */
export function createAudio({
  storage = safeStorage(),
  AudioContextClass = defaultContextClass(),
  now = () => performance.now(),
  doc = globalThis.document ?? null,
  setTimer,
  clearTimer,
} = {}) {
  let settings = loadSettings(storage);
  let ctx = null;
  let buses = null;
  let unlocked = false;
  let failed = false;
  let pageHidden = Boolean(doc?.hidden);
  let active = true; // false：文字版（沒有 3D 畫面）
  let style = styleFor(null);
  let mixer = createMixer(style);
  let parts = null; // 聲部 → GainNode
  let tickIndex = 0;
  const throttle = createThrottle();
  const counters = { played: 0, dropped: 0, byName: {} };

  const scheduler = createMusicScheduler({
    now: () => ctx.currentTime,
    schedule: (note, when) => scheduleNote(ctx, parts.get(note.part) ?? buses.music, note, when),
    audible: (part, when) => mixer.audible(part, when),
    ...(setTimer ? { setTimer } : {}),
    ...(clearTimer ? { clearTimer } : {}),
  });

  const available = () => Boolean(AudioContextClass) && !failed;
  const audible = () => unlocked && !pageHidden && active && !settings.muted;

  function applyGains() {
    if (!buses) return;
    const at = ctx.currentTime;
    for (const [kind, node, volume] of [['sfx', buses.sfx, settings.sfx], ['music', buses.music, settings.music]]) {
      try {
        node.gain.setTargetAtTime(busGain(kind, volume, settings.muted), at, 0.03);
      } catch {
        node.gain.value = busGain(kind, volume, settings.muted);
      }
    }
  }

  /** 把混音的變化寫成 Web Audio 的音量自動化（從當下的值線性淡到新值） */
  function applyFades(changes) {
    if (!parts) return;
    for (const c of changes) {
      const param = parts.get(c.part)?.gain;
      if (!param) continue;
      try {
        if (typeof param.cancelAndHoldAtTime === 'function') param.cancelAndHoldAtTime(c.t0);
        else param.cancelScheduledValues(c.t0);
        param.setValueAtTime(c.from, c.t0);
        if (c.t1 > c.t0) param.linearRampToValueAtTime(c.to, c.t1);
      } catch {
        param.value = c.to;
      }
    }
  }

  function syncMusic() {
    if (!unlocked || failed) return;
    try {
      if (audible() && settings.music > 0) scheduler.start();
      else scheduler.stop();
    } catch {
      failed = true;
    }
  }

  function resumeContext() {
    try {
      const result = ctx?.resume?.();
      result?.catch?.(() => {});
    } catch {
      /* 恢復失敗就維持無聲 */
    }
  }

  function suspendContext() {
    try {
      const result = ctx?.suspend?.();
      result?.catch?.(() => {});
    } catch {
      /* 同上 */
    }
  }

  function onVisibility() {
    pageHidden = Boolean(doc?.hidden);
    if (!unlocked) return;
    if (pageHidden) {
      scheduler.stop();
      suspendContext();
    } else if (active) {
      resumeContext();
      syncMusic();
    }
  }
  doc?.addEventListener?.('visibilitychange', onVisibility);

  return {
    /** 首次使用者手勢時呼叫（可重複呼叫：之後只是恢復）。回傳聲音現在是否可用。 */
    unlock() {
      if (!available()) return false;
      try {
        if (!ctx) {
          ctx = new AudioContextClass();
          const master = ctx.createGain();
          master.gain.value = 1;
          // 限幅器：兩條音量線都開到最大也不削波（沒有這個節點的環境就直接輸出）
          if (typeof ctx.createDynamicsCompressor === 'function') {
            const limiter = ctx.createDynamicsCompressor();
            limiter.threshold.value = -10;
            limiter.knee.value = 6;
            limiter.ratio.value = 12;
            limiter.attack.value = 0.003;
            limiter.release.value = 0.15;
            master.connect(limiter);
            limiter.connect(ctx.destination);
          } else master.connect(ctx.destination);
          const sfx = ctx.createGain();
          const music = ctx.createGain();
          sfx.connect(master);
          music.connect(master);
          const mix = ctx.createGain();
          mix.gain.value = MUSIC.level;
          mix.connect(music);
          buses = { master, sfx, music, mix };
          mixer = createMixer(style, ctx.currentTime);
          parts = new Map();
          for (const part of PART_NAMES) {
            const node = ctx.createGain();
            node.gain.value = mixer.level(part, ctx.currentTime);
            node.connect(mix);
            parts.set(part, node);
          }
          unlocked = true;
          applyGains();
        }
        if (active && !pageHidden) resumeContext();
        unlocked = true;
        syncMusic();
        return !failed;
      } catch {
        failed = true;
        unlocked = false;
        return false;
      }
    },
    /** @returns {boolean} 有沒有真的排進播放 */
    play(name, { rate = 1, variant = null } = {}) {
      if (!audible() || failed || settings.sfx <= 0) {
        counters.dropped += 1;
        return false;
      }
      let key = name;
      if (name === 'tick') {
        key = TICK_VARIANTS[tickIndex % TICK_VARIANTS.length];
      } else if (name === 'door') key = doorRecipe(variant);
      const recipe = SFX[key];
      if (!recipe) return false;
      if (!throttle.allow(name, now(), recipeDuration(recipe) * 1000)) {
        counters.dropped += 1;
        return false;
      }
      if (name === 'tick') tickIndex += 1;
      try {
        scheduleSfx(ctx, buses.sfx, recipe, ctx.currentTime + 0.005, { rate });
        counters.played += 1;
        counters.byName[name] = (counters.byName[name] ?? 0) + 1;
        counters.last = key;
        return true;
      } catch {
        failed = true;
        return false;
      }
    },
    /** 換區：音樂風格約 1.5 秒交叉淡化；同一風格（例如走廊到大廳）不變。 */
    setZone(next) {
      const nextStyle = styleFor(next ?? null);
      if (nextStyle === style) return;
      style = nextStyle;
      if (!ctx || !parts) {
        mixer = createMixer(style);
        return;
      }
      try {
        applyFades(mixer.fadeTo(style, ctx.currentTime, MUSIC.crossfade));
      } catch {
        /* 換區失敗只是音色不變 */
      }
    },
    /** 文字版或沒有 3D 畫面時為 false：停止音樂與音效。 */
    setActive(value) {
      active = Boolean(value);
      if (!unlocked) return;
      if (active && !pageHidden) resumeContext();
      syncMusic();
      if (!active) suspendContext();
    },
    get settings() {
      return { ...settings };
    },
    setSettings(partial) {
      settings = normalizeSettings({ ...settings, ...partial });
      saveSettings(storage, settings);
      applyGains();
      syncMusic();
      return { ...settings };
    },
    get status() {
      return {
        available: available(),
        unlocked,
        failed,
        musicRunning: scheduler.running,
        contextState: ctx?.state ?? null,
        musicStyle: style,
        zoneTimbre: style, // 舊欄位名稱（第 5 階段 A 版的測試用）
        musicScheduled: scheduler.scheduled,
        musicSkipped: scheduler.skipped,
        lastSfx: counters.last ?? null,
        played: counters.played,
        dropped: counters.dropped,
        byName: { ...counters.byName },
        settings: { ...settings },
      };
    },
    /** 除錯與測試：目前各聲部的音量（0–1，未乘總音量與使用者音量） */
    mixLevels() {
      const t = ctx?.currentTime ?? 0;
      return Object.fromEntries(PART_NAMES.map((part) => [part, Math.round(mixer.level(part, t) * 1000) / 1000]));
    },
    /** 除錯與測試：目前的 AudioContext（可能為 null）。 */
    get context() {
      return ctx;
    },
    dispose() {
      doc?.removeEventListener?.('visibilitychange', onVisibility);
      scheduler.stop();
      try {
        ctx?.close?.()?.catch?.(() => {});
      } catch {
        /* 忽略 */
      }
      ctx = null;
      buses = null;
      parts = null;
      unlocked = false;
    },
  };
}
