# 首頁與編輯器驗收

## 使用者會看到的變化

- 索引尚未完成時，首頁先顯示暫時清單。完整索引就緒後由 SilverBullet 重建。載入期間的筆記數量可能變動。
- 寬度不足時，粗體、斜體與插入連結收進「更多」的「常用操作」。段落、編輯工具、插入、AI 與更多保留在上層。AI 入口仍依可用命令決定。
- 「本機」表示瀏覽器已完成儲存，仍未確認伺服器版本。「離線 · 本機」表示目前離線。「已同步」表示目前筆記的本機儲存內容和伺服器通知的版本吻合，旁邊的時間是上次儲存時間。
- 斷線重連可能錯過版本通知。即使已完成補寫，也可能暫時只顯示「本機」。重要內容請先保留原分頁，確認另一端能讀到再關閉。儲存超過 10 秒未確認、同步失敗或衝突時，按「複製草稿」可複製目前文字。主題不另外保留副本。若遇同步衝突，先保留兩個版本再處理。

## 維護

兩套主題共用 Library/Jonas/save-status.js。它訂閱目前 Space 已存在的事件串流與服務工作者的通知。斷線或換事件來源會清除舊確認。當前路徑、版本識別與本機文字需吻合才回報已同步。舊事件、來自其他檔案的通知和單獨的同步週期完成均不當作確認。不另開連線、不記錄內容或版本雜湊。SilverBullet 版本若調整 client.realtimeEvents.source 或 contentManager.lastKnownDiskText，需要重新驗證，讀不到時保留本機狀態。

工具列掛載時立即監聽連線狀態，無須等待 JavaScript 模組載入。若瀏覽器離線期間已完成本機儲存，重新連線後，僅在目前仍開著同一頁、無待寫入變動或已知衝突、非唯讀且有作用中的服務工作者時，才用原生 `sync.performFileSync` 優先同步該檔案。衝突和重試由 SilverBullet 處理。連線事件沒觸發、已切頁、關閉瀏覽器或 API 缺少時依原生排程處理。

工具列在切頁時先建立下一份，再卸除先前的事件監聽與 DOM。格式選單在第一次開啟時才建立。短文把上色和拖曳等工作排到瀏覽器空閒時。超過 32768 個字元的筆記，拖曳解析和 Groovy 上色會在連打暫停 350 毫秒後更新。區塊拖曳只讓一次剖析進行，換頁、內容變動或輸入法組字時不採用失效結果。節流只適用於輔助控制項，輸入、儲存及同步仍由 SilverBullet 負責。

修改 KnowledgeBase 下的共用程式後執行兩個同步腳本。安裝時確認兩份清單中均有 save-status.js。對已有本機擴充的安裝，先核對差異，保留站台的 Codex、動畫、語系與分享設定。不要用整包覆蓋客製檔案。

## 隔離驗收

從工作副本根目錄執行。需備妥 Python、PyYAML、Lua 5.4、Node.js、Playwright、Chromium 及對應的 SilverBullet 執行檔。設定 SB_BIN 與 CHROMIUM 指向本機執行檔。

```sh
python3 scripts/sync_editor.py --check
python3 scripts/sync_workspace.py --check
python3 tests/validate.py
python3 tests/validate_corgispace.py
python3 tests/validate_editor.py
node --test tests/*.test.mjs
node tests/p1_notes.mjs
P1_RECONNECTS=10 node tests/p1_notes.mjs
node tests/toggle.mjs
node tests/groovy.mjs
```

整合測試會建立兩個暫存 Space 和本機專用的連線轉送器。可用 TEST_PORT 指定未使用的本機測試埠。一般模式涵蓋首頁、手機選單、離線存檔、長文及拖曳。分享僅模擬健康檢查、空白清單和訂閱查詢，不會發布。設定 P1_RECONNECTS 則改跑每主題指定輪數的離線、補寫、切頁與重新整理測試。測試會切斷自己的連線，並用檔案內容確認離線期間沒有寫入、恢復連線後完成補寫。請勿將測試指向正式站台。

效能比較請在同一台機器循序執行。冷啟動使用全新瀏覽器環境，觀察第一份清單到出現後 3.5 秒。切頁時計至路徑正確、前一頁的工具列已卸除、新頁儲存圖示已出現及兩次畫面更新。長文連打測 keydown 至第二次畫面更新，這是測試用延遲指標，未包含實機輸入法。
