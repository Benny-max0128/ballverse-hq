// 公司介紹（唯讀）：總管的打字機說完使命後顯示。文字一律用 textContent 寫入。
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export const INTRO_TEXT = {
  heading: '公司介紹',
  rows: { name: '公司', mission: '使命', owner: '老闆', manager: '總管' },
  departments: '五個部門與部門長',
  leader: '部門長',
};

/** @param {{ onChange?: () => void }} [options] */
export function createCompanyIntro({ onChange } = {}) {
  const root = el('div', 'company-intro');
  root.hidden = true;
  root.setAttribute('role', 'group');
  root.setAttribute('aria-label', INTRO_TEXT.heading);
  root.tabIndex = 0;

  return {
    root,
    get visible() {
      return !root.hidden;
    },
    show(model) {
      const list = el('dl', 'intro-list');
      for (const key of ['name', 'mission', 'owner', 'manager']) {
        const row = el('div', `intro-row intro-${key}`);
        row.append(el('dt', '', INTRO_TEXT.rows[key]), el('dd', '', model[key]));
        list.append(row);
      }
      const departments = el('ul', 'intro-departments');
      for (const department of model.departments) {
        const item = el('li', 'intro-department');
        item.append(el('span', 'intro-dept-name', department.name), el('span', 'intro-dept-leader', `${INTRO_TEXT.leader}：${department.leader}`));
        departments.append(item);
      }
      root.replaceChildren(list, el('h3', 'panel-subhead', INTRO_TEXT.departments), departments);
      root.scrollTop = 0;
      root.hidden = false;
      onChange?.();
    },
    hide() {
      const was = !root.hidden;
      root.hidden = true;
      root.replaceChildren();
      if (was) onChange?.();
    },
  };
}
