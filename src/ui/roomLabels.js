// 浮動名牌（DOM）：讓手機在全景畫面也能清楚讀出部門名稱與部門長。
import { nearestPoint, placeLabels } from './labelLayout.js';

const SVG = 'http://www.w3.org/2000/svg';

export function createRoomLabels(layer, leaderLayer, content, order) {
  const labels = new Map();
  for (const id of order) {
    const sign = content.get(id);
    const label = document.createElement('div');
    label.className = 'room-label';
    label.dataset.room = id;
    label.style.setProperty('--room-color', sign.color);
    const name = document.createElement('span');
    name.className = 'room-label-name';
    name.textContent = sign.title;
    const leader = document.createElement('span');
    leader.className = 'room-label-leader';
    leader.textContent = sign.subtitle;
    label.append(name, leader);
    layer.append(label);
    labels.set(id, label);
  }

  function measure(label, compact) {
    label.classList.toggle('is-compact', compact);
    const size = { w: label.offsetWidth, h: label.offsetHeight };
    return size;
  }

  let last = null;

  /**
   * @param {{ anchors: {id,x,y}[], viewport: {width,height}, protectedRects: {x,y,w,h}[] }} input
   */
  function update({ anchors, viewport, protectedRects, avoidRects, rooms, modes }) {
    const items = anchors.map((anchor) => {
      const label = labels.get(anchor.id);
      return { id: anchor.id, anchor, full: measure(label, false), compact: measure(label, true) };
    });
    const result = placeLabels({ items, viewport, protectedRects, avoidRects, rooms, modes });
    leaderLayer.setAttribute('viewBox', `0 0 ${viewport.width} ${viewport.height}`);
    leaderLayer.replaceChildren();
    for (const item of items) {
      const label = labels.get(item.id);
      const { rect, leader } = result.placements.get(item.id);
      label.classList.toggle('is-compact', result.mode === 'compact');
      label.style.transform = `translate(${Math.round(rect.x)}px, ${Math.round(rect.y)}px)`;
      if (leader) {
        const end = nearestPoint(rect, item.anchor);
        const line = document.createElementNS(SVG, 'line');
        line.setAttribute('x1', item.anchor.x);
        line.setAttribute('y1', item.anchor.y);
        line.setAttribute('x2', end.x);
        line.setAttribute('y2', end.y);
        const dot = document.createElementNS(SVG, 'circle');
        dot.setAttribute('cx', item.anchor.x);
        dot.setAttribute('cy', item.anchor.y);
        dot.setAttribute('r', 3.5);
        leaderLayer.append(line, dot);
      }
    }
    last = result;
    return result;
  }

  return {
    update,
    setVisible(visible) {
      layer.hidden = !visible;
      leaderLayer.style.display = visible ? '' : 'none';
    },
    get lastResult() {
      return last;
    },
  };
}
