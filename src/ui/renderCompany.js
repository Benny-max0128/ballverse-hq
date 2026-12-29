// 所有 JSON 內容一律以文字節點放入畫面，不使用 innerHTML。

const STATUS = {
  todo: { label: '待辦', icon: '○' },
  doing: { label: '進行中', icon: '◐' },
  done: { label: '已完成', icon: '●' },
};

function el(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}

function renderTask(task) {
  const { label, icon } = STATUS[task.status];
  const iconNode = el('span', '', icon);
  iconNode.setAttribute('aria-hidden', 'true');

  const time = el('time', '', task.updated);
  time.dateTime = task.updated;
  const meta = el('p', 'task-meta', '更新日期：', time);
  if (task.where.trim()) meta.append(`　位置：${task.where}`);

  return el(
    'li',
    'task',
    el(
      'div',
      'task-head',
      el('p', 'task-title', task.title),
      el('span', `status status-${task.status}`, iconNode, ` ${label}`),
    ),
    meta,
  );
}

function renderDepartment(department) {
  const section = el(
    'section',
    'card department',
    el('h2', '', department.name),
    el('p', 'leader', `部門長：${department.leader}`),
    el('p', 'job', department.job),
    el('h3', '', '任務'),
    department.tasks.length > 0
      ? el('ul', 'tasks', ...department.tasks.map(renderTask))
      : el('p', 'empty', '目前沒有任務。'),
  );
  section.style.setProperty('--department-color', department.color);
  return section;
}

export function renderLoading(root) {
  const message = el('p', 'card notice', '正在載入公司資料…');
  message.setAttribute('role', 'status');
  root.replaceChildren(message);
}

export function renderError(root, error, onRetry) {
  const button = el('button', 'retry', '重新載入');
  button.type = 'button';
  button.addEventListener('click', onRetry, { once: true });

  const box = el('section', 'card notice', el('h1', '', '公司資料載入失敗'), el('p', '', error.message));
  box.setAttribute('role', 'alert');
  if (error.details?.length > 0) {
    const list = el('ul', '', ...error.details.map((detail) => el('li', '', detail)));
    box.append(el('details', '', el('summary', '', '查看問題細節'), list));
  }
  box.append(button);
  root.replaceChildren(box);
}

export function renderCompany(root, { company, departments }) {
  root.replaceChildren(
    el(
      'header',
      'company',
      el('h1', '', `${company.name} 總部`),
      el('p', 'mission', company.mission),
      el('p', 'people', `老闆：${company.owner}　總管：${company.manager}`),
    ),
    el('main', 'departments', ...departments.map(renderDepartment)),
  );
}
