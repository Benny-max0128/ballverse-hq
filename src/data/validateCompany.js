// company.json 的檢查規則，依 CLAUDE.md 第 5、6 節。
// 網頁與 `npm run check` 共用同一份，因此不可使用 Node.js 或瀏覽器專屬功能。

export const DEPARTMENT_IDS = ['data', 'schedule', 'design', 'video', 'social'];
export const TASK_STATUSES = ['todo', 'doing', 'done'];
export const GAME_STATUSES = ['scheduled', 'live', 'finished'];

const FIELDS = {
  root: ['schemaVersion', 'company', 'departments', 'gameDays', 'games'],
  company: ['name', 'owner', 'mission', 'manager'],
  department: ['id', 'name', 'leader', 'color', 'job', 'where', 'tasks', 'canDo', 'improve', 'quiz'],
  task: ['id', 'title', 'status', 'updated', 'where'],
  quiz: ['id', 'q', 'options', 'answer'],
  game: [
    'id', 'date', 'time', 'homeTeam', 'awayTeam',
    'homeScore', 'awayScore', 'quarter', 'status', 'liveUrl',
  ],
};

const SENSITIVE_KEY =
  /phone|mobile|address|email|birth|studentid|password|secret|token|apikey|credential|price|budget|salary|income|cost|payment|電話|手機|地址|信箱|生日|學號|密碼|報價|預算|薪資|收入|成本|付款/i;

const SENSITIVE_TEXT = [
  [/[\w.+-]+@[\w-]+(\.[\w-]+)+/, 'Email'],
  [/(?<!\d)(09\d{2}|\+?886-?9\d{2})[- ]?\d{3}[- ]?\d{3}(?!\d)/, '手機號碼'],
  [/(?<!\d)\(?0[2-8]\d{0,2}\)?[- ]\d{3,4}[- ]?\d{4}(?!\d)/, '市話號碼'],
  [/\b(gh[pousr]_\w{20,}|github_pat_\w{20,}|sk-[\w-]{20,}|AKIA[A-Z0-9]{16}|AIza[\w-]{30,}|eyJ[\w-]{10,}\.[\w-]{10,}\.)/, '金鑰或 Token'],
];

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value.trim() !== '';
const isCount = (value) => Number.isInteger(value) && value >= 0;

/** 是否為真實存在的 YYYY-MM-DD 日曆日期。 */
export function isCalendarDate(value) {
  const match = typeof value === 'string' && /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [year, month, day] = match.slice(1).map(Number);
  if (year < 1000 || month < 1 || month > 12 || day < 1) return false;
  return day <= new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function isHttpsUrl(value) {
  if (/\s/.test(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch {
    return false;
  }
}

/**
 * 檢查整份公司資料。
 * @returns {{ path: string, departmentId: string | null, message: string }[]} 空陣列代表通過。
 */
export function validateCompany(data) {
  const errors = [];
  let departmentId = null;
  const fail = (path, message) => errors.push({ path, departmentId, message });

  // 確認是物件、欄位齊全、沒有契約以外的欄位。
  function checkShape(value, path, fields) {
    if (!isObject(value)) {
      fail(path, '必須是物件');
      return false;
    }
    for (const field of fields) {
      if (!Object.hasOwn(value, field)) fail(join(path, field), '缺少必要欄位');
    }
    for (const key of Object.keys(value)) {
      if (fields.includes(key)) continue;
      fail(
        join(path, key),
        SENSITIVE_KEY.test(key) ? '疑似敏感欄位，不可放進公開資料' : '不是資料契約允許的欄位',
      );
    }
    return true;
  }

  // 缺少的欄位已由 checkShape 回報，這裡不重複列出。
  function checkField(object, path, key, isValid, message) {
    if (!Object.hasOwn(object, key)) return false;
    if (isValid(object[key])) return true;
    fail(join(path, key), message);
    return false;
  }

  const checkText = (object, path, key) =>
    checkField(object, path, key, isText, '必須是非空文字');

  const checkArray = (object, path, key) =>
    checkField(object, path, key, Array.isArray, '必須是陣列');

  function checkTextList(object, path, key) {
    if (!checkArray(object, path, key)) return;
    object[key].forEach((item, index) => {
      if (!isText(item)) fail(`${join(path, key)}[${index}]`, '必須是非空文字');
    });
  }

  function checkId(object, path, seen) {
    if (!checkText(object, path, 'id')) return;
    if (seen.has(object.id)) {
      fail(join(path, 'id'), `ID「${object.id}」重複，已用於 ${seen.get(object.id)}`);
    } else {
      seen.set(object.id, path);
    }
  }

  const checkStatus = (object, path, allowed) =>
    checkField(
      object, path, 'status',
      (value) => allowed.includes(value),
      `狀態只能是 ${allowed.join('、')}`,
    );

  const DATE_MESSAGE = '必須是真實存在的日期，格式為 YYYY-MM-DD';

  // 所有文字內容都掃過一次常見敏感資訊；這只是輔助，不能取代人工覆核。
  function checkPrivacy(value, path) {
    if (typeof value === 'string') {
      for (const [pattern, label] of SENSITIVE_TEXT) {
        if (pattern.test(value)) fail(path, `內容疑似包含${label}，不可放進公開資料`);
      }
    } else if (Array.isArray(value)) {
      value.forEach((item, index) => checkPrivacy(item, `${path}[${index}]`));
    } else if (isObject(value)) {
      for (const [key, item] of Object.entries(value)) checkPrivacy(item, join(path, key));
    }
  }

  if (!checkShape(data, '', FIELDS.root)) return errors;

  checkField(data, '', 'schemaVersion', (value) => value === 1, '資料版本必須是數字 1');

  if (Object.hasOwn(data, 'company') && checkShape(data.company, 'company', FIELDS.company)) {
    for (const key of FIELDS.company) checkText(data.company, 'company', key);
  }

  const departmentIds = new Map();
  const taskIds = new Map();
  const quizIds = new Map();

  if (checkArray(data, '', 'departments')) {
    data.departments.forEach((department, index) => {
      const path = `departments[${index}]`;
      departmentId = isObject(department) && isText(department.id) ? department.id : null;
      if (checkShape(department, path, FIELDS.department)) {
        checkDepartment(department, path);
      }
      checkPrivacy(department, path);
      departmentId = null;
    });
    for (const id of DEPARTMENT_IDS) {
      if (!departmentIds.has(id)) fail('departments', `缺少部門「${id}」`);
    }
  }

  function checkDepartment(department, path) {
    checkId(department, path, departmentIds);
    if (isText(department.id) && !DEPARTMENT_IDS.includes(department.id)) {
      fail(join(path, 'id'), `部門 ID 只能是 ${DEPARTMENT_IDS.join('、')}`);
    }
    for (const key of ['name', 'leader', 'job']) checkText(department, path, key);
    checkField(
      department, path, 'color',
      (value) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value),
      '必須是六位十六進位色碼，例如 #2563EB',
    );
    for (const key of ['where', 'canDo', 'improve']) checkTextList(department, path, key);

    if (checkArray(department, path, 'tasks')) {
      department.tasks.forEach((task, index) => {
        const taskPath = `${path}.tasks[${index}]`;
        if (!checkShape(task, taskPath, FIELDS.task)) return;
        checkId(task, taskPath, taskIds);
        checkText(task, taskPath, 'title');
        checkStatus(task, taskPath, TASK_STATUSES);
        checkField(task, taskPath, 'updated', isCalendarDate, DATE_MESSAGE);
        checkField(task, taskPath, 'where', (value) => typeof value === 'string', '必須是文字，可留空');
      });
    }

    if (checkArray(department, path, 'quiz')) {
      const { length } = department.quiz;
      if (length < 3 || length > 5) fail(`${path}.quiz`, `每部門需要 3–5 題，目前有 ${length} 題`);
      department.quiz.forEach((quiz, index) => checkQuiz(quiz, `${path}.quiz[${index}]`));
    }
  }

  function checkQuiz(quiz, path) {
    if (!checkShape(quiz, path, FIELDS.quiz)) return;
    checkId(quiz, path, quizIds);
    checkText(quiz, path, 'q');
    checkTextList(quiz, path, 'options');
    const count = Array.isArray(quiz.options) ? quiz.options.length : 0;
    if (Array.isArray(quiz.options) && count < 2) fail(`${path}.options`, '至少需要兩個選項');
    checkField(
      quiz, path, 'answer',
      (value) => isCount(value) && value < count,
      count > 0 ? `答案索引必須是 0 到 ${count - 1} 的整數` : '沒有選項可對應答案索引',
    );
  }

  if (checkArray(data, '', 'gameDays')) {
    data.gameDays.forEach((day, index) => {
      if (!isCalendarDate(day)) fail(`gameDays[${index}]`, DATE_MESSAGE);
    });
  }

  if (checkArray(data, '', 'games')) {
    const gameIds = new Map();
    data.games.forEach((game, index) => {
      const path = `games[${index}]`;
      if (!checkShape(game, path, FIELDS.game)) return;
      checkId(game, path, gameIds);
      checkField(game, path, 'date', isCalendarDate, DATE_MESSAGE);
      checkField(
        game, path, 'time',
        (value) => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value),
        '必須是 24 小時制時間，格式為 HH:mm',
      );
      checkText(game, path, 'homeTeam');
      checkText(game, path, 'awayTeam');
      for (const key of ['homeScore', 'awayScore']) {
        checkField(game, path, key, isCount, '比分必須是非負整數');
      }
      if (checkField(game, path, 'quarter', isCount, '節次必須是非負整數')) {
        if (['live', 'finished'].includes(game.status) && game.quarter < 1) {
          fail(`${path}.quarter`, '進行中或已結束的比賽，節次至少為 1');
        }
      }
      checkStatus(game, path, GAME_STATUSES);
      checkField(
        game, path, 'liveUrl',
        (value) => value === '' || (typeof value === 'string' && isHttpsUrl(value)),
        '必須是空字串或合法的 HTTPS 連結',
      );
    });
  }

  // 部門內容已在上面連同部門 ID 一起掃描。
  for (const key of ['company', 'gameDays', 'games']) checkPrivacy(data[key], key);

  return errors;
}

/** 將一筆錯誤轉成可讀的一行文字。 */
export function formatError({ path, departmentId, message }) {
  const department = departmentId ? `[部門 ${departmentId}] ` : '';
  return `${department}${path || '（最外層）'}：${message}`;
}

function join(path, key) {
  return path ? `${path}.${key}` : key;
}
