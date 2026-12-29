# BallVerse 總部

一個可在手機瀏覽器遊玩的原創 3D 等角辦公室遊戲，同時是 BallVerse 公司工作、任務與知識的互動總覽。玩家操控籃球玩偶「球球」，探索中央老闆室與數據、賽程、設計、影片、社群五個部門。

## 目前階段

第 2 階段（待 iPhone 實機驗收）：3D 等角總部，包含中央老闆室、五個部門、走道、大廳與室外半場。每間房以浮動名牌標示，桌面顯示部門名稱與部門長，手機直式只顯示部門名稱；右上角「文字版」可切換成純文字總覽，裝置無法顯示 3D 時會自動改用文字版。還沒有角色與操控（第 3 階段）。最新狀態見 [PROGRESS.md](PROGRESS.md)。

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

## 效能檢查

網址後面加上 `?debug`（例如 `https://benny-max0128.github.io/ballverse-hq/?debug`）會在左下角出現效能面板：

- **靜態按需渲染**：畫面不動時不重畫，只顯示繪製次數、繪製呼叫與三角形數，不能代表角色移動時的流暢度。
- **連續渲染 10 秒測試**：每格都重畫並重算陰影，模擬第 3 階段角色移動，量出平均與最低 FPS。測試期間請不要切換 App 或鎖定螢幕。
- **複製報告**：複製裝置、瀏覽器、畫面尺寸、GPU、載入時間與兩種測試結果，貼回給開發者即可。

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
