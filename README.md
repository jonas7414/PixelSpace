# PixelSpace

區塊多選、分欄、頁籤與 Codex 草稿請見 [編輯操作指南](docs/EditorGestures.md)。

第三階段功能與離線 OCR 請見 [工作區操作指南](docs/Phase3.md)。
## 參考側欄與多篇問答

在筆記工具選單開啟參考側欄、多篇問答或批次歸檔。閱讀模式另有程式碼放大、換行及 JSON 格式化。請參閱[操作與限制](docs/StudyDesk.md)。

## 工作區搜尋與效能

按 Ctrl + Alt + K 搜尋目前 Space，或在「工作區設定 → 功能與效能」查看同步與版本、調整圖表載入及資料表分頁。詳見[操作說明](docs/WorkspaceHub.md)。

## 分享頁面外觀

分享頁的流程圖以 SVG 向量圖呈現，放大時文字和線條仍清晰。公開閱讀器先檢查圖形元素，再以獨立圖片顯示。舊的 PNG 快照仍可閱讀，重新分享或下次成功同步後即可取得向量圖。請先更新公開閱讀器，再更新兩套主題。

分享預覽和公開頁面共用表格、提示框、程式碼、圖片和待辦的顯示程式。程式碼區塊可顯示語言與基本的關鍵字、數字和字串顏色。舊快照缺少語言資訊時會保留純文字。公開頁直接顯示筆記內容。分享者可在分享視窗查看到期時間。

維護主題時執行 `scripts/sync_workspace.py` 或 `scripts/sync_editor.py` 會同步產生 `share/viewer.css` 和 `share/viewer.js` 的共用部分。可用 `python3 scripts/sync_reader.py --check` 檢查。部署時將這兩個公開檔案和兩套主題一起更新，公開服務不需讀取私人 Space。

分享閱讀頁沿用 PixelSpace 或 CorgiSpace 的明暗配色、正文寬度、標題層級與段落間距。新建立的分享會保留內建字型選項及 12 到 32 px 的字級。讀者裝置若缺少字型，瀏覽器會改用備用字型。勾選「包含本機圖片」後，圖片會保留指定寬度並在窄螢幕自動縮小。圖表以靜態圖片呈現，待辦框僅供閱讀。

舊快照沒有記錄的字型、字級或圖片尺寸無法還原。若需帶入目前外觀，請重新建立快照。同步連結會在下一次成功同步後帶入新設定。公開頁不載入筆記工具列、資料夾樹、私人設定或自訂腳本。

## 資料夾樹與子頁面

點選筆記分頁列最左側的資料夾樹圖示可開啟或收合導覽。選「⋯ → 新增子頁面」可在目前筆記下建立新筆記。例如在「專案」建立「進度」，新頁面會存放在「專案/進度」。

在「⋯ → 分享…」可開啟「包含直接連結的頁面」或「包含子頁面」，再逐頁勾選。候選清單限同一 Space 內可管理的筆記，包含本頁的直接 Wiki 連結、一般本機 Markdown 連結和目前路徑下各層子頁面。不會遞迴加入連結頁的其他連結。請在建立前核對預覽，包括原文中的連結文字。

多頁分享將內容放進同一份加密快照，讀者可展開各頁閱讀。共用一個到期時間及撤銷操作。只有單頁模式可啟用自動同步。

各層名為 `Config` 的筆記均排除，英文大小寫不影響判斷。建立多頁連結前，主題會重新檢查同一 Space 的選取清單、主筆記、所選頁面和實際嵌入的本機圖片。若檔案移動、內容不同、缺少可寫權限或連線失敗，請等同步完成再重新開啟分享，檢查預覽。已建立的快照不會因來源變更或權限收回而自動失效。如需停止公開，請撤銷連結。

驗證使用 SilverBullet 3.0.1 的 `/.fs/` 回應與 Service Worker 行為，從私人 Space 重新讀取檔案，僅在瀏覽器內比對摘要。這是逐檔驗證，最後讀取與建立分享之間仍可能有其他寫入。代理若移除權限或檔案類型標頭，驗證會中止。升級 SilverBullet 時請在專案根目錄執行以下隔離回歸測試。需安裝 Node.js、Playwright、Chromium、Python 3 和 SilverBullet 3.0.1，使用暫存目錄與本機連接埠 19832 至 19834。

```sh
SB_BIN=/path/to/silverbullet CHROMIUM=/path/to/chromium node tests/run_share_pages.mjs
BLOCK_SW=1 SB_BIN=/path/to/silverbullet CHROMIUM=/path/to/chromium node tests/run_share_pages.mjs
```

## 插入圖表

在空白行開啟「插入」，從「圖表」分類選擇流程圖、甘特圖、心智圖或時序圖。也可以輸入 `/flowchart`、`/gantt`、`/mindmap`、`/sequence`。右側「⋯ → 插入圖表」和 `/mermaid` 都會開啟四種圖表的選擇視窗。

在圖表右上角點「⋯ → 下載 PNG」或「下載 SVG」可將這張圖存到裝置。下載採用白底，直接在瀏覽器產生。

點選圖表右上角的「⋯ → 編輯原始碼」修改 Mermaid 範本。四種圖表均可從「⋯」選擇「AI 產生」或「拖曳編輯」。AI 只接收輸入的描述，先預覽再套用。套用會替換該圖表。

流程圖可直接拖曳節點。其餘圖表可拖曳預覽下方的清單，或選中一列後按上下方向鍵。甘特圖可在同一階段內排序有明確日期或相依關係的任務，心智圖會連同子項目移動同一父節點下的分支，時序圖分別排列參與者和訊息。若有進階語法或隱含排程，請使用「編輯原始碼」。

## v2.6.29 · 拖曳排序筆記區塊

在筆記編輯器按住左側六點把手，上下拖到指示線後放開。按 Esc 取消，移動後可用 Ctrl／⌘ + Z 復原。用 Tab 選到把手後，也可按 ↑ 或 ↓ 移動一格。

標題只移動標題本身。多行段落、清單、表格、引用與流程圖各自整塊移動。獨立成行的圖片可單獨排序，行內圖片跟著文字移動。頁首 YAML 保留原位。若程式碼圍欄尚未閉合，請先補齊再排序。

## 流程圖框選與快捷鍵

在流程圖「⋯ → 拖曳編輯」從畫布空白處拖出選框，碰到選框的節點會被選取。Shift 點選可增減節點，拖動任一選取節點即可整組移動。觸控裝置可勾選「框選」，取消勾選後可滑動畫布。

按「複製」再「貼上」會保留形狀、文字、相對位置，以及兩端都已選取的連線和標籤。副本有獨立的節點 ID。剪貼簿和最近 50 次操作的復原紀錄只保留在目前的編輯視窗內。每張圖最多 100 個節點、180 條連線，至少保留一個節點。

| 操作 | 畫布快捷鍵 |
|---|---|
| 全選、複製、貼上、直接建立副本 | Ctrl+A、Ctrl+C、Ctrl+V、Ctrl+D |
| 移動、加速移動 | 方向鍵、Shift + 方向鍵 |
| 新節點、連線、自動排列 | N、L、R |
| 編輯文字、選形狀、更新文字 | F2、S、Enter |
| 刪除選取項目 | Delete 或 Backspace |
| 復原、重做 | Ctrl+Z、Ctrl+Shift+Z |
| 放大、縮小、原始大小、符合視窗 | +、−、0、F |
| 套用、取消、顯示快捷鍵 | Ctrl+Enter、Esc、? |

macOS 使用 ⌘ 代替 Ctrl。文字輸入欄保留一般的編輯快捷鍵，按 Enter 更新後回到畫布。Esc 會先取消當前拖曳、連線或文字編輯，或收合快捷鍵清單。只有套用才會寫回筆記。

## v2.6.28 · 流程圖檢視縮放

在「⋯ → 拖曳編輯」下方按「−」或「＋」調整倍率，點百分比回到 100%，按「符合視窗」查看全圖。在畫布上按住 Ctrl 或 ⌘ 滾動可依滑鼠位置縮放。縮放只影響這次檢視，不改變儲存的節點座標。

## v2.6.27 · AI 流程圖分支檢查

產生流程圖時，AI 會依描述保留重試目的地和判斷條件。若同一步驟有兩條未標示條件的箭頭，一條形成迴圈，另一條指向「結束」等終點，預覽會提示你補充分支條件或重新產生。手動編輯的流程圖不受影響。套用前仍請核對每條路徑。

## v2.6.26 · 拖曳編輯流程圖

在可編輯筆記點流程圖右上角「⋯ → 拖曳編輯」。拖動節點改位置，點節點或箭頭可在下方改文字。選取起點，按「連線」再點終點即可新增箭頭。可新增或刪除節點、變更形狀，也能按「自動排列」。按「套用」才會將這張圖寫回筆記。取消會捨棄這次變更。

支援常見 Mermaid flowchart 和 graph、單向實線箭頭，以及矩形、圓角、判斷、圓形、起訖節點。子圖、自訂樣式、自迴圈等進階語法請使用「編輯原始碼」。變更文字或結構會重新整理 Mermaid 語法。拖曳座標保存在圖內的 %% ps-layout 註解，其他 Mermaid 閱讀器可依自身規則自動排版。拖曳編輯全程在瀏覽器執行，不會呼叫 AI。

## v2.6.25 · AI 產生流程圖

在一般筆記選「插入 → 流程圖」，或輸入 /flowchart。點圖右上角的「⋯ → AI 產生流程圖」，描述步驟和分支，按「產生預覽」。確認後按「套用」只會替換所選圖的內容。也能從「⋯ → 編輯原始碼」手動調整，Markdown 仍使用 mermaid 程式碼區塊。

產生預覽會呼叫目前設定的 SilverBullet AI 模型，可能產生費用。主題只送出你的描述和格式指示，不附上整篇筆記或其他圖表。請勿輸入密碼或金鑰。若筆記在預覽期間變動，請重新開啟流程圖工具。渲染既有圖表不需要 AI。

## v2.6.24 · 同步分享

在 PixelSpace 或 CorgiSpace 的筆記工具列選擇「⋯ → 分享…」。預設仍是靜態快照，舊連結不變。若要讓讀者看到後續修改，勾選「自動同步」，確認預覽、是否包含圖片和期限，再建立新連結。只有支援同步的 [分享服務](share/README.md) 才會啟用此選項。

- 分享者在同一個 Space 透過新版主題成功儲存後，瀏覽器會更新該篇的有效同步連結。讀者頁面約每 5 秒檢查一次，無須重新整理。背景分頁可能較慢。
- 每個連結保留原本期限和圖片選擇。讀者只有閱讀權。若儲存時離線、關閉分頁、內含動態語法或不完整標記，讀者可能仍看到上一版。請排除問題後重新儲存。外部檔案變動、只替換附件或其他帳號編輯不會觸發同步。
- **分享綁定筆記路徑。移動、刪除、改名或重用路徑前請先撤銷。** 同一路徑後續儲存的內容可能公開給持有連結的人。撤銷或到期無法收回已下載的副本。

## v2.6.23 · 首頁從頂端開啟

PixelSpace 和 CorgiSpace 開啟首頁、重新整理或從筆記返回時，會從儀表板頂端開始。使用滾輪、觸控、滑鼠或鍵盤後，可自由捲動。一般筆記保留原有閱讀位置。更新各自的 Workspace.md 後重新整理。

## v2.6.22 · 限時分享

在 PixelSpace 或 CorgiSpace 編輯筆記時開啟「⋯ → 分享…」，檢查預覽後選擇 10 分鐘、1 小時、1 天、7 天或 30 天。圖片預設不分享。建立後請立即複製連結，關閉視窗後無法取回完整連結。可從同一筆記撤銷，移動或改名前請先撤銷。

讀者看到的是當下的唯讀快照，沿用分享者的主題配色。原筆記的後續修改不會同步。任何持有完整連結的人都能閱讀，期限與撤銷只限制後續下載，無法收回已讀取的副本。

開啟分享時會先檢查服務與登入權限。若顯示「分享路由未就緒」，建立按鈕會停用，修正路由後可直接按「重新檢查」。

需要另行啟動 [分享服務](share/README.md)。分享不會將筆記寫入 Public Space，無須解除唯讀限制。

## v2.6.21 · 貼上 Markdown 原始碼

兩套主題都可在一般筆記直接按 Ctrl + V（Mac 使用 ⌘ + V）貼上 README 原始碼。當剪貼簿同時提供 HTML 和純文字，且文字有多行標題結構、表格分隔列或程式碼圍欄時，主題優先插入原始文字，保留換行與縮排。

- 一般網頁的粗體、連結由 SilverBullet 轉成 Markdown。圖片檔沿用圖片上傳流程。
- 若只有 HTML、未辨識出 Markdown，或文字含 Space Lua、Space Script、Space Style 或動態運算式標記，仍交給原生貼上流程。若要強制使用純文字，先確認來源可信，再按 Ctrl + Shift + V。
- 更新 Editor.md 和 Workspace.md 後重新整理。此功能只處理新貼上的內容，不會改寫舊筆記。測試見 tests/markdown_paste.mjs。

## v2.6.20 · 從頁籤新增筆記

在 PixelSpace 或 CorgiSpace 編輯筆記時，點最後一個文件頁籤右邊的「＋」，輸入名稱後按 Enter，即可在目前筆記的資料夾建立空白筆記並切換到新頁籤。名稱不用加 .md。按 Esc 取消，同名筆記不會被覆寫。

頁籤過多時可以左右捲動，「＋」留在頁籤區右側。首頁和頁籤列已移除快速筆記，既有 Inbox/ 筆記不受影響。更新時請一併更新 Editor.md 和 Workspace.md。

## v2.6.19 · 直接貼上圖片

在 PixelSpace 或 CorgiSpace 的一般筆記中，將游標放到插入位置，截圖或複製圖片後按 **Ctrl + V**（Mac 使用 **⌘ + V**）。若已選取文字，圖片會取代選取範圍。無需輸入檔名。

- 圖片會存入該筆記同層的「附件」資料夾，使用獨立檔名。將游標移出圖片連結後，可用圖片右上角的「⋯」調整大小或裁切。
- 支援瀏覽器提供的 PNG、JPEG、GIF、WebP 和 AVIF 圖片檔，大小上限沿用 maximumDocumentSize。瀏覽器可能將剪貼簿圖片轉為 PNG。
- 網頁上請選「複製圖片」。有圖片檔時會優先使用剪貼簿內的圖片。若只有單張圖片的 HTML，支援內嵌點陣圖或 HTTPS 圖片。下載前會顯示來源網域，請只確認可信任的網站。若網站限制跨來源下載、需要登入或重新導向，請先另存圖片。純網址和混合文章仍交給 SilverBullet 處理。主題只在筆記內接收貼上事件，不主動讀取剪貼簿。
- 測試見 tests/image_paste.mjs 與 tests/image_drop.mjs，請使用獨立的測試瀏覽器與全新測試 Space。

## v2.6.18 · 待辦工具載入重試

首頁會按主題版本載入 projects.js。若第一次匯入失敗，會換用新的網址自動重試一次。若仍失敗，確認登入與網路正常後可按「重試」。重試只重載工具，不重送待辦修改。若顯示初始化錯誤，請重新整理頁面。請保留 Library/DashboardData/tasks.json。

## v2.6.17 · 繁體中文 / English

PixelSpace 和 CorgiSpace 的深淺色主題都預設使用繁體中文。從首頁「自訂首頁」旁，或筆記上方工具列的「⋯」選擇語言。切換會執行 System: Reload，在目前瀏覽器依 Space 與主題套件記住選擇。清除網站資料後會恢復預設值。

- 切換範圍包含首頁、專案待辦、資料夾、筆記工具列、匯出和圖片工具，以及部分 SilverBullet 預設按鈕與斜線指令。原生系統視窗、動態範本、第三方插件和部分錯誤訊息可能保留原文。
- 筆記、專案名稱、AI 回覆規則與模型設定保持原樣。升級時請完整更新套件與清單，包含新增的 Language.md，然後執行 System: Reload。
- To switch to English, choose **English** beside **自訂首頁** on the dashboard or in the editor’s **⋯** menu. Choose **繁體中文** to switch back.

## v2.6.16 · 首頁專案待辦

請一起更新主題套件清單、Workspace.md 和 projects.js。重新載入後，首頁的「待辦事項」預設排在資料夾上方。可在「自訂首頁」隱藏或調整順序。

- 沒有指定專案時，點收件匣的「＋ 待辦」。要分類時先點「＋ 專案」，再點該專案的「＋ 待辦」，輸入文字後按 Enter。
- 勾選方框完成，再點一次取消完成。卡片顯示已完成數／總數。點專案名稱可收合，點「隱藏已完成」可只看未完成項目。
- 專案旁的「⋯」可重新命名或刪除空專案。待辦旁的「⋯」可編輯內容、移動至其他專案或刪除。系統收件匣固定保留。按「更新」可重新讀取資料。
- Dashboard 待辦獨立儲存在各自 Space 的 Library/DashboardData/tasks.json，首次新增時建立。此檔案位於兩個主題套件之外，沿用該 Space 的權限。備份 Space 時請包含此檔案。
- 筆記內的 /checklist、/todo 和 Markdown 核取方塊只作用於筆記。Dashboard 不匯入、修改或建立任何待辦筆記。既有「專案待辦.md」保留原樣。
- 寫入前比對原始資料，偵測變更會停止並提示更新。跨裝置同時寫入仍受 SilverBullet 同步機制限制，建議避免同時修改。

測試見 tests/dashboard_projects.mjs 與 tests/project_format.test.mjs。瀏覽器測試需要一篇包含「筆記清單」的「專案待辦.md」測試筆記，會改寫測試資料，僅供全新的隔離 Space 使用。

## v2.6.14 · 回到首頁頂端

更新兩套主題各自的 Workspace.md 並重新載入。右上角 Index 按鈕及「Navigate: Home」會回到目前 Space 的首頁頂端。已在首頁時只捲回頂端，不新增瀏覽紀錄。一般筆記和瀏覽器上下頁仍沿用 SilverBullet 的位置記憶。已自訂該命令執行函式的 Space 保留原設定。

瀏覽器回歸測試見 tests/index_top.mjs。測試需在隔離 Space 開啟首頁並提供可捲動的 Scroll.md。

## v2.6.13 · 匯出 PDF 和 HTML

更新 PixelSpace 或 CorgiSpace 時，一起更新套件清單、Workspace.md、Editor.md、export.js，並保留 pele-1.13.0.js。重新載入後，在筆記工具列點「⋯ → 匯出…」，或在閱讀模式點「匯出本頁」。

- **PDF**　選擇 A4、A3 或 Letter，縮放比例可選 75%、90%、100%、125%。按「匯出」後在瀏覽器列印視窗選「另存為 PDF」。最後的檔名、頁首頁尾、縮放和紙張以瀏覽器設定為準。需要隱藏網址時，請取消列印頁首頁尾。
- **HTML**　下載可離線閱讀的單一檔案。本機 PNG、JPEG、WebP、AVIF 和 GIF 可嵌入，包含主題拖放圖片與同資料夾相對路徑。外部圖片、父目錄路徑與不支援的媒體請先轉成本機圖片。無法載入的本機圖片或圖表會提示確認。
- **匯出範圍**　取用目前編輯內容，可選擇是否加上筆記名稱和本機圖片。Mermaid 另轉成靜態圖，解析失敗時保留原始碼。核取方塊保留狀態。只處理單篇，不展開其他頁面或執行 Lua，動態內容可能顯示原始文字。分割閱讀時只匯出主頁。既有「列印 / PDF」維持原功能。
- **分享前檢查**　HTML 內嵌圖片包含原始檔資料，可能帶有拍攝資訊。請確認筆記文字、圖片及連結適合分享。

測試見 tests/export.mjs。在獨立 Chromium 測試 Space 建立「開發/附件/test.png」，開啟「開發/說明」，以 checkExport(page, outputPrefix) 驗證。測試會改寫該測試頁。PDF 使用 Chromium 列印引擎與 pdftotext 驗證。

## v2.6.12 · 斜線選單與待辦事項

PixelSpace 和 CorgiSpace 請同步更新各自的 Core.md、Editor.md 和 Workspace.md。重新載入後在一般筆記空白行輸入 `/`，點選「待辦事項」，或等選單反白後按 Enter。輸入文字後按 Enter 續列，空項目再按 Enter 結束。勾選狀態存在 Markdown 筆記內。選取多行用「段落 → 清單 → 待辦事項」可批次轉換，保留既有完成狀態和空行。

| 輸入 | 用途 |
| --- | --- |
| `/todo`、`/task`、`/checkbox` | 新增待辦或將文字行轉成待辦 |
| `/checklist` | 新增三項空白待辦，游標放在第一項 |
| `/done` | 在待辦內容後加空格再輸入，依 Space 設定切換此項狀態 |
| `/toggle` | 插入 details 摺疊區塊，展開效果取決於檢視器 |
| `/newpage` | 在目前資料夾命名、建立並開啟新筆記 |
| `/mermaid` | 選擇要插入的圖表 |

對照 [Notion 斜線指令](https://www.notion.com/help/keyboard-shortcuts)，SilverBullet 3.0.1 原有標題、項目清單、編號、引用、分隔線、表格、程式碼、提示框、日期和上傳。`/page` 在此保留原本的頁面連結功能。SilverBullet 的搜尋詞以英文為主，中文可直接點選。此版本未實作 Notion 資料庫檢視、跨頁同步區塊、協作通知及定時提醒。

瀏覽器測試見 tests/slash_tasks.mjs，在獨立的本機測試 Space 開啟內容為 hello 的「開發/說明」後執行 checkTasks(page)。

## v2.6.11 · 圖片縮放與裁切

PixelSpace 和 CorgiSpace 請同步更新各自的套件清單、Editor.md、Workspace.md 和 image-tools.js。重新載入後，在一般筆記編輯器將游標移出圖片連結，點圖片右上角的「⋯」。

- **調整大小**　拖曳預覽右下角或使用滑桿，按「套用」。以原生百分比寬度儲存，例如 `![[開發/附件/image-….png|60%]]`。可選 5% 至 100%，不改檔案。選「還原尺寸」可移除寬度。
- **裁切圖片**　拖曳四角調整範圍，拖曳框內移動，按「另存並套用」。瀏覽器會將選區另存成同資料夾的 crop-UUID.png，保留目前寬度，只更新這一處連結。動畫會轉成靜態影格。裁切上限為 3,200 萬像素，輸出仍受 maximumDocumentSize 限制。
- **復原**　按 Ctrl+Z 或 Cmd+Z 可復原連結。原圖、裁切副本都會保留，其他引用不受影響。存檔中切頁可能留下未引用的副本。
- 適用於 v2.6.9 起由主題拖入或貼入「附件」的圖片及其裁切副本。閱讀模式、外部網址和一般 Markdown 圖片不提供此選單。

瀏覽器測試 tests/image_edit.mjs 使用暫存 PNG。依 v2.6.9 的測試方式在全新隔離 Space 執行 checkEdit(page, root)，包含上傳、拖曳、重載、裁切、復原、窄螢幕取消、寫入失敗與筆記變更保護。

## v2.6.10 · Mermaid 圖表

在一般 Markdown 筆記使用「插入 → Mermaid」，或直接貼入語言為 mermaid 的程式碼區塊。將游標移出區塊即可顯示圖表，進入區塊可修改原始碼。閱讀模式也支援圖表。語法範例見 tests/vfs.mmd。

    ```mermaid
    flowchart TD
        U["使用者空間"] --> S["系統呼叫"] --> V["VFS"]
        V --> E["ext4"]
        V --> Y["sysfs"]
        V --> P["procfs"]
    ```

兩套主題各自包含 [Pele 1.13.0](https://www.npmjs.com/package/pele/v/1.13.0) 的 MIT 授權單檔模組。請一起更新套件清單、Core.md、Workspace.md 和 pele-1.13.0.js。首次使用圖表時從目前 Space 載入，無須外部繪圖服務。支援範圍及版面依 Pele 而定，部分 Mermaid.js 專有擴充可能無法顯示。註冊時若偵測到既有 Mermaid 程式碼區塊渲染器，編輯器沿用它。

模組來自 npm 的 pele@1.13.0 套件，將 LICENSE 以註解加在 dist/pele.js 前。原檔 SHA-256 為 37bea5005aa6d2dde929032ced5d2958cf642667cbc1fe675f9dfacf4ba15a51。tests/validate_editor.py 會檢查兩份隨附模組的完整性。

## v2.6.9 · 拖放圖片

PixelSpace 和 CorgiSpace 請一起更新各自的 Editor.md 和 Workspace.md。開啟可編輯的一般 Markdown 筆記，從電腦拖入一張或多張圖片。

- 放在正文會依放開位置插入。放在筆記工具列會依原本游標位置插入。多張圖以換行分隔，一次插入所有連結。
- 例如在「開發/說明」拖入圖片，原檔會存進「開發/附件/」，使用 image- 加隨機 UUID 命名，並以 SilverBullet 的圖片連結嵌入。根目錄筆記共用該 Space 根目錄的「附件/」。
- PNG、JPEG、GIF、WebP 和 AVIF 需瀏覽器可解碼。每張沿用 maximumDocumentSize 限制，預設 10 MiB。請將圖片與其他檔案分開拖入。檔案樹仍沿用原生操作，圖片貼上見 v2.6.19。
- 上傳期間若切頁或改動內容，會停止插入。部分寫入後中斷或復原連結，已存的附件仍保留。路徑含方括號、井字號或直線時不會自動產生連結。

瀏覽器回歸測試見 tests/image_drop.mjs。請只在隔離的 Chromium 測試 Space 執行，建立內容為 hello 的「開發/說明」並開啟，傳入 Playwright page 和 Space 根目錄呼叫 checkImageDrop。

## v2.6.8 · 筆記儲存狀態

PixelSpace 和 CorgiSpace 請一起更新各自的 Editor.md 和 Workspace.md。一般可編輯筆記沿用 SilverBullet 3.0.1 原生自動儲存。通常在停止輸入約一秒後寫入。主題只顯示狀態，不會額外寫入筆記或保存筆記副本。

- 編輯時顯示「待儲存」或「儲存中」。寫入十秒後仍未收到成功事件，顯示「儲存未確認」。請保留編輯頁，留意系統通知與重試結果。
- 圓形勾號旁顯示距上次儲存的時間，移到圖示上可查看日期與時間。切頁及重新整理後以該筆記的最後修改時間為準。若無可用時間，顯示「尚未儲存」。
- 勾號代表目前 Space 的寫入狀態。離線同步模式下仍需另外確認伺服器同步進度。
- 工具列監聽 editor:pageModified、editor:pageSaving、editor:pageSaved 和 cron:secondPassed。時間優先讀取 3.0.1 客戶端內部的 lastKnownDiskModified，缺少時改讀 currentPageMeta().lastModified。

## v2.6.7 · 筆記工具列

PixelSpace 和 CorgiSpace 請一起更新各自的 Editor.md 和 Workspace.md。編輯區寬度達 850 px 時，頁籤與格式工具合為一列。窄螢幕會把部分操作移至「⋯」。格式選單使用瀏覽器原生 Popover API。

- 「＋」在同一資料夾新增筆記。「筆記工具」整合本頁管理、目錄、閱讀、並排、知識工具、AI 工作區、筆記管理和專注。
- 「段落」包含標題、引用、清單和縮排。「插入」包含圖片、程式碼、表格和提示框。
- 「⋯」可調整字型、字級、色彩、進階工具和收合狀態。收合後按 Aa 展開。
- 工具圖示可懸停查看說明。點選選單外或按 Esc 關閉。反白工具列和頁籤仍可分別關閉。

## v2.6.6 · 首頁資料夾與筆記

兩套主題請一起更新各自的 Dashboard.md、Workspace.md 和 FolderActions.md。

- 在「資料夾」或「筆記」旁按「＋」，輸入名稱即可在目前瀏覽的層級建立項目。新筆記會直接開啟。空資料夾需要 Space 支援原生資料夾。
- 點卡片可進入資料夾或開啟筆記。按卡片右上角的「⋯」可重新命名資料夾，或編輯、重新命名、移動筆記。資料夾改名會要求確認，並保留獨立的同名筆記。
- 唯讀模式隱藏新增按鈕。新增名稱不含路徑或 .md，重名時不覆寫。

## v2.6.5 · 首頁冷啟動預覽

請一起更新兩套主題各自的 `Workspace.md` 和 `Dashboard.md`。SilverBullet 3.0.1 在首次同步與索引完成時都可能重建頁首。當 `client.pageListSource` 為 `listing`，首頁先顯示「正在建立首頁索引…」。索引完成觸發新一輪渲染時，直接顯示完整儀表板。無此屬性的環境沿用原本的渲染方式。

- 有首頁標記的頁面可在 `system:ready` 先顯示提示。提示掛在 `#sb-editor` 下，重建 page-top 時沿用同一個節點與計時器。儀表板索引掛載或切換頁面時會清理提示。缺少該容器或 MutationObserver 時，沿用頁內提示。
- 按「立即顯示」可提早查看現有資料。等候 10 秒後，若首頁元件已建立，也會自動嘗試顯示。原生頁首重繪時沿用備援內容，等索引版掛載後再換掉。
- 各 Space 的 clientStore 按主題保存上次索引的筆記數與頂層資料夾數，供下次等待時參考。此快取不含標題、路徑與內文，也不參與索引查詢。
- `tests/home_probe.mjs` 分別記錄提示與 page-top 內 `.jfi` 的首現時間，檢查提示是否被替換、重複或在交接前消失，並在索引出現後持續觀察至少 3.5 秒。
- 回退時使用 `4d55e04` 的同一套完整 Library，保留原本 Index page 與個人首頁設定。

### 首頁索引

兩套主題的內容查詢已解除區域變數對 index.contentPages 的遮蔽。請一起更新 Workspace.md 與 Dashboard.md。原生 View 儲存後使用現有事件刷新，舊轉接頁直接更新版面，兩者都不再探測 SpaceHomepage.md。

啟動時若 SilverBullet 3.0.1 客戶端的內部旗標 widgetReadyDispatched 明確為 false，原生首頁先不掛載，等待 [maybeDispatchWidgetsReady](https://github.com/silverbulletmd/silverbullet/blob/1a4e3ad61b2ae696cdb33790a7282b5a30a5e63d/client/client.ts) 觸發的 widget 重建。沒有此旗標時照常渲染。這可能推遲首次出現時間，需核對冷啟動結果。若仍有缺口，請保留取樣紀錄。

### 隔離測試

1. 在與 v2.6.2 相同的合成筆記 Space 等待索引完成。以相同的首頁排除條件比較直接查詢和 jonasKB.homeRows({}) 或 corgiSpace.homeRows({}) 的名稱集合，使用空清單排除備援。原測試資料預期 7 / 5。
2. 分別測試 Home、Team/Start 及套件原生首頁。停用外部轉接頁，儲存後確認只有一個儀表板，沒有 SpaceHomepage.md 404。再測試舊轉接頁單獨掛載。
3. 使用隔離、已登入的 Playwright 頁面，每次冷啟動建立新 context，在 goto 前安裝探針。首次出現 .jfi 起觀察 3500 ms，不要在這段時間點擊或切頁。F5 後可再次讀取。事件陣列依序為毫秒、page-top 數、儀表板數、索引數、外層節點序號、儀表板節點序號及啟動旗標。對照首次出現時間與缺口，DOM 取樣不等同實際可見畫面。

```js
import {installHomeProbe, readHomeProbe} from "./tests/home_probe.mjs";
await installHomeProbe(page);
await page.goto(homeURL);
console.log(await readHomeProbe(page));
await page.reload();
console.log(await readHomeProbe(page));
```

探針的合成測試可用 `node --test tests/home_probe.test.mjs` 執行，不能替代瀏覽器驗收。
## v2.6.2 · 預覽分支的原生首頁

修正 SilverBullet 3.0.1 實際首頁與 Lua 設定不同步的情況。優先採用 [Client.getIndexRef](https://github.com/silverbulletmd/silverbullet/blob/1a4e3ad61b2ae696cdb33790a7282b5a30a5e63d/client/client.ts)，其次讀取啟動設定的 indexPage，最後才使用 system.getConfig。前兩項依賴 3.0.1 客戶端內部實作。首頁判斷、編輯工具、刪除保護和 AI 候選使用相同的路徑。索引為空或查詢失敗時，以當前檔案清單暫列最近筆記，索引恢復後再以索引為準。暫列範圍可能和索引不同，沒有讀取筆記正文。

NAS 驗證請在隔離環境分別將 Index page 設成 Home 及 Team/Start，頁內只放對應標記，停用重疊轉接頁再測。比較冷啟動、重新載入與快速切頁。確認首頁不出現在可刪除清單，正常頁面不出現儀表板。若深色啟動再次出現 dispatch 例外，請保留去除敏感資訊的第一段堆疊。

測試請在各自的隔離 Space 更新完整 Library，確認來源為 `v2-workspace-preview`。下方 Install 區段的 main 是正式版。

| 套件 | 預覽安裝來源 | Index page |
| --- | --- | --- |
| PixelSpace | `github:jonas7414/PixelSpace@v2-workspace-preview/Library/Jonas/KnowledgeBase.md` | `Library/Jonas/KnowledgeBase/Home` |
| CorgiSpace | `github:jonas7414/PixelSpace@v2-workspace-preview/Library/Jonas/CorgiSpace.md` | `Library/Jonas/CorgiSpace/Home` |

兩套都使用 SilverBullet 3.0.1 原生 page-top View。更新後重新載入，確認「自訂首頁」旁顯示 v2.6.29。不要只複製 Dashboard.md，View 註冊與事件定義已移至 Workspace.md。

- 個人首頁可保留原文。僅將原有的行內儀表板運算式換成 PixelSpace 的 `<!-- pixelspace-home -->` 或 CorgiSpace 的 `<!-- corgispace-home -->`。適用於 Jonas/Home、Corgi/Home、Clay/Home 或各自的 Index page。保留舊運算式時仍走舊 widget，原生 View 會讓出位置。
- NAS 自有的 `Library/Jonas/SpaceHomepage.md` 不隨套件更新。若它也在同一頁掛載 View，先備份到 Space 之外，在隔離環境停用重疊的註冊再測。沿用自有 View 時，請讓 refreshOn 包含 `jonas.pixelSpace.foldersChanged` 或 `jonas.corgiSpace.foldersChanged`。使用共用 layout 的舊轉接頁另有儲存後局部更新。
- 驗收時先冷啟動首頁，再快速往返一般筆記。確認只有一份儀表板，點擊不露出運算式。隱藏和重排區塊後儲存，檢查立即生效、重載後保留、另一 Space 不變。實機閃爍須用瀏覽器確認。
- 回復時使用 v2.6 提交 `5384cfab3803c1149a1bd337d94d8905f977735f` 的完整 Library，並還原原有 Index page、轉接頁與個人首頁備份。

Minimal pixel-inspired workspace for SilverBullet 3.0: light/dark themes, animated desk, note statistics, folder cards and recently modified notes. CSS-only pixel art and gentle motion; no external assets or server changes.

## Install

In SilverBullet, open **Workbench → Libraries → Install** and enter:

```text
github:jonas7414/PixelSpace@main/Library/Jonas/KnowledgeBase.md
```

Select **PixelSpace Dark** or **PixelSpace Light** via `Theme: Select`. To set the Space default, use Workbench → Configuration → Appearance → Theme. Run `PixelSpace: Home` to open the native page-top dashboard. Set **Space settings → General → Index page** to `Library/Jonas/KnowledgeBase/Home` (without .md). Requires SilverBullet with page-docked `view.define` support.

To keep `Jonas/Home` as your index, replace only the old inline expression with the marker `<!-- pixelspace-home -->` as shown in examples/Home.md, then reopen the page. Other notes are untouched. For older builds or rollback, restore `${jonasKB.dashboard()}` in your personal home. The inline version can show source when clicked.

Enable the native folder tree with `Navigate: Tree`. Save your layout in Workbench → Configuration → Layout.

To update, open Workbench → Libraries → Check for updates → Update. If needed, run System: Reload.

Alternatively add the library catalog using the following Repository URI:

```text
github:jonas7414/PixelSpace@main/REPO.md
```

## Optional AI in both libraries

Install [justyns/silverbullet-ai](https://github.com/justyns/silverbullet-ai) separately and configure the provider in that plug. Run `AI: Connectivity Test` first. Update each installed library and run `System: Reload`. Select a PixelSpace or CorgiSpace theme and reopen the chat.

- Open **AI 助理** from either dashboard or the Westie / Corgi companion. The plug owns the right panel. Close the chat before switching to another mode. Reopen the companion if needed.
- The companion offers full screen, model and agent pickers, prompt templates and AI search when their commands exist. Search requires the plug's own embedding configuration. Templates must already exist. Use full screen on phones.
- Only the active theme styles the plug's chat panel, including conversations opened directly with `AI: Open Assistant`. This requires panel Space Styles and compatible upstream HTML. A changed plug layout may retain default styling. The plug's own command, history, approval dialogs and credentials stay under its control. No automatic note submission, additional provider, MCP server or Cloudflare exception is introduced. Sending content through the plug may share it with your configured provider.
- If the plug is absent, AI controls stay hidden. To revert the styling select a different theme and reopen chat. Each library installs independently. Maintain the shared adapter in `Library/Jonas/KnowledgeBase/AI.md`, run `python3 scripts/sync_ai.py`, then verify with `python3 scripts/sync_ai.py --check` and both validation scripts.

### 首頁資料夾索引

兩套 Dashboard 都能逐層展開資料夾。卡片顯示子樹檔案總數，清單只列目前層級。只有附件的資料夾也會列出，空資料夾不顯示。已使用獨立擴充的 Space 請先在隔離環境驗證，再於切換時停用舊的 `Library/Jonas/FolderIndex.md`，依上方 v2.6.2 說明確認 `Library/Jonas/SpaceHomepage.md` 是否也在同一頁掛載首頁。回滾時先還原舊 Dashboard，再啟用獨立索引。

### 筆記編輯工具列

更新目前 Space 的 Library，重新載入 SilverBullet 並選擇對應的 PixelSpace 或 CorgiSpace 深淺色主題。一般可編輯的 Markdown 筆記預設顯示上方工具列。拖曳反白文字時會顯示精簡工具列。首頁、Library、虛擬頁面和唯讀模式不顯示。到首頁的「功能欄」分別開關「上方工具列」和「反白工具列」。按「收合」只保留展開按鈕。手機可橫向滑動整列。

- 字型與 12–32 px 字級只套用到這台裝置上目前 Space 的編輯器。選「主題字型」及「預設字級」可還原。使用已安裝的字型，缺少時回退到系統字型，不下載外部字型。
- 段落可改正文與 H1–H6。選取文字可套用粗體、斜體、刪除線、標記及行內程式碼。清單、引用、縮排以行為單位。插入圖片使用附件路徑或網址，不自動上傳。表格與分隔線插在選取內容後。復原及重做使用編輯器原生命令。
- 若已載入 silverbullet-ai，可選取文字再按 AI 改寫、摘要、翻成繁中或解釋程式碼。確認後將選取內容送往目前設定的模型，可能產生費用。這些操作不啟用工具。預覽後再次確認才會替換。頁面或原文有變動時停止套用。敏感內容請勿傳送。
- 工具列依賴 SilverBullet 3.0.1 的瀏覽器 DOM。更新 Core 後請驗證滑鼠選取、中文輸入、窄螢幕、長文捲動及 AI 確認流程。兩套 Library 可獨立安裝。修改 KnowledgeBase/Editor.md 後以 `python3 scripts/sync_editor.py` 同步，執行 `python3 tests/validate_editor.py` 進行模擬測試。

### 功能欄

在功能欄切換 **窄版**（沿用 PixelSpace 960px、CorgiSpace 920px）與 **寬版**（填滿可用編輯區）。請先套用對應的深色或淺色主題。寬度由目前裝置的 Space 保存。

### 日常操作 v2.0 測試版

| 入口 | 用法 |
| --- | --- |
| 首頁「新增收藏」 | 選取筆記或資料夾，使用收藏旁的「⋯」置頂或取消收藏。置頂會移至首位。 |
| 筆記頁籤 | 自動加入開啟的筆記，最多保留 12 個路徑。共用同一編輯器，不會建立第二份草稿。關閉最後一個頁籤會回到首頁。功能欄可關閉頁籤列。 |
| 頁籤列「＋」 | 在目前資料夾建立筆記並開啟新頁籤。 |
| 頁籤列「目錄」 | 搜尋目前文件的 ATX 標題 H1–H6，略過開頭 YAML 和圍欄程式碼，選取後跳至該行。 |
| 頁籤列「閱讀」 | 以 SilverBullet 的 Markdown 渲染器顯示目前文字快照。關閉對話框返回原編輯器，不改檔案權限。 |
| 右鍵或「⋯」 | 在最近筆記、頁籤、收藏與首頁檔案列管理路徑。一般筆記支援複製、重新命名或移動。移動請填完整新路徑，不含 .md。使用 SilverBullet index 的 renamePageCommand，可能同步修改連結。資料夾只提供收藏、置頂與複製路徑。 |

收藏和頁籤依主題套件保存在目前裝置的 clientStore。從其他裝置改名不會更新本機記錄。一般筆記使用對應套件的深色或淺色主題才會掛載頁籤。

### 回收桶

只有這兩套主題的刪除入口會使用回收桶。原生檔案樹、其他插件、MCP 或 NAS 直接刪除的檔案不在範圍內。首頁與功能欄都能開啟「回收桶」。單篇模式只移動選定的 Markdown，保留附件。資料夾模式會包含附件，需輸入路徑確認。先離開要刪除的筆記。Library、設定、首頁、隱藏路徑、唯讀及系統檔案受保護。

每筆資料以原始位元組存入目前 Space 的 `PS-Recycle/<批次>/<摘要>/<原路徑>.psbin`。它會占用儲存與同步空間，其他有檔案權限的成員也能看到。此目錄非加密、非 NAS 備份。請保留備份，不要手動變更此目錄。整批複製後以 Web Crypto SHA-256 讀回比對，再逐一核對及移除來源。需 HTTPS 或 localhost，缺少必要 API 時會停止。資料夾即使已清空也可能在 NAS 上保留。還原前先檢查同名檔案，支援逐檔或同批還原。滿 30 天才提供手動永久清除，沒有自動刪除排程。

檔案操作並非原子交易。儲存空間不足、同步中斷、其他裝置同時修改時可能留下兩份或部分完成的批次。避免同時操作。發生問題請先檢查來源與回收桶，保留雙方，確認差異後再逐檔還原。回滾舊版前先還原所需內容，舊版沒有這個還原介面。

### 隔離驗收

兩個測試 Space 各使用對應 Library 和假資料，包含兩篇同檔名不同路徑的 Markdown、PNG 及 PDF。選取對應主題後重新載入。測試收藏與置頂、跨頁切換、關閉頁籤、新增筆記重名、程式碼內標題、閱讀返回與重新命名。確認切換裝置或 Space 沒有混用收藏。使用測試資料夾測回收及整批還原，以 SHA-256 核對附件，另在原位置新建同名檔確認停止還原。請勿在正式 Space 測永久刪除。

本機執行 `python3 scripts/sync_workspace.py --check`、`python3 scripts/sync_editor.py --check`、`python3 scripts/sync_ai.py --check` 及 `python3 tests/validate.py`、`python3 tests/validate_corgispace.py`、`python3 tests/validate_editor.py`。這些測試使用 Lua 和模擬 API，二進位測試使用可逆的測試摘要替身，無法驗證 NAS 同步或瀏覽器 Web Crypto。Workspace.md 與 FolderActions.md 由 KnowledgeBase 產生 CorgiSpace 副本，修改後執行 `python3 scripts/sync_workspace.py`。

### AI 設定

在 PixelSpace 或 CorgiSpace 的首頁按 **功能欄**，再展開 **AI 設定**。收合再展開會保留草稿，關閉或重建功能欄前請先儲存。右側面板只讀寫目前 Space。Jonas Notes 和 Clay Notes 需要分別更新主題和設定。使用前請備份設定頁。

| 展開區域 | 儲存位置 | 用法 |
| --- | --- | --- |
| 連線與預設模型 | `Library/justyns/AISettings.md` | 選擇預設模型。Gateway 限本機 `http://127.0.0.1:連接埠/api/v1`，只有服務確實更換連接埠時才修改。 |
| 模型清單與向量索引 | `Library/justyns/AIModels.md` | 每行一個模型 ID。新增後儲存並重開面板，再選為預設。移除前先切換預設模型。Gateway 必須允許該模型。啟用或更換向量模型可能傳送筆記並產生費用，開關不代表建索引進度。 |
| 個人資料與全域指令 | `Library/justyns/AIInstructions.md` | 編輯 `local rules` 文字，保留外層載入程式。首次更改「關於我」且檔案未定義該欄位時，會附加 userInformation 設定。 |

每區各自儲存。完成後按 **重新載入**，重開 **AI 設定** 按 **刷新 AI**，再開新對話核對模型。設定頁可由 Space 成員讀取，請勿在表單填寫金鑰。面板不顯示或編輯 apiKey、useProxy、fetchModels，也不修改插件。舊版 Library/Config 如果另有相同鍵，可能覆蓋這些設定，請確認只保留一份生效的設定。

支援 space-lua 內的直接字串、布林值、純字串模型表及 Lua 長字串。缺檔、動態運算、重複欄位或混合格式可能停用相關區域。只在三個檔案都不存在時沿用舊版個人化面板。寫入前再次比對原文，請避免同時從不同裝置修改同一頁。

## PixelSpace folder deletion and Westie

- Run `PixelSpace: Delete Folder` or use the dashboard's 刪除筆記或資料夾 action. Select an eligible folder, review the note/attachment counts, then type the exact path to move the folder contents to the recycle bin. Protected library/config/home/index files, non-writable files and currently open descendants are blocked. The file list is checked again before deletion. Empty physical directories are not explicitly removed.
- The dashboard includes a white pixel Westie alongside the original cat scene. Use `PixelSpace: Westie` or the dashboard's 功能欄 action to open a native right dock. Click the dog to hop, or use 暫停動畫 to disable its animation per device. The CSS routine cycles through idle, blink, walking poses and sleep, not actual activity tracking. System reduced motion is respected. No external assets.
- Back up your Space before deleting folders; the recycle bin shares the same storage. If any deletion fails, subsequent files are not deleted. The two libraries remain independent.

## Existing Jonas Knowledge Base installations

The package retains the existing internal page paths under `Library/Jonas/KnowledgeBase` to avoid breaking selected theme IDs or the existing `Jonas/Home` expression.

Back up the old library pages outside the Space before installing from the remote URI. If the existing locally copied library prevents installation, move only those old package files out of the Space first, then install via Workbench. Do not remove existing notes or the entire Library. Existing `Jonas/Home` can remain untouched.

The packaged dashboard is a Library page so fresh installations can open it immediately; a separate content page is optional.

## Uninstall

Change the default and device theme back first, restore the previous Index page and then remove PixelSpace in Workbench → Libraries. Existing regular content notes are not part of the remote manifest. Back up any local customizations before updating or removing the library.

## Development and validation

- `Library/Jonas/KnowledgeBase.md`: library manifest
- `Library/Jonas/KnowledgeBase/`: two themes, dashboard widget, dashboard page
- `REPO.md`: optional library catalog
- `examples/Home.md`: optional content homepage
- `tests/validate.py`: local checks using PyYAML and liblua5.4
- `VALIDATION.md`: limitations

Local mock Lua tests and style structural checks pass. Actual SilverBullet/browser rendering and live deployment require end-user verification. See the validation report. No user notes, credentials, or server configuration are included.

## CorgiSpace (independent library)

A separate cool slate-blue light/dark theme family, original CSS pixel-art corgi, optional docked
companion, note dashboard and device-only preferences. It does not require PixelSpace
or alter the original theme files, namespace, defaults, notes or server settings.

In **Workbench → Libraries → Install…**, enter:

```text
github:jonas7414/PixelSpace@main/Library/Jonas/CorgiSpace.md
```

Choose **CorgiSpace Light** or **CorgiSpace Dark** with Theme: Select. For a space-wide
default use Workbench → Configuration → Appearance → Theme. Open
`Library/Jonas/CorgiSpace/Home` or create a regular note `Corgi/Home` containing
`<!-- corgispace-home -->` and set that note as Index page. Use **Navigate: Tree**
for the native folder tree and **CorgiSpace: Companion** for the optional native
right sidebar (requires the SilverBullet 3.x view API). Close it using the native
panel controls; on small screens use the homepage instead.

Open `Library/Jonas/CorgiSpace/Settings` to name or hide the pet, set animation
frequency, local-time day/night scene, focus mode, or switch theme. These choices
are per device. Clicking the dog toggles a small pixel heart and a short hop (no text bubble).
Idle, blink, walking poses and sleep follow a decorative CSS loop, not monitoring
of actual keyboard input. Reduced motion is honored. No telemetry or external assets.

Update from Workbench → Libraries → Check for updates → Update. To uninstall, switch
away from CorgiSpace, close the companion panel, restore your previous Index page,
and remove only CorgiSpace in Libraries. Optionally use its Reset settings button
first. PixelSpace remains installed if it was installed separately.

Validation: see [CorgiSpace validation](CORGISPACE_VALIDATION.md). The separate
`tests/validate_corgispace.py` tests the package and Lua logic; pass `--browser PATH`
for additional browser fixture checks on a working Chromium installation.

### CorgiSpace interface-only navigation

The CorgiSpace library landing page now provides action buttons instead of
links to theme source. **CorgiSpace: Settings** opens an independent native
settings sidebar; the existing Settings page is a UI-only fallback.
**CorgiSpace: Home** opens the native page-top view on the packaged Home page.
The old virtual route `corgispace:home` remains available as a marker-only alias.

### CorgiSpace folder deletion

See the shared 回收桶 section above. CorgiSpace uses the same safeguards, retention policy, and restore format as PixelSpace within the current Space.

### v2.1 · 編輯與閱讀（預覽）

工具列「提示框」插入 Markdown 引用。「表格」支援每行有首尾管線的簡單表格，游標置於表格即可新增或確認移除末列、末欄。含反斜線、行內程式碼與不等寬表格會拒絕修改。「閱讀」可複製程式碼、顯示行號、點圖縮放與切圖，列印時在瀏覽器選另存 PDF。「並排」選第二篇，窄螢幕上下排列。縮放只影響預覽。

預覽分支的驗證使用 Lua 5.4、記憶體檔案與模擬 DOM。請在隔離的 SilverBullet 3.0.1 測試 Space 確認實際渲染、觸控與列印分頁。

### v2.2 · 知識工具（預覽）

在頁籤列或首頁收藏區點「知識工具」。相關筆記以關鍵字比對，完全重複以整篇正文比對，只讀取已儲存的候選。每次最多檢查最近 80 篇、單篇上限 128 KiB，略過 Library、隱藏路徑、回收桶、常見設定頁、含 space-lua 或 apiKey 的候選。結果最多顯示 12 筆，並非全庫查重。

資料夾問答會搜尋子目錄，每篇比對開頭 8000 字元，最多送出 4 段各 900 字元及路徑。分類和標籤僅建議，使用目前頁名及前 2400 字元。請在確認框逐一檢查內容，敏感資料請取消。模型引用需自行核對。需已設定 silverbullet-ai，使用當前 Space 的連線，工具調用關閉。用量只計此裝置的知識工具和編輯器選取文字請求次數與文字長度，不含其他聊天和索引。測試以模擬插件完成。

### v2.3 · 個人化首頁（預覽）

首頁「自訂首頁」能重排或隱藏資料夾、最近更新、56 天熱圖及專注計時，點儲存後生效。設定依裝置、Space 和主題套件分開。熱圖使用索引日期，每篇筆記只貢獻一次，點方格看日期與篇數。專注 25 分鐘、休息 5 分鐘，需手動切換。編輯時可從頁籤列點「專注」查看倒數，關閉面板保留截止時間，不會發出背景通知。輸入和儲存時寵物會短暫回應，遵守停止動畫和減少動態效果設定。

分支測試請用隔離 Space，匯入對應的一份 Library，兩者擇一。

- PixelSpace `github:jonas7414/PixelSpace@v2-workspace-preview/Library/Jonas/KnowledgeBase.md`
- CorgiSpace `github:jonas7414/PixelSpace@v2-workspace-preview/Library/Jonas/CorgiSpace.md`

本機驗證需 Python 3、PyYAML 和 liblua5.4.so.0，於專案根目錄執行以下命令。

```sh
set -e
for part in ai editor workspace; do python3 "scripts/sync_${part}.py" --check; done
for suite in tests/validate*.py; do python3 "$suite"; done
```

### v2.4 · 共用編輯核心

修改 KnowledgeBase/Core.md 後執行 python3 scripts/sync_workspace.py 產生獨立的 CorgiSpace 版本。各自安裝完整清單，避免混用不同版本的 Editor、Workspace、Core。編輯器「進階」提供段落排序（也可用上移下移）、圖片寬度、程式碼設定、摺疊、圖表與側邊目錄。輸入 / 可找主題群組。圖片請選完整 Markdown 圖片，用滑桿或拖曳控制鈕，尺寸和行號高亮由主題閱讀模式解讀註解。色彩與摺疊寫入 HTML，能否顯示取決於閱讀器的 HTML 支援。Mermaid 即時繪圖需要另裝相容的 Mermaid 或 Pele Library。頁籤使用 editor.open 還原位置。

### v2.5 · 筆記管理

功能欄或頁籤開啟「筆記管理」。關聯圖點周圍節點展開，點中央開啟。連結和清單提供滑鼠停留純文字預覽。版本差異需伺服器啟用 revisions。模板中心以不同名稱儲存新模板，同名更新，套用至游標或選取範圍。智慧資料夾可組合 in:Notes、after:2026-01-01、#tag 和一般文字，儲存後重開側欄顯示捷徑。設定留在本裝置。

按需掃描依路徑排序的前 300 篇，每篇最多 256 KiB。支援普通 Wiki 連結與 Markdown 連結，複雜錨點、相對路徑、同名檔案、程式碼及未讀頁面可能影響判讀。孤立、失效、未引用均為待檢查項目，請勿據此直接刪除檔案。

### v2.6 · AI 工作區

頁籤或功能欄點「AI 工作區」開啟右側面板。沿用目前 Space 的 silverbullet-ai.chat，停用工具呼叫。新面板和原生助理各自保留對話。沒有自動送出或自動持久化對話。一般對話帶最近四則訊息，每則最多 1800 字元。「目前頁」及「選擇範圍」使用已儲存內容，每次最多 8 篇、每篇前 1500 字元。標題建議讀取目前編輯內容，修改和 Log 分析只使用反白文字。送出前請檢查預覽，簡單欄位過濾無法識別所有秘密。

- 修改選取可逐段接受，空白行分隔數不同時整段核對。內容有變動會阻止寫入。
- 週報使用最近七天最新 8 篇。語意查重由模型比較選取片段，無需新建向量索引。歸檔限已存在的目錄與非目前編輯頁，保留檔名，最多列出 80 個候選目錄。確認路徑後逐筆搬移，有衝突即停，已完成的移動不會自動回滾。正式使用前請先備份並在隔離 Space 測試。
- 提示詞可新增、改寫、套用。對話需手動另存，最多 30 筆，可搜尋、改名、收藏、轉成 Inbox 純文字程式碼區塊或刪除。歷史保留提問與回答，可能包含私人資訊。
- 費用頁獨立計算新面板的請求次數。僅在本 Space 有 Gateway 匯出的 Library/justyns/GatewayUsage.json 時顯示帳務，亦可由各自 Space 的 gatewayUsage 函式提供相同資料。範例格式為 {"period":"2026-12","tokens":123,"cost_usd":0.001}。只提供該 Space 的彙總值，不可存金鑰。套件沒有部署 Gateway 匯出端，沒有來源時顯示未連接。

測試以 Lua 5.4、模擬 DOM、記憶體 Space 與假模型執行。NAS 實測請依序檢查原生 view、游標與拖曳、手機 RWD、模型登入與帳務、版本記錄、拋棄式測試筆記搬移。切勿用正式筆記做搬移測試。
