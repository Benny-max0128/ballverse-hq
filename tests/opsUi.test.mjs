// 第 6B 階段（第四輪修正）：手機橫式（矮）門口卡片放哪裡的規則（純函式；實際量到的空間由瀏覽器測試驗證）。
import assert from 'node:assert/strict';
import test from 'node:test';
import { pickDoorSpot, SHORT_LANDSCAPE } from '../src/ui/opsUi.js';

/** 縮好之後的樣子：完整放得下、部門名稱完整、列了幾項任務、有沒有「其餘 N 項」。 */
const fit = ({ ok = true, nameFull = true, tasks = 0, more = false } = {}) => ({ ok, nameFull, tasks, more });

test('直式、桌面、平板（沒有第二個位置）一律用原本的位置', () => {
  assert.equal(pickDoorSpot({ top: fit(), dock: null, roomy: true }), 'top');
  assert.equal(pickDoorSpot({ top: fit({ ok: false }), dock: null, roomy: false }), 'top');
});

test('左上角夠高：維持原本的左上角，和修正前完全一樣（即使下方可以列得更完整，或左上角縮到最後仍放不下）', () => {
  assert.equal(pickDoorSpot({ top: fit({ nameFull: false, tasks: 1, more: true }), dock: fit({ tasks: 1 }), roomy: true }), 'top');
  assert.equal(pickDoorSpot({ top: fit({ tasks: 1 }), dock: fit({ tasks: 1 }), roomy: true }), 'top');
  // 例如 844×390 的長文字：左上角照原本的方式縮，不改放下方（下方放不下任務與「其餘 N 項」）
  assert.equal(pickDoorSpot({ top: fit({ ok: false, tasks: 1, more: true }), dock: fit(), roomy: true }), 'top');
});

test('左上角太矮：選列得比較完整的那邊——部門名稱完整優先，再比任務數，再比「其餘 N 項」', () => {
  // 部門名稱完整比多列一項任務重要
  assert.equal(pickDoorSpot({ top: fit({ nameFull: false, tasks: 1 }), dock: fit({ tasks: 0 }), roomy: false }), 'dock');
  assert.equal(pickDoorSpot({ top: fit({ tasks: 0 }), dock: fit({ nameFull: false, tasks: 1 }), roomy: false }), 'top');
  // 名稱都完整：任務多的那邊
  assert.equal(pickDoorSpot({ top: fit({ tasks: 0 }), dock: fit({ tasks: 1 }), roomy: false }), 'dock');
  assert.equal(pickDoorSpot({ top: fit({ tasks: 1 }), dock: fit({ tasks: 0 }), roomy: false }), 'top');
  // 任務一樣多：有「其餘 N 項」的那邊
  assert.equal(pickDoorSpot({ top: fit({ tasks: 1, more: true }), dock: fit({ tasks: 1 }), roomy: false }), 'top');
  assert.equal(pickDoorSpot({ top: fit({ tasks: 1 }), dock: fit({ tasks: 1, more: true }), roomy: false }), 'dock');
});

test('兩邊一樣完整時放下方（同一畫面大小各門口位置一致）', () => {
  assert.equal(pickDoorSpot({ top: fit(), dock: fit(), roomy: false }), 'dock');
  assert.equal(pickDoorSpot({ top: fit({ tasks: 1 }), dock: fit({ tasks: 1 }), roomy: false }), 'dock');
});

test('只有一邊完整放得下就用那邊；兩邊都放不下放下方（下方不會蓋到搖桿、球球與「看全景」）', () => {
  assert.equal(pickDoorSpot({ top: fit({ ok: false, tasks: 1 }), dock: fit(), roomy: false }), 'dock');
  assert.equal(pickDoorSpot({ top: fit(), dock: fit({ ok: false, tasks: 1 }), roomy: false }), 'top');
  assert.equal(pickDoorSpot({ top: fit({ ok: false }), dock: fit({ ok: false }), roomy: false }), 'dock');
});

test('手機橫式（矮）的條件和 CSS 一致：橫式、高度 500px 以下', () => {
  assert.equal(SHORT_LANDSCAPE, '(orientation: landscape) and (max-height: 500px)');
});
