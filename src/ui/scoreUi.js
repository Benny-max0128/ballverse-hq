// 第 6C 階段：比分大螢幕的面板與文字版（DOM）。內容來自 data/scoreView.js，和牆上的 3D 螢幕是同一份。
// 場次一律標示「手動更新／非即時」；外部連結只有合法 HTTPS 才出現，由使用者自己點開（新分頁），這裡不抓任何外部資料。
// 球隊名稱等資料一律用 textContent 寫入。

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== '') node.textContent = text;
  return node;
}

export const SCORE_TEXT = {
  title: '比分大螢幕',
  home: '主隊',
  away: '客隊',
  nav: '切換場次',
  previous: '上一場',
  next: '下一場',
  link: '開啟外部頁面 ↗\uFE0E', // FE0E：箭頭一律用文字樣式，不變成彩色表情符號
  linkNote: (host) => `在新分頁開啟 ${host}`,
  onWall: '（大螢幕目前顯示這一場）',
  hint: (text) => `※ ${text}`,
};

/** 外部連結：新分頁開啟，不把本頁交給對方（noopener），也不送出來源網址（noreferrer）。 */
function externalLink(game) {
  const link = el('a', 'score-link', SCORE_TEXT.link);
  link.href = game.liveUrl;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.setAttribute('aria-label', `開啟外部頁面：${game.home} 對 ${game.away}（新分頁，${game.host}）`);
  return link;
}

/**
 * 面板內容：兩隊與比分、節次／狀態／時間、提示與外部連結；‹ 第幾場 › 放在面板最下面那一列（和「關閉」同一列），
 * 各場內容高度不同時切換鈕的位置也不變，可以連續按。切換鈕固定不重建，按下後焦點留在原來的按鈕上。
 * @param {{ onStep: (delta: number) => void }} options
 */
export function createScoreUi({ onStep }) {
  const root = el('div', 'score');
  const nav = el('div', 'score-nav');
  nav.setAttribute('role', 'group');
  nav.setAttribute('aria-label', SCORE_TEXT.nav);
  const previous = el('button', 'score-step', '‹');
  const next = el('button', 'score-step', '›');
  previous.type = 'button';
  next.type = 'button';
  previous.setAttribute('aria-label', SCORE_TEXT.previous);
  next.setAttribute('aria-label', SCORE_TEXT.next);
  const position = el('p', 'score-position');
  nav.append(previous, position, next);
  previous.addEventListener('click', () => onStep(-1));
  next.addEventListener('click', () => onStep(1));

  const card = el('div', 'score-card');
  card.setAttribute('role', 'status');
  card.setAttribute('aria-live', 'polite');
  card.setAttribute('aria-atomic', 'true');
  const empty = el('p', 'score-empty');
  const extra = el('div', 'score-extra');
  root.append(card, extra, empty);

  function team(role, name, points) {
    const box = el('div', 'score-team');
    box.append(el('p', 'score-role', role), el('p', 'score-name', name));
    if (points !== '') box.append(el('p', 'score-points', points));
    return box;
  }

  return {
    root,
    nav,
    previous,
    next,
    /** @param {ReturnType<typeof import('../data/scoreView.js').scoreView>} view */
    update(view) {
      nav.hidden = view.total < 2;
      position.textContent = view.position;
      card.hidden = view.empty;
      empty.hidden = !view.empty;
      empty.textContent = view.empty ? `${view.emptyText}｜${view.notice}` : '';
      const { game } = view;
      if (!game) {
        card.replaceChildren();
        extra.replaceChildren();
        return;
      }
      const head = el('p', 'score-head');
      const badge = el('span', 'score-status', game.statusText);
      badge.dataset.status = game.status;
      head.append(badge);
      if (game.quarterText) head.append(el('span', 'score-quarter', game.quarterText));
      head.append(el('span', 'score-when', game.when));
      const teams = el('div', `score-teams${game.started ? '' : ' is-versus'}`);
      const middle = el('p', 'score-middle', game.started ? ':' : game.scoreText);
      teams.append(team(SCORE_TEXT.home, game.home, game.homeScore), middle, team(SCORE_TEXT.away, game.away, game.awayScore));
      const nodes = [head, teams];
      if (game.hint) nodes.push(el('p', 'score-hint', SCORE_TEXT.hint(game.hint)));
      card.replaceChildren(...nodes);
      extra.replaceChildren(...(game.liveUrl ? [externalLink(game), el('p', 'score-link-note', SCORE_TEXT.linkNote(game.host))] : []));
    },
  };
}

/** 文字版：列出全部場次（和大螢幕同一份），標出大螢幕目前顯示的那一場。 */
export function createScoreText({ title }) {
  const root = el('section', 'card score-text');
  root.setAttribute('aria-labelledby', 'score-text-title');
  let rendered = null;

  function gameItem(game, current) {
    const item = el('li', 'score-text-game');
    item.dataset.status = game.status;
    if (current) item.classList.add('is-current');
    const teams = el('p', 'score-text-teams');
    teams.append(el('span', '', `${game.home}（${SCORE_TEXT.home}）`), ' ', el('b', 'score-text-points', game.scoreText), ' ', el('span', '', `${game.away}（${SCORE_TEXT.away}）`));
    item.append(teams, el('p', 'score-text-meta', game.detail));
    if (game.hint) item.append(el('p', 'score-text-meta', SCORE_TEXT.hint(game.hint)));
    if (current) item.append(el('p', 'score-text-meta', SCORE_TEXT.onWall));
    if (game.liveUrl) item.append(externalLink(game), el('p', 'score-text-meta', SCORE_TEXT.linkNote(game.host)));
    return item;
  }

  return {
    root,
    /** 目前畫的是哪一份內容（測試用）。 */
    get rendered() {
      return rendered;
    },
    render(view) {
      if (rendered === view) return;
      rendered = view;
      const heading = el('h2', '', `${title}（${view.notice}）`);
      heading.id = 'score-text-title';
      if (view.empty) {
        root.replaceChildren(heading, el('p', 'score-text-empty', `${view.emptyText}｜${view.notice}`));
        return;
      }
      const list = el('ol', 'score-text-list');
      view.games.forEach((game, index) => list.append(gameItem(game, index === view.index)));
      root.replaceChildren(heading, list);
    },
  };
}
