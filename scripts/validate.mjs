// 用法：npm run check
// 也可指定其他檔案：npm run check -- <檔案路徑>
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { formatError, validateCompany } from '../src/data/validateCompany.js';

const file =
  process.argv[2] ?? fileURLToPath(new URL('../public/company.json', import.meta.url));

function stop(title, details) {
  console.error(`✗ ${title}`);
  for (const detail of details) console.error(`  - ${detail}`);
  process.exit(1);
}

let data;
try {
  data = JSON.parse(await readFile(file, 'utf8'));
} catch (error) {
  const reason = error instanceof SyntaxError ? 'JSON 格式錯誤' : '無法讀取檔案';
  stop(`${reason}：${file}`, [error.message]);
}

const errors = validateCompany(data);
if (errors.length > 0) {
  stop(`資料檢查失敗，共 ${errors.length} 個問題：${file}`, errors.map(formatError));
}

const taskCount = data.departments.reduce((sum, department) => sum + department.tasks.length, 0);
const quizCount = data.departments.reduce((sum, department) => sum + department.quiz.length, 0);
console.log(
  `✓ 資料檢查通過：${data.departments.length} 個部門、${taskCount} 項任務、` +
    `${quizCount} 題小考、${data.games.length} 場比賽`,
);
