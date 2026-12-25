# pan-scale 專案規則

此為獨立的 GitHub Pages Web App。先讀相鄰的 `../webapp-kit/AGENTS.md` 及其共用章節（無法存取時讀 [完整規則快照](docs/WEBAPP-RULES.md)），再依序讀本專案的 `README.md`、`docs/HANDOFF.md`、`docs/KNOWLEDGE.md`、`docs/RIGHTS.md`。使用繁體中文（台灣）溝通。

## 本專案定位與特有設定

- **顯示名稱**：繁中「烤模尺寸疊合盤」，英文「Pan Scale」，目前標記為 `v001 · Beta`（`version.js` 維持嚴格 `v001` 供 `sw.js` 解析，UI 頁首顯示 `v001 · Beta`）。
- **核心原則**：純 SVG 描圖紙感等比例疊合（原烤模／目標烤模共用同一 `pxPerCm` 比例尺）、支援圓形／方形／長方形與多模數量（`×1`–`×6`）、選配計入高度（容積倍率）、食材克數同步換算。
- **R053 分享二分歸類**：屬「帶參數設定型工具」，分享按鈕置於主頁倍率結果卡旁，僅編碼烤模尺寸／形狀／數量／高度模式至網址 `#` 片段，**絕不**將私人食材配方放入網址。
- **R042 署名與清單連結**：頁首純文字 `v001 · Beta by TaiOne`（不可點選但可選取複製）；問號說明底部附 `查看 TaiOne 的其他應用程式 ↗` 指向 `https://peterkuo.github.io/webApps/`（另開分頁），保留於瀏覽器、安裝版與 `offline.html`。
- **零依賴與離線**：零外部 CDN、零上傳、完整 18 語系 UI 與 `tools/directory-names.json`。
- **發布與目錄投遞箱**：`tools/publish.mjs` 支援 `WEBAPP_DIRECTORY_QUEUE=1`，公開目錄同步優先走投遞箱 `node ../webapp-kit/tools/publish-app.mjs pan-scale --publish --queue`。
