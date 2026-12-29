import { execSync } from 'node:child_process';
import { defineConfig } from 'vite';

function buildId() {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA.slice(0, 7);
  try {
    // 有未提交的修改時會標示 -dirty，避免把本機測試版誤認為某個正式版本
    return execSync('git describe --always --dirty', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return 'local';
  }
}

// GitHub Pages 的專案網站位於 https://<帳號>.github.io/ballverse-hq/，
// 所以資產與 company.json 都要以這個路徑為基準。repo 改名時須同步修改。
export default defineConfig({
  base: '/ballverse-hq/',
  define: {
    __BUILD_ID__: JSON.stringify(buildId()),
  },
});
