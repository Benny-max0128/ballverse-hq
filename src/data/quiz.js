// 第 6A 階段：記憶小考的抽題、判斷與本機統計（純邏輯，尚未接上扭蛋機畫面）。
// 題目全部來自 company.json 的 quiz；統計只存非敏感的答對、答錯次數，以題目 ID 為準。
// 儲存不可用或資料壞掉時一律回到空白統計，不阻斷遊戲；函式都不修改傳入的資料。

export const QUIZ_STORAGE_KEY = 'ballverse.quiz';
export const QUIZ_STATS_VERSION = 1;
/** 答錯的題目最多提高到 3 倍抽中機率。 */
export const MAX_WEIGHT = 3;

/** 五部門題庫，依資料檔順序攤平；選項陣列另外複製，不和原始資料共用。 */
export function quizPool(data) {
  return data.departments.flatMap((department) =>
    department.quiz.map((item) => ({
      id: item.id,
      deptId: department.id,
      deptName: department.name,
      q: item.q,
      options: [...item.options],
      answer: item.answer,
    })),
  );
}

export const emptyStats = () => ({ version: QUIZ_STATS_VERSION, byId: {} });

const isCount = (value) => Number.isInteger(value) && value >= 0;
const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const entryOf = (stats, id) => (Object.hasOwn(stats.byId, id) ? stats.byId[id] : null);

/** 讀取統計。儲存不可用、丟例外、JSON 壞掉、版本不同或格式不對，都回到空白統計；個別壞掉的題目紀錄只略過那一筆。 */
export function loadQuizStats(storage) {
  let raw;
  try {
    raw = storage?.getItem(QUIZ_STORAGE_KEY);
  } catch {
    return emptyStats();
  }
  if (typeof raw !== 'string') return emptyStats();
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return emptyStats();
  }
  if (!isPlainObject(parsed) || parsed.version !== QUIZ_STATS_VERSION || !isPlainObject(parsed.byId)) return emptyStats();
  const stats = emptyStats();
  for (const [id, entry] of Object.entries(parsed.byId)) {
    if (id === '__proto__') continue;
    if (isPlainObject(entry) && isCount(entry.right) && isCount(entry.wrong)) {
      stats.byId[id] = { right: entry.right, wrong: entry.wrong };
    }
  }
  return stats;
}

/** 儲存統計；儲存不可用或空間不足時回傳 false，不丟例外。 */
export function saveQuizStats(storage, stats) {
  try {
    storage.setItem(QUIZ_STORAGE_KEY, JSON.stringify(stats));
    return true;
  } catch {
    return false;
  }
}

/** 清除已存的統計（二次確認由畫面負責）；儲存不可用時回傳 false，呼叫端改用 emptyStats()。 */
export function resetQuizStats(storage) {
  try {
    storage.removeItem(QUIZ_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

/** 記一次作答，回傳新的統計，不修改傳入的統計。 */
export function recordAnswer(stats, id, correct) {
  const previous = entryOf(stats, id) ?? { right: 0, wrong: 0 };
  const next = correct
    ? { right: previous.right + 1, wrong: previous.wrong }
    : { right: previous.right, wrong: previous.wrong + 1 };
  return { version: QUIZ_STATS_VERSION, byId: { ...stats.byId, [id]: next } };
}

/** 抽中權重＝1＋（答錯次數－答對次數，最少 0），最多 3。答對次數追上答錯之後就回到 1。 */
export function questionWeight(stats, id) {
  const entry = entryOf(stats, id);
  if (!entry) return 1;
  return Math.min(MAX_WEIGHT, 1 + Math.max(0, entry.wrong - entry.right));
}

/**
 * 一次抽一題。題庫空的回傳 null；只有一題就是那一題；
 * 多題時排除上一題（不連抽同一題），其餘依權重抽。random 回傳 [0, 1)，可注入以便測試。
 */
export function pickQuestion(pool, stats, lastId = null, random = Math.random) {
  if (!pool.length) return null;
  if (pool.length === 1) return pool[0];
  const candidates = pool.filter((question) => question.id !== lastId);
  const weights = candidates.map((question) => questionWeight(stats, question.id));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let roll = Number(random());
  if (!Number.isFinite(roll) || roll < 0) roll = 0;
  let target = Math.min(roll, 1 - Number.EPSILON) * total;
  for (let index = 0; index < candidates.length; index += 1) {
    target -= weights[index];
    if (target < 0) return candidates[index];
  }
  return candidates[candidates.length - 1];
}

/** 判斷作答。choice 不是合法的選項位置時 valid 為 false、也不算答對；一律附上正確答案。 */
export function checkAnswer(question, choice) {
  const valid = Number.isInteger(choice) && choice >= 0 && choice < question.options.length;
  return {
    valid,
    correct: valid && choice === question.answer,
    answer: question.answer,
    answerText: question.options[question.answer],
  };
}

/** 答對率：只計算目前題庫裡的題目（資料已移除的舊題不算）；還沒作答時 rate 為 null。 */
export function quizAccuracy(stats, pool) {
  let right = 0;
  let total = 0;
  for (const question of pool) {
    const entry = entryOf(stats, question.id);
    if (!entry) continue;
    right += entry.right;
    total += entry.right + entry.wrong;
  }
  return { right, total, rate: total ? right / total : null };
}
