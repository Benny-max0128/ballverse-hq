import assert from 'node:assert/strict';
import { test } from 'node:test';
import { intersects, placeLabels } from '../src/ui/labelLayout.js';

const FULL = { w: 130, h: 50 };
const COMPACT = { w: 72, h: 30 };
const item = (id, x, y) => ({ id, anchor: { x, y }, full: FULL, compact: COMPACT });
const inside = (rect, viewport, margin = 8) =>
  rect.x >= margin && rect.y >= margin && rect.x + rect.w <= viewport.width - margin && rect.y + rect.h <= viewport.height - margin;

function assertValid(result, viewport, protectedRects = []) {
  const rects = [...result.placements.values()].map((placement) => placement.rect);
  for (const rect of rects) {
    assert.ok(inside(rect, viewport), `超出畫面：${JSON.stringify(rect)}`);
    for (const blocked of protectedRects) assert.ok(!intersects(rect, blocked), '遮到受保護區域');
  }
  for (let i = 0; i < rects.length; i += 1) {
    for (let j = i + 1; j < rects.length; j += 1) assert.ok(!intersects(rects[i], rects[j]), '名牌重疊');
  }
}

test('空間足夠時使用完整名牌，彼此不重疊且在畫面內', () => {
  const viewport = { width: 1280, height: 800 };
  const items = [item('a', 300, 300), item('b', 320, 310), item('c', 900, 500), item('d', 340, 330)];
  const result = placeLabels({ items, viewport });
  assert.equal(result.mode, 'full');
  assert.equal(result.ok, true);
  assertValid(result, viewport);
});

test('錨點靠近畫面邊緣時，名牌仍完整留在畫面內', () => {
  const viewport = { width: 390, height: 844 };
  const items = [item('a', 2, 100), item('b', 388, 840), item('c', 195, 70)];
  const result = placeLabels({ items, viewport });
  assert.equal(result.ok, true);
  assertValid(result, viewport);
});

test('避開主視覺道具與頂部列', () => {
  const viewport = { width: 390, height: 844 };
  const protectedRects = [{ x: 0, y: 0, w: 390, h: 60 }, { x: 150, y: 380, w: 90, h: 80 }];
  const items = [item('a', 195, 420), item('b', 195, 70)];
  const result = placeLabels({ items, viewport, protectedRects });
  assert.equal(result.ok, true);
  assertValid(result, viewport, protectedRects);
});

test('完整名牌放不下時改用精簡名牌（只留名稱）', () => {
  const viewport = { width: 300, height: 140 };
  const items = [item('a', 70, 40), item('b', 230, 40), item('c', 70, 100), item('d', 230, 100)];
  const result = placeLabels({ items, viewport });
  assert.equal(result.mode, 'compact');
  assert.equal(result.ok, true);
  assertValid(result, viewport);
});

test('指引線不穿過其他名牌、也不互相交叉', () => {
  const viewport = { width: 390, height: 600 };
  const items = ['a', 'b', 'c', 'd', 'e', 'f'].map((id, i) => item(id, 150 + (i % 3) * 45, 280 + Math.floor(i / 3) * 40));
  const result = placeLabels({ items, viewport });
  assert.equal(result.ok, true);
  assertValid(result, viewport);
  const segments = items
    .map((it) => ({ it, placement: result.placements.get(it.id) }))
    .filter(({ placement }) => placement.leader)
    .map(({ it, placement }) => {
      const r = placement.rect;
      const to = { x: Math.min(Math.max(it.anchor.x, r.x), r.x + r.w), y: Math.min(Math.max(it.anchor.y, r.y), r.y + r.h) };
      return { id: it.id, from: it.anchor, to };
    });
  const cross = (p1, p2, q1, q2) => {
    const o = (a, b, c) => Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
    return o(q1, q2, p1) * o(q1, q2, p2) < 0 && o(p1, p2, q1) * o(p1, p2, q2) < 0;
  };
  for (let i = 0; i < segments.length; i += 1) {
    for (let j = i + 1; j < segments.length; j += 1) {
      assert.ok(!cross(segments[i].from, segments[i].to, segments[j].from, segments[j].to), '指引線交叉');
    }
  }
});

test('真的放不下時仍回傳精簡名牌並標示 ok=false', () => {
  const viewport = { width: 120, height: 60 };
  const items = [item('a', 40, 30), item('b', 80, 30), item('c', 60, 30)];
  const result = placeLabels({ items, viewport });
  assert.equal(result.mode, 'compact');
  assert.equal(result.ok, false);
  assert.equal(result.placements.size, 3);
});

test('手機直式預設使用精簡名牌；桌面與手機橫式先試完整名牌', async () => {
  const { preferredLabelModes } = await import('../src/ui/labelLayout.js');
  assert.deepEqual(preferredLabelModes({ width: 390, height: 844 }), ['compact']);
  assert.deepEqual(preferredLabelModes({ width: 320, height: 568 }), ['compact']);
  assert.deepEqual(preferredLabelModes({ width: 844, height: 390 }), ['full', 'compact']);
  assert.deepEqual(preferredLabelModes({ width: 1280, height: 800 }), ['full', 'compact']);
  assert.deepEqual(preferredLabelModes({ width: 820, height: 1180 }), ['full', 'compact']);
});

test('指定只用精簡名牌時，即使空間足夠也不顯示完整名牌', () => {
  const viewport = { width: 1280, height: 800 };
  const result = placeLabels({ items: [item('a', 300, 300), item('b', 900, 500)], viewport, modes: ['compact'] });
  assert.equal(result.mode, 'compact');
  assert.equal(result.ok, true);
  assertValid(result, viewport);
});
