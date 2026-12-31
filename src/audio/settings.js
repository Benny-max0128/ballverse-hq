// 聲音偏好（純邏輯）：靜音、音效音量、音樂音量。保存在 localStorage，壞掉或不能用時安全回退成預設值。
// 只保存非敏感偏好；沒有任何公司資料。

export const STORAGE_KEY = 'ballverse.audio';
export const SETTINGS_VERSION = 1;
/**
 * 預設音量較小；音樂的實際輸出另外壓低，不蓋過提示音（見 busGain）。
 * 5B：音樂預設 25%（A 版 40%）。已經存過偏好的使用者照舊（版本號不變，不會被重設）。
 */
export const DEFAULT_SETTINGS = Object.freeze({ muted: false, sfx: 0.6, music: 0.25 });

export function clampVolume(value, fallback) {
  const n = typeof value === 'number' ? value : Number.NaN;
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : fallback;
}

/** 把任意內容整理成合法偏好；格式不對、版本不同、欄位缺漏都用預設值補上。 */
export function normalizeSettings(raw) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  return {
    muted: typeof source.muted === 'boolean' ? source.muted : DEFAULT_SETTINGS.muted,
    sfx: clampVolume(source.sfx, DEFAULT_SETTINGS.sfx),
    music: clampVolume(source.music, DEFAULT_SETTINGS.music),
  };
}

export function loadSettings(storage) {
  try {
    const text = storage?.getItem(STORAGE_KEY);
    if (!text) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(text);
    if (!parsed || parsed.version !== SETTINGS_VERSION) return { ...DEFAULT_SETTINGS };
    return normalizeSettings(parsed);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

/** @returns {boolean} 有沒有存成功（私密模式或空間不足時為 false，不影響遊戲） */
export function saveSettings(storage, settings) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify({ version: SETTINGS_VERSION, ...normalizeSettings(settings) }));
    return true;
  } catch {
    return false;
  }
}

/** 音量滑桿（0–1）換成實際增益：平方曲線；音樂上限比音效低，避免蓋過提示音。 */
export function busGain(kind, volume, muted) {
  if (muted) return 0;
  const v = clampVolume(volume, 0);
  return kind === 'music' ? v * v * 0.75 : v * v * 1.4;
}

export function safeStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}
