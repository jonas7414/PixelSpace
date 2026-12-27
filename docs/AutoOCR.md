# 本機附件自動索引

在自己的電腦上準備一個資料夾，只放你信任且想辨識的 PNG、JPEG、PDF 副本，保留它們在同一 Space 的相對路徑。例如將筆記中的 `附件/收據.pdf` 放在匯出資料夾的 `附件/收據.pdf`。不要指向正式筆記、同步資料夾、完整 Space、下載目錄或多個帳號共用的路徑。每個 Space 使用各自的副本和索引目錄。

## 首次準備

以下在 Linux 或 macOS 的儲存庫根目錄執行，需要 Node.js 22 以上與可用的 `pdftotext`。安裝套件時需要網路。辨識時使用本機文字層、PDFium WebAssembly 及 Tesseract 繁中與英文語言資料，不必上傳附件。

```sh
umask 077
tools=$(mktemp -d)
npm install --prefix "$tools" --ignore-scripts --save-exact \
  tesseract.js@6.0.1 @tesseract.js-data/chi_tra@1.0.0 @tesseract.js-data/eng@1.0.0 \
  @hyzyla/pdfium@3.0.1 pngjs@7.0.0
export NODE_PATH="$tools/node_modules"
```

選擇工作區的實際路徑前綴，包含開頭及結尾的斜線。輸出目錄只供自己使用，權限必須是 0700。輸入與輸出請使用實際路徑，避免符號連結。以下範例假設已準備 `$HOME/exports/project`。

```sh
scope=/project/
copies="$HOME/exports/project"
private="$HOME/private-ocr-project"
mkdir -m 700 "$private"
index="$private/index.json"
node scripts/attachment-index.mjs --watch "$scope" "$copies" "$index"
```

## 日常使用

第一次執行會建立索引。之後每輪完成約 15 秒再檢查匯出副本，重新比對檔案摘要。相同內容沿用原結果，已移除或失效的檔案在成功更新後從索引中消失。工具依序處理，每次一個檔案。PDF 先抽文字層，只有空白文字頁才轉圖辨識。頁碼從 1 開始。單頁含文字和圖片時，圖片中額外的文字不一定會被收錄。

在前景終端輸入下列指令後按 Enter。正在處理的單檔可能需要一段時間才交回控制權。

| 指令 | 用途 |
|---|---|
| `pause` | 暫停掃描，保留索引 |
| `resume` | 恢復掃描並比對變更 |
| `rebuild` | 忽略快取，重新辨識，並恢復監看 |
| `clear` | 刪除這份受管索引與識別資料，暫停監看。原始副本保留 |
| `quit` | 結束監看，保留索引 |

要執行一次後離開，可在監看結束後把 `--watch` 換成 `--update`、`--rebuild` 或 `--clear`。若只想索引指定的檔案，原本的手動介面仍可用。手動模式僅建立一份新 JSON，不會覆蓋、管理或刪除已有檔案。

```sh
node scripts/attachment-index.mjs "$scope" "$copies" "$private/manual.json" 附件/收據.pdf
```

在工作區選取這份 JSON。索引格式沿用 `ocr/1`，每筆包含路徑、SHA-256 和內文，PDF 另有 `pages`，各頁記錄 `page` 及 `text`。監看更新的是本機副本的索引，瀏覽器仍需能讀到最新的 JSON。使用單次選檔時請重新選取。刪除本地檔案不會收回已經讀入的副本。

## 限制與復原

- JSON 內含私人原文，檔案權限為 0600。請勿放入 Space、版本控制、同步或公開服務。辨識可能會誤讀，例如英文字母 S 可能變成數字 5。相鄰漢字之間 OCR 產生的半形空格會合併。重要文字請核對原圖。
- 每輪最多走訪 5,000 個目錄項目、12 層、100 件附件，單件 8 MiB、合計 32 MiB。單張圖上限 1,600 萬像素。每份 PDF 最多 64 頁，其中最多 16 頁轉圖辨識。單件工作逾 120 秒會中止，索引上限 8 MiB。超量時可分成較小的匯出目錄。
- 終端只顯示筆數。`reused` 為沿用數，`failed` 是失敗數，`skipped` 表示目錄掃描遇到上限。損壞、無法辨識、缺依賴或處理時遭替換的文件可能略過。監看中辨識失敗的內容會暫時排除，修好工具後用 `rebuild` 重試。
- 每次更新前會比對同目錄的 `.owner`、工作區路徑、輸入和輸出位置、既有內容摘要。每檔以暫存檔更換，JSON 和識別資料分兩步更新。若斷電、異常終止、權限或內容改變後停止更新，請保留舊檔，確認原程序已離開，改用全新私有目錄重建。不要手動修改識別資料或在另一個監看程序執行時移除 `.lock`。
- 離線回歸可執行 `node --test tests/ocr.test.mjs` 和 `node tests/ocr_pages.mjs`，只使用合成資料。
