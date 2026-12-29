import { defineConfig } from 'vite';

// GitHub Pages 的專案網站位於 https://<帳號>.github.io/ballverse-hq/，
// 所以資產與 company.json 都要以這個路徑為基準。repo 改名時須同步修改。
export default defineConfig({
  base: '/ballverse-hq/',
});
