# 工作區第三階段 · 2.6.32

PixelSpace 和 CorgiSpace 共用以下操作。這版沒有新增背景工作或排程。

| 入口 | 操作 |
| --- | --- |
| Database Studio | 新增欄位可選網址或多標籤。標籤用逗號分隔並去重。數字欄會顯示篩選後的合計與平均，空值不列入。 |
| 首頁待辦 | 選未來七天可看今天至第六天。指定到期日後可選每日、每週或每月。手動勾選完成才產生下一筆，錯過的日期會略過。月底會縮至當月最後一天，之後恢復原日期。與 Markdown 清單分開。 |
| Project Studio | 新專案有里程碑欄位。既有專案可按「加入里程碑欄位」補上，會修改該專案結構。展開「里程碑與近期截止日」可查看篩選結果中各組的完成比例、最近未完成期限，並下載文字報表。 |
| 筆記工具 → 網頁剪藏 | 將游標放在一般段落，貼入標題、來源網址和純文字，核對預覽後插入。來源移除查詢參數及片段，含敏感資訊的路徑請自行刪除。不抓取網頁。 |
| 筆記工具 → 附件搜尋 | 搜尋 TXT、CSV、TSV、PDF、PNG、JPEG 檔名。前三者直接讀 UTF-8 內文，其餘可選下述索引。 |
| 分享 → 我分享的有效連結 | 依到期時間由早到晚排序，可篩選同步、快照或一天內到期，保留單筆撤銷確認。 |

## 手動製作私有附件索引

在本機準備 Node 22 以上、pdftotext 和可信的附件副本。請使用全新的私有工作目錄，在儲存庫根目錄執行以下範例，依實際 Space 路徑和檔名修改參數。

```sh
umask 077
tools=$(mktemp -d)
npm install --prefix "$tools" --ignore-scripts tesseract.js@6.0.1 @tesseract.js-data/eng@1.0.0 @tesseract.js-data/chi_tra@1.0.0
NODE_PATH="$tools/node_modules" node scripts/attachment-index.mjs /jonas-notes/ "$HOME/exports" "$tools/jonas.json" 圖片/demo.png 手冊.pdf
```

第一個參數需與瀏覽器的 Space 基底路徑一致，含前後斜線。Clay 請另建獨立副本與索引。只列明確指定的相對路徑，排除設定、隱藏檔及符號連結。圖片使用本機中英文字庫，PDF 只取文字層。任一檔失敗會中止，既有輸出不覆寫。

索引是含原文的私密 JSON，請放在 Space 與同步目錄之外。選擇自己產生的檔案，關閉視窗後需重新選取。瀏覽器比對路徑及當前檔案 SHA-256，內容改變時請重建。雜湊無法驗證索引作者。搜尋最多讀取 100 份內文、共 32 MiB，文字檔每份 1 MiB，圖片或 PDF 每份 8 MiB，索引上限 8 MiB。檔案多時可使用只含目標附件的匯出資料夾。

## 回歸測試

設定 SB_BIN 和 CHROMIUM 指向隔離測試用執行檔，使用 Playwright 執行。

```sh
node --test tests/*.test.mjs
node tests/database_studio.mjs
HUB_TEST=3 node tests/p1_notes.mjs
node tests/run_share_pages.mjs
NODE_PATH="$tools/node_modules" node tests/attachment_index.mjs
```
