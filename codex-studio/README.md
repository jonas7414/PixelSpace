# Codex Studio 斜線技能

新版請參考 [Codex Studio 2.0](v2/README.md) 及[安裝與回退](v2/ROLLBACK.md)。下列建置步驟只適用於舊版側欄。

此套件供已有 Codex Studio 側欄的 SilverBullet 網站使用。只安裝主題時不會自動新增 Codex 帳號或 MCP 連線。

## 輸入 / 選技能

在網頁 Codex Studio 的訊息欄開頭輸入半形 / 或全形 ／，用中文或英文縮小候選清單。按上下鍵移動，Enter 或 Tab 選取，Esc 收起。手機可點選。補上需求後按送出。一般對話提供可複製的 Markdown。要修改目前筆記請先切換到編輯並連接 MCP，審閱差異後再確認。

| 指令 | 技能 | 範例需求 |
|---|---|---|
| /svg | SVG 向量圖 | 畫出 VFS 與三種檔案系統的關係 |
| /html | HTML 圖卡 | 將系統分成應用、核心和硬體三層 |
| /flowchart | 流程圖 | 標記驗證失敗後的重試分支 |
| /sequence | 時序圖 | 比較用戶端、代理和伺服器的互動 |
| /mindmap | 心智圖 | 依主題整理這段課程內容 |
| /gantt | 甘特圖 | 依註明的期限與相依任務排程 |
| /animation | JS 動畫 | 每兩秒演示一個讀取階段 |
| /summary | 摘要 | 列出會議結論及未確認事項 |
| /polish | 潤稿 | 改善選取文字的可讀性 |
| /translate | 翻譯 | 翻成英文，保留程式碼 |
| /todo | 待辦清單 | 擷取行動項目並保留負責人 |
| /table | 比較表格 | 對照三個方案的限制 |
| /organize | 整理筆記 | 保留出處並合併重複段落 |

## 建置與測試

在本目錄執行。輸入為加入斜線選單前、已支援 guideFor 的側欄 JS。輸出需使用新檔名。每個 Space 分開建置，產物含站台專屬設定，請放在儲存庫之外。

```sh
python3 skills_build.py /path/to/original.js /path/to/updated.js
node --input-type=module --check < /path/to/updated.js
node check.mjs /path/to/updated.js
```

只對信任的本機側欄執行測試。check.mjs 會載入指定程式並驗證技能選取、提示長度與不同模式。安裝前先備份該 Space 的 Library/Jonas/codex-studio.js。更新後重新整理，從「AI → Codex」開啟側欄，測試選取、取消及編輯預覽。

技能來源為 skills/指令名稱/SKILL.md，候選順序與搜尋別名在 skills_build.py，介面在 slash.js 和 slash.css。修改後請從原始檔重新建置。選單只在訊息開頭出現。技能不會授予筆記權限，也不會自動送出。

## 側欄區塊升級

已有 13 個斜線技能的側欄可套用 inline.patch。先複製原檔到儲存庫外的空目錄，在該目錄執行下列指令。每個 Space 分別處理，僅使用信任的本機版本。若檢查失敗請停止，不要強制套用。

```sh
studio=/path/to/PixelSpace/codex-studio
cp codex-studio.js original.js
git apply --check "$studio/inline.patch" &&
git apply "$studio/inline.patch" &&
node --input-type=module --check < codex-studio.js &&
node "$studio/check-inline.mjs" original.js codex-studio.js
```

## 在目前筆記插入區塊

1. 將游標放到想插入的位置，或選取參考文字。先等筆記自動儲存。
2. 在 Codex Studio 選「插入區塊」，連接目前 Space 的 MCP，輸入要求或使用 / 技能。
3. 新區塊會插在游標行或選取範圍最後一行的下方。選取文字只作參考，會保留在筆記內。沒有選取時，只把該行前 600 個 UTF-16 單位作為筆記上下文傳給 Codex。MCP 仍會讀取筆記以核對版本。
4. 在編輯器旁的預覽卡檢查建議，按「套用」或「取消」。捲動後可按「定位預覽」。預覽不改動筆記，僅顯示基本標題、清單與程式碼，圖表和動畫顯示原始碼。筆記有變更時重新提出要求。
5. 要替換文字時選「編輯」。目前頁面支援逐處瀏覽建議，套用會一次提交全部修改。其他筆記與新筆記仍由側欄預覽。

非空白頁使用 MCP edit 和 dryRun，插入位置由側欄決定。完全空白的既有頁面無法提供 oldText，改用帶 ifRevision 的 write。遇到無法唯一定位的重複文字、程式碼圍欄內或 MCP 回傳截斷的頁面會停止。

一般對話最多帶入最近 10 輪。短問題優先使用約 4,000 字元的訊息預算，過長的歷史會節錄。本次問題會完整保留。後端仍會在完整回覆生成後才交付訊息。

## 逐段審查

適用於已套用 inline.patch 的側欄。先將各 Space 的側欄檔案複製到各自不受 Git 追蹤的私有工作目錄，再執行以下命令。請使用同一個 Space 的來源與目的檔，保留原檔以便回滾。產物含站台專屬設定，不要提交到主題儲存庫。

```sh
python3 -I -B "$studio/review_build.py" codex-studio.js reviewed.js
node --input-type=module --check < reviewed.js
node "$studio/check-review.mjs" < reviewed.js
```

建置工具拒絕覆蓋既有輸出、重複升級或未辨識的預覽流程。測試需設定 CHROMIUM 並安裝 Playwright，僅供信任的本機程式碼使用。測試使用合成建議及模擬 MCP。審查只適用於既有筆記的編輯模式，新建與游標插入保留原流程。
