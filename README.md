# BallVerse 總部

一個可在手機瀏覽器遊玩的原創 3D 等角辦公室遊戲，同時是 BallVerse 公司工作、任務與知識的互動總覽。玩家操控籃球玩偶「球球」，探索中央老闆室與數據、賽程、設計、影片、社群五個部門。

## 目前階段

第 1 階段：以純文字網頁呈現公司、五部門與任務，並建立資料檢查與部署流程。目前還沒有 3D 遊戲。最新狀態見 [PROGRESS.md](PROGRESS.md)。

**網址：** https://benny-max0128.github.io/ballverse-hq/

## 預計技術

- Vite、原生 JavaScript、Three.js、Web Audio API
- 靜態網站，部署於 GitHub Pages，最終階段加入 PWA
- 主要使用環境為 iPhone Safari 直式，同時支援電腦瀏覽器

## 本機執行

需要 Node.js 22（建議版本見 `.nvmrc`）。

| 指令 | 用途 |
|---|---|
| `npm ci` | 安裝鎖定版本的套件 |
| `npm run dev` | 啟動開發用網頁 |
| `npm run check` | 檢查公司資料 |
| `npm test` | 執行測試 |
| `npm run build` | 先檢查資料，再建置網站 |
| `npm run preview` | 預覽建置結果 |

## 更新公司資料

所有公司內容都在 [`public/company.json`](public/company.json)，格式見 `CLAUDE.md` 第 5 節。修改後執行 `npm run check`，有錯誤時會列出部門與欄位位置。

- 任務狀態只能是 `todo`（待辦）、`doing`（進行中）、`done`（已完成）。
- `updated` 填最後一次真的有進度的臺灣日期。
- 這個 Repository 是公開的，請勿寫入個資、報價或未公開事項。

## 文件

- [CLAUDE.md](CLAUDE.md)：開發規則、資料契約與安全約束
- [ROADMAP.md](ROADMAP.md)：第 0–7 階段的需求與驗收標準
- [PROGRESS.md](PROGRESS.md)：開發進度與驗證紀錄
- [IDEAS.md](IDEAS.md)：v1.0 之外的候選點子
