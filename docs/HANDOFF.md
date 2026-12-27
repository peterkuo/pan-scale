# pan-scale 專案交接

## 施工前查核與適用條件

- 查核日期：2026-12-25
- 規範依據：`../webapp-kit/AGENTS.md`、`docs/TASTE.md`、`design.md`、`languages.md`、`legal.md`、`publishing.md`（備援快照 `docs/WEBAPP-RULES.md`）。
- 目標裝置與情境：全裝置工具（行動裝置優先，並完整支援桌面 1280×800 與橫向 844×390）；無特殊硬體權限需求，100% 離線純靜態 SVG。
- 分享歸類（R053）：帶參數設定型工具，分享按鈕位於主頁倍率卡旁，僅編碼 `#a=...&b=...&d=...`，不含私人食材配方。
- 版號與署名（R042）：`version.js` 維持 `v001`，頁首純文字不可點選顯示 `v001 · Beta by TaiOne`；問號說明底部附 `查看 TaiOne 的其他應用程式 ↗` 指向 `https://peterkuo.github.io/webApps/`（另開分頁）。
- 語言與目錄名稱：完整 18 語系（`locales.js` 與 `tools/directory-names.json` 皆已填妥），支援自動偵測與 `?lang=`、`de` 長字與 `ar` RTL。

## 目標與檔案分工

- 核心功能：等比例描圖紙半透明圓形／方形／長方形烤模疊合盤、支援多模數量（`×1`–`×6`）、直接拖拉邊緣把手縮放、選配計入高度（容積倍率）、預設常用對照（`6″→8″`、`8″→6″`、`12″ vs 2×9″`、`8″○→8″□`、`6″○→18×8▭`）、食材克數同步換算與復原（Undo）Toast。
- 檔案：`index.html`、`style.css`、`app.js`、`locales.js`、`site.js`、`download.js`、`sw.js`、`version.js`、`versions.js`、`manifest.webmanifest`、`offline.html`、`icons/app-{180,192,512}.png`、`history/index.json`（`[]`）、`tools/*.mjs`、`LICENSE`。
- 資料保存：`pan-scale.language` 與 `pan-scale.state.v1`（`schemaVersion: 1`），所有 `localStorage` 讀寫皆包 `try/catch` 並具損毀 JSON 容錯。

## 單檔離線版與歷史版本

- 執行 `node tools/prepare-preview.mjs` 產生 `offline.html`（固定 `v001`、含完整 MIT `LICENSE`、除 R042 目錄連結外不含任何 `href`/`src`、不載入 `site.js`/`sw.js`/`versions.js`）。
- `v001` 為首版，`history/index.json` 為 `[]`。`tools/history.mjs` 已放寬僅允許 R042 的 `https://peterkuo.github.io/webApps/` 連結，其餘仍嚴格拒絕。

## 統計與隱私

- 正式站僅於 `https://peterkuo.github.io/pan-scale/` 及其 `index.html` 使用 GoatCounter（固定路徑 `/pan-scale/`、固定標題 `pan-scale`），排除網址參數、片段與配方。本機、離線與下載版不計數。

## 測試與驗收結果（2026-12-27 · v003 Wave 3 煙霧測試修復）

- `style.css`：於 `@media (max-width: 559px)` 將 `.stage-column` 由 `position: sticky` 改回 `position: static`，並於 `(max-width: 559px) and (min-height: 600px)` 採不重疊雙區垂直分割（預覽固定上方、`.controls-column` 獨立捲動），徹底消除 `#panTabOrig`／`#panTabTarget` 等控件捲到底部被 `section.stage-column` 遮擋，同時保留滑動調尺寸時預覽圖紙與倍率始終可見的體驗；重建 `offline.html`（`v003`）。
- 驗證結果：`stability-lint.mjs pan-scale` PASS（0 error / 1 warn）、`node --test tools/verify.mjs`（19/19 PASS）、`stability-smoke.mjs pan-scale`（8/8 gates）。

## 測試與驗收結果（2026-12-26 · v002 REVIEW 修繕）

- 依 `docs/REVIEW.md`（原評分 79）完成全部 5 項功能 Bug 與 Top 3 高槓桿升級修繕，並進版至 `v002`（重建 `offline.html`）：
  1. **多模拖拉與輸入手感**：重寫 `startDrag()` 改採起始比例尺與外緣偏移係數（`factorX`/`factorY`）增量換算，拖拉中鎖定最大基準比例尺防飄移、放開自動置中；SVG `.drag-hit` 半徑放大至 `26`（手機實際 `≥44px`），`.ing-del-btn`／`.step-btn`／`.preset-chip` 達 `44px`；`stepDim()` 改為 `cm` 步進 `1`、`in` 與高度 `h` 步進 `0.5` 且整倍數對齊；`bindDimInput()` 不再於輸入首碼瞬間 clamp 閃爍；移除數字欄 `datalist`；`rect` 鍵盤方向鍵支援 `↑/↓` 調長、`←/→` 調寬。
  2. **手機端不失明配置與焦點重設**：`<560px` 將 `.stage-column` 改為精簡置頂 sticky 預覽（含即時倍率與原→目標膠囊條），並以「原烤模／目標烤模」分段頁籤（`.pan-tabs`）一次展開一張編輯卡，解決滑動調尺寸時看不到圖紙與倍率的問題；移除重複的 `#preset8to6`、`#presetLoaf` 補標 `18×8 cm`；`#shareBtn` 降回描邊鈕，將主強調色還給 `#copyRecipeBtn`（複製換算配方）。
  3. **烘焙實戰細節與規範合規**：`bindPreset()` 保留既有 `state.useDepth` 高度模式；`sanitizeIngredients()` 允許清空食材後重載維持空清單不復活；食材卡底部新增總重加總列（`#ingTotalRow`）與多模（`target.count > 1`）每模均分提示（`#ingPerPanNote`），並同步納入複製配方文字與 18 語系（`locales.js`）；`#toast` 升級為 `popover="manual"` Top Layer（R098）。
- 驗證結果：
  - `node tools/prepare-preview.mjs`：`Preview v002`（`version.js` 進版 `v002`、`offline.html` 重建完成）。
  - `node --test tools/verify.mjs`：19/19 PASS。
  - `node ../webapp-kit/tools/stability-lint.mjs pan-scale --strict`：PASS（0 error, 0 warn）。
  - `node ../webapp-kit/tools/stability-smoke.mjs pan-scale`：PASS（5/5 gates）。

## 測試與驗收結果（2026-12-25）

- `node --test tools/verify.mjs`：19/19 PASS。
- `node ../webapp-kit/tools/stability-lint.mjs pan-scale --strict`：PASS（0 error, 0 warn）。
- `node ../webapp-kit/tools/stability-smoke.mjs pan-scale`：PASS（5/5 gates）。
- 無頭瀏覽器互動 QA：初始 `6″→8″ = ×1.78`（低筋麵粉 `178 g`）、`12″ vs 2×9″ = ×1.13`（3 圓）、`8″○→8″□ = ×1.27`、`6″○→18×8▭ = ×0.79`、互換、計入高度容積 `×2.37`、把手拖拉縮放、食材增刪復原 Toast、重設復原 Toast、`?` 開說明與 R042 連結、`de`/`ar`（RTL）於 `1280×800` / `390×844` / `844×390` 無水平溢位、hash 還原、`file://offline.html` 可用，0 `console.error` / 0 `pageerror` / 0 HTTP 錯誤。
- 視覺截圖已檢視桌面與手機繁中版面；iOS/Android 實機頂端模糊與觸控手感列為 Beta 後續待實測項目。

## 發布與清單狀態

- Local 測試清單：已登記 `pan-scale`（`烤模尺寸疊合盤`）至 `catalog.local`。
- GitHub 公開儲存庫／Pages／公開目錄投遞箱：待 `gh-throttle` 冷卻解除後執行建倉、推送、啟用 Pages 與投遞 `directory-queue`。

## 開發、預覽與發布指令

```sh
node tools/icons.mjs
node tools/prepare-preview.mjs
node --test tools/verify.mjs
node tools/preview.mjs
node ../webapp-kit/tools/publish-app.mjs pan-scale --publish --queue
```
