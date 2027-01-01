// 第 6C 階段：記憶小考的流程狀態（純邏輯，不碰 DOM）：抽題 → 作答一次 → 立即判定與記錄 → 再抽。
// 抽題、判斷、統計格式與加權規則都在 quiz.js（6A）；題目只來自 company.json 的題庫。
// 統計以題目 ID 存在這台裝置的 localStorage；存不了時只留在這次開啟的頁面裡（persisted 為 false，畫面會說明）。
import {
  checkAnswer,
  emptyStats,
  loadQuizStats,
  pickQuestion,
  quizAccuracy,
  quizPool,
  recordAnswer,
  resetQuizStats,
  saveQuizStats,
} from './quiz.js';

/** 答對率的整數百分比：沒有全對不寫 100%、有答對過不寫 0%。 */
function percent(right, total) {
  if (right === total) return 100;
  if (right === 0) return 0;
  return Math.max(1, Math.min(99, Math.round((right / total) * 100)));
}

/** 統計的一行文字。 @param {{ right: number, total: number }} accuracy */
export function accuracyText({ right, total }) {
  return total === 0 ? '還沒有作答紀錄' : `答對 ${right}／共 ${total}（${percent(right, total)}%）`;
}

/**
 * @param {object} data company.json
 * @param {{ storage?: Storage | null, random?: () => number }} [options]
 */
export function createQuizSession(data, { storage = null, random = Math.random } = {}) {
  const pool = quizPool(data);
  let stats = loadQuizStats(storage);
  let persisted = true;
  let question = null;
  let lastId = null;
  let result = null;

  /** 讀回裝置上最新的統計（同一個瀏覽器可能開了兩個分頁）；上次沒存成功時以記憶體裡的為準。 */
  function sync() {
    if (persisted) stats = loadQuizStats(storage);
  }

  return {
    pool,
    /** 目前的題目（還沒抽、已結束為 null）。 */
    get question() {
      return question;
    },
    /** 這一題的作答結果（還沒作答為 null）：{ choice, correct, answer, answerText }。 */
    get result() {
      return result;
    },
    /** 統計有沒有存進這台裝置。 */
    get persisted() {
      return persisted;
    },
    get accuracy() {
      return quizAccuracy(stats, pool);
    },
    get statsText() {
      return accuracyText(quizAccuracy(stats, pool));
    },
    /** 有沒有任何紀錄可以重設（含題庫已移除的舊題）。 */
    get hasRecords() {
      return Object.keys(stats.byId).length > 0;
    },
    /** 抽一題：有其他題目時不會和上一題相同；題庫是空的回傳 null。 */
    draw() {
      sync();
      result = null;
      question = pickQuestion(pool, stats, lastId, random);
      if (question) lastId = question.id;
      return question;
    },
    /** 作答：每題只算第一次；不是合法選項、或沒有題目時回傳 null，不記錄。 */
    answer(choice) {
      if (!question || result) return null;
      const check = checkAnswer(question, choice);
      if (!check.valid) return null;
      sync();
      stats = recordAnswer(stats, question.id, check.correct);
      persisted = saveQuizStats(storage, stats);
      result = { choice, correct: check.correct, answer: check.answer, answerText: check.answerText };
      return result;
    },
    /** 結束這一題（關閉面板）：沒作答的題目不計入統計。 */
    end() {
      question = null;
      result = null;
    },
    /** 清除全部作答紀錄（要不要清由畫面再確認一次）。 */
    reset() {
      persisted = resetQuizStats(storage);
      stats = emptyStats();
    },
  };
}
