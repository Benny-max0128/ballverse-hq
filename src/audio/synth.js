// 合成工具：把一個「聲部」或「音符」排進 Web Audio（AudioContext 或 OfflineAudioContext 都可以）。
// 每個振盪器都會設定開始與結束時間，結束後自動斷開，不會累積。

export const midiToHz = (midi) => 440 * 2 ** ((midi - 69) / 12);

/**
 * @param {BaseAudioContext} ctx
 * @param {AudioNode} dest
 * @param {{ type: string, f0: number, f1?: number, t: number, d: number, g: number, a?: number }} voice
 * @param {number} when 起點（ctx.currentTime 座標）
 * @param {{ rate?: number, gain?: number }} [opts] rate：音高倍率（用來讓同一音效略有變化）
 */
export function scheduleVoice(ctx, dest, voice, when, { rate = 1, gain = 1 } = {}) {
  const start = when + voice.t;
  const end = start + voice.d;
  const attack = Math.min(voice.a ?? 0.004, voice.d / 2);
  const osc = ctx.createOscillator();
  osc.type = voice.type;
  osc.frequency.setValueAtTime(voice.f0 * rate, start);
  if (voice.f1) osc.frequency.exponentialRampToValueAtTime(voice.f1 * rate, end);
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, start);
  env.gain.linearRampToValueAtTime(Math.max(0.0001, voice.g * gain), start + attack);
  env.gain.exponentialRampToValueAtTime(0.0001, end);
  osc.connect(env);
  env.connect(dest);
  osc.onended = () => {
    osc.disconnect();
    env.disconnect();
  };
  osc.start(start);
  osc.stop(end + 0.02);
  return osc;
}

export function scheduleSfx(ctx, dest, recipe, when, opts) {
  for (const voice of recipe) scheduleVoice(ctx, dest, voice, when, opts);
}

/**
 * 背景音樂的一個音符。
 * @param {{ midi: number, dur: number, part: 'lead' | 'bass' | 'pad', gain: number }} note dur 單位：秒
 * @param {{ lead: OscillatorType, cutoff: number, leadGain: number }} timbre
 */
export function scheduleNote(ctx, dest, note, when, timbre) {
  const wave = note.part === 'lead' ? timbre.lead : note.part === 'bass' ? 'triangle' : 'sine';
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = note.part === 'bass' ? 900 : timbre.cutoff;
  filter.connect(dest);
  const peak = note.gain * (note.part === 'lead' ? timbre.leadGain : 1);
  const attack = note.part === 'pad' ? 0.18 : 0.012;
  const osc = ctx.createOscillator();
  osc.type = wave;
  osc.frequency.setValueAtTime(midiToHz(note.midi), when);
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, when);
  env.gain.linearRampToValueAtTime(Math.max(0.0001, peak), when + attack);
  env.gain.setValueAtTime(Math.max(0.0001, peak * 0.8), when + Math.max(attack, note.dur * 0.6));
  env.gain.exponentialRampToValueAtTime(0.0001, when + note.dur + 0.25);
  osc.connect(env);
  env.connect(filter);
  osc.onended = () => {
    osc.disconnect();
    env.disconnect();
    filter.disconnect();
  };
  osc.start(when);
  osc.stop(when + note.dur + 0.3);
  return osc;
}
