# Editor Studio

PixelSpace 與 CorgiSpace 共用這個編輯模組。開啟一般筆記後，按編輯工具列上段落選單旁的雙欄圖示，或執行 `Workspace: Editor Studio`。

## 雙欄排版

先選取文字，就能把選取內容放入左欄。未選取時會在游標處新增雙欄。兩欄都需要有內容。儲存後仍是 Markdown，原始格式如下。

````markdown
```studio-columns
**規劃**
* 設定目標
---column---
**驗收**
* 記錄結果
```
````

用 SilverBullet 的原始碼模式修改區塊內容。螢幕寬度不超過 600px 時，先顯示左欄，再顯示右欄。兩欄是同一篇筆記內的排版，無法各自開啟不同檔案。為避免意外執行，欄內的動態運算式、嵌入和其他程式區塊不會被執行。

## 同步區塊

搜尋來源筆記，選整篇或一個以 # 開頭的章節，插入原生 `![[來源筆記#章節]]`。在來源修改內容，引用頁會依 SilverBullet 的同步與更新機制重新顯示。變更章節標題後請檢查原有引用。來源搜尋排除目前頁面、Library、回收桶與保留字元路徑。

## 模板中心

選擇會議紀錄、每日筆記、專案規劃或技術排錯，可先編輯預覽再插入。已有反白文字時，模板與同步引用會插在反白內容之後。要使用自訂模板建立新頁，選「用原生模板建立新筆記」。

## 留言與版本

執行 `Workspace: Comments` 可直接開啟側欄。點選留言跳到原文，按「回覆」會在同一段 Markdown 留言中寫入帶有時間的文字。原生新增留言後可按「更新」。側欄在換頁時自動刷新。如果原文已變動，請先複製未送出的草稿再刷新。

「本頁版本歷史」、「工作區版本歷史」、「建立快照」沿用 SilverBullet 原生版本功能與權限。只有使用者主動操作時才會建立快照或還原版本。

## SVG 與 HTML 圖形

在一般筆記選「插入 → SVG 向量圖」或「HTML + CSS 圖」。也可以從 Editor Studio 加入，或貼上以下任一段 Markdown。

````markdown
```svg
<svg viewBox="0 0 600 120" xmlns="http://www.w3.org/2000/svg">
  <rect x="20" y="20" width="180" height="80" rx="14" fill="var(--accent)"/>
  <text x="110" y="68" text-anchor="middle" font-size="22" fill="var(--bg)">Client</text>
  <path d="M200 60 H390 M378 48 L390 60 L378 72" fill="none" stroke="var(--fg)" stroke-width="3"/>
  <text x="470" y="68" text-anchor="middle" font-size="22">Server</text>
</svg>
```

```html-diagram
<style>
.layers { display:grid; gap:16px; padding:24px; text-align:center }
.layers div { padding:16px; background:var(--accent); color:var(--bg); border-radius:12px }
</style>
<div class="layers" data-height="290">
  <div>應用程式</div>
  <div>核心</div>
  <div>硬體</div>
</div>
```
````

點圖放大，在檢視視窗用加減按鈕調整比例，或切換全螢幕。編輯時從「⋯」選擇編輯原始碼、下載 SVG 或 PNG。修改後檢查預覽再套用。若原文已變動，請重新開啟。若已有相容的本機 codex-studio.js，可選「用 Codex 修改」選取整段圖形。確認後再手動送出，例如「保留標籤，把圖改成三欄，使用主題配色」。此整合需要側欄提供 openStudio 和 prepareDiagram。

SVG 請提供單一根元素和 viewBox，可用基本形狀、文字、漸層、路徑和內部標記。HTML 片段使用 CSS Grid 或 Flex，畫板固定寬 960，預設高 540。若底部被裁切，調高 data-height。自動配色可用 --bg、--fg、--accent。HTML 的 SVG 下載內含 foreignObject，其他繪圖程式未必支援，可改下載 PNG。

只允許繪圖用的元素與屬性。不要加入 JavaScript、事件、連結、外部資源、表單、嵌入式媒體或 Space 腳本。圖形以圖片隔離顯示。公開分享與靜態匯出使用 PNG 快照，CSS 動畫不會在快照裡播放。圖形無法轉換時請先修正原始碼再分享。

### Groovy 語法上色

在程式碼區塊的語言選單選擇 `groovy`，或直接輸入以下 Markdown。Jenkins Pipeline 和 Gradle Groovy DSL 也可以分別標記為 `jenkinsfile` 和 `gradle`。

````markdown
```groovy
def name = 'SilverBullet'
println "Hello, $name"
```
````

主題僅做詞法上色，不執行程式碼。編輯時的即時上色需要瀏覽器支援 CSS Custom Highlight API。閱讀、分享及匯出使用靜態上色。超過 100,000 個 UTF-16 單位的區塊會略過上色以維持效能。

### 摺疊區塊

輸入 `/toggle` 或從「段落與清單」選擇「摺疊區塊」。直接輸入標題，在標題末尾按 Enter 進入內文。點左側三角形或在標題按 Ctrl + Enter（Mac 用 ⌘ + Enter）可切換展開或收合。空區塊第一次點箭頭會新增內文列。

新區塊用 Markdown 清單儲存，保留標題開頭的 `▸`。收合狀態不寫入筆記，閱讀及分享預設展開。舊的 HTML details 區塊保留原樣。

```markdown
- ▸ 部署計畫
  - 執行測試
  - 核對版本
```
