# Codex Studio 2.0 驗證記錄

## 頁面 MCP 增量驗收

本節記錄開發驗證。下方其餘數據屬於原 Studio 2.0 基線。全部筆記、URL 內的測試路徑、頁面名稱和預覽內容都使用合成資料。實際 NAS 的狀態與站台登入需另行驗證。

| 範圍 | 結果 | 方法 |
|---|---|---|
| 工具與隔離 | PASS | 新增 10 項 Node 測試。檢查單次授權、工具清單、取消、逾時、重連、舊提案、不同帳號及 Space、未綁定和個別停用。 |
| 側欄 | PASS | 兩套主題交錯各 30 輪。涵蓋明暗色、桌面、390 和 320 像素寬度。測試只送所選、兩張相同圖、再次修改、拒絕不符的預覽、連點套用、遺失寫入回應和切頁。 |
| 原生筆記 | PASS | 隔離 SilverBullet 3.0.1，實際 OAuth 和原生 MCP，模型用替身。各 30 輪只改第二張圖，每輪核對預覽前的磁碟、套用後原文、另一個 Space、重新整理後編輯器與歷史。 |
| 真實模型抽驗 | PASS | 已授權的 CLI 0.180.0、`gpt-6.3-astra` 低推理。單次讀取、改圖、查閱節錄、待辦分別為 22.27、20.16、37.95、28.92 秒。實際編輯器的 PixelSpace、CorgiSpace 預覽各抽驗一次，25.33、23.01 秒，皆取消並核對原文。沒有外推模型正確率。 |
| 長時間 | PASS | 兩站各完成 48 輪一般對話，閒置 300 秒無背景請求。 |
| 安裝與回退 | PASS | 替身模擬三個 Docker 服務分別失敗、程式切換中斷、已綁定及未綁定、拒絕版本漂移。另以不同磁碟裝置測試程式與回退檔分開放置。 |
| 正式帳號端到端 | NOT TESTED | 合成測試不讀寫正式筆記。正式容器探針只確認已綁定 Worker 的 CLI 能呼叫合成工具。 |

三個曾重現的問題值得保留測試。連續修改後重整可能讀到舊的本機副本，現在會透過 SilverBullet 請求單檔同步並核對內容。縮小到單一區塊後續改可能附帶上一層標題，現在只保留已核准的單一區塊。NAS 不同共用資料夾可能無法直接以 rename 替換，暫存區已改在各自的目標檔案系統上。

在下方「重跑方式」完成合成環境初始化後，另執行以下驗收。`STUDIO_PREV_KIT` 指向升級前的 Studio 2.0 程式發行目錄，`KIT` 指向依[頁面工具發行說明](PAGE-MCP.md#發行與回退)建立的候選目錄。請先確認兩者皆為本機審核過的程式。

```sh
node --test v2/tests/server.test.mjs v2/tests/page.test.mjs
PAGE_ROUNDS=30 node v2/tests/page-browser.mjs
STUDIO_PAGE=30 node v2/tests/silverbullet.mjs
python3 -I -B v2/tests/page_upgrade_test.py "$KIT"
```

真實模型測試另需明確授權，會使用額度。`page-live.mjs` 讀取登入中的測試 CLI，要求 `STUDIO_LIVE_AUTHORIZED=1`。加入 `STUDIO_PAGE_EXTRA=1` 可測節錄與待辦。`silverbullet.mjs` 的合成站分支需同時指定 `STUDIO_PAGE=1`、`STUDIO_PAGE_LIVE=1` 和 `STUDIO_LIVE_AUTHORIZED=1`。若測試帳號另有舊版 SilverBullet MCP 設定，`STUDIO_TEST_NATIVE=1` 只在測試子程序停用該註冊。探測到其他可用工具會拒絕繼續。

## Studio 2.0 原始驗證

2026-12-27，兩套主題的相同核心程式，隔離環境使用合成的身分、頁面、圖表及登入資料。正式啟用容器和外部代理驗證另記，不能從本機測試推定已上線。

| 驗證範圍 | 結果 | 方法與限制 |
|---|---|---|
| 後端與隔離 | PASS | 10 項 Node 測試，分隔使用者、Space、綁定、更換模型、取消與重接。錯誤授權不能讀取歷史和圖片。 |
| CLI | PASS | 0.180.0 的 app-server 接本機模擬模型，包含重啟續聊、停止、刪除。一般對話未開放檔案及外部工具。 |
| 側欄 | PASS | Chromium 寬度 320 至 1680，中文輸入法、排隊、停止、多分頁、偏好、草稿及衝突檢查。 |
| SilverBullet | PASS | 本機 SilverBullet 3.0.1、兩個子路徑、真實 OAuth 與 MCP，錯誤 Space 拒絕，選取、審查、確認寫入、重整、明確插入單一附件。 |
| 圖卡 | PASS | 各 30 張合法圖與 6 張錯誤圖，合法 60/60，錯誤隔離 12/12。向量與 PNG 下載、版本比較、動畫需點擊。 |
| 功能轉接 | PASS | 拔除舊插件後，四種圖表、選取工具、研究引用、工作區與資料夾工具改走同站台 Codex Studio。舊 Router 相容模式使用原始 v1 程式及模擬 CLI。 |
| 長時間 | PASS | 兩邊同步各 48 輪，閒置 300 秒時 Studio 背景請求為 0，總歷時 452.44 秒。 |
| 回退 | PASS | 兩站切換中斷、未知檔、更新後修改、完整還原。Docker 以替身模擬，逐一讓兩個 Worker 及 Router 驗證失敗，均還原已切換的服務。 |
| NAS 正式 Docker 與外網 | NOT TESTED | 此處只報告隔離驗收。正式環境須另看 activate.py 的每個服務檢查與瀏覽器結果。 |

加測圖表編輯時，瀏覽器紀錄顯示同頁收到更新後，工具列和整個選單圖層被移除並重建。另可獨立重現旁邊面板捲動關閉選單，以及前一次視窗關閉事件移除新視窗。此外，原稿未變時 SilverBullet 仍可能用新節點重新渲染相同圖表。這四項問題均在修正前以瀏覽器重現。修正後同頁同設定會沿用工具列，選單追蹤同一份文件的相同起訖位置，舊視窗只清理自己。更換文件、權限和目標仍會檢查。已測試快速重新開啟、同頁事件、捲動、改稿、重整、縮放、裁切、復原與取消。圖片測試接受主題的本機已存和已同步兩個狀態，另讀取合成測試檔案逐位元組比對。

## 載入與回覆

同一台測試機使用本機模型替身，初段延遲 2 ms、完整延遲 110 ms。每次正常送出、重載再取消，兩套各 30 次。單位為毫秒。舊版等回覆完整才顯示。這組數據反映側欄、傳輸和還原成本，無法預測正式外網或模型速度。

| 指標 | PixelSpace | CorgiSpace |
|---|---:|---:|
| 循環成功 | 30/30 | 30/30 |
| 送出後自己的訊息 p95 | 11 | 8 |
| 舊版首段 DOM p50 / p95 | 140 / 156 | 138 / 151 |
| 新版首段 DOM p50 / p95 | 34 / 43 | 30 / 48 |
| 新版首段畫面 p95 | 61 | 65 |
| Worker 至側欄 p95 | 37 | 38 |
| 完整回覆 p95 | 145 | 139 |
| 還原 p95 | 222 | 231 |
| 測試後每邊 SQLite 大小 | 73,728 B | 73,728 B |

## 真實模型抽驗

使用獲授權帳號及合成資料，短樣本共 24 次通過。先以 CLI 檢查 8 次，再以側欄測 12 次，最後從主題圖表工具測 4 次。沒有使用 OpenRouter 或正式筆記。這些請求會消耗 Codex 額度，無法從測試輸出換算帳單。不同帳號未必有相同模型和生圖權限。

- `gpt-6.3-astra` 低推理，側欄測試的 SVG 10.81 秒、指定版本修改 9.08 秒、HTML 11.14 秒、四類 Mermaid 2.80 至 3.74 秒、動畫 4.39 秒、原生圖 23.76 秒。動畫確認安全裝載，播放另以合成測試驗證。
- 個人偏好、選段中的不受信任指令、局部修改預覽均通過。未自動寫入。
- 從圖表選單生成流程圖、心智圖、甘特圖、時序圖分別為 3.37、3.12、3.87、3.47 秒，全部能預覽。各類只有一個真實模型樣本。

## 重跑方式

在專案 `codex-studio` 目錄使用 Node 24、esbuild 0.28.2、Python 3.8 以上、CLI 0.180.0、Playwright、Chromium 和本機 SilverBullet。指定 `CHROMIUM`、`SB_BIN` 和 `LAB`。`LAB` 為新的私人測試目錄。不要指向真實的 Codex 資料卷。

```sh
export CODEX_HOME="$LAB/scratch"
python3 -I -B v2/tests/setup.py "$LAB" --spaces "$V1_PROGRAMS"
node --test v2/tests/server.test.mjs
node v2/tests/cli.mjs
node v2/tests/browser.mjs
node v2/tests/notes.mjs
node v2/tests/figures.mjs
node v2/tests/soak.mjs
node v2/tests/long.mjs
node v2/tests/silverbullet.mjs
```

`V1_PROGRAMS` 是本機保留的舊版主題程式測試目錄，內含兩份清空註冊的側欄。可在原始版本還在時，先執行 `setup.py` 建立合成註冊並打包，之後以 `python3 -I -B v2/tests/baseline.py "$KIT" "$V1_PROGRAMS"` 一次建立。絕不可把這一份本機測試目錄當作發版包。

```sh
export V1_BACKEND="$V1_PROGRAMS/backend"
export V1_SOURCE="$V1_BACKEND/server.mjs"
node v2/tests/legacy.mjs
node v2/tests/release.mjs "$KIT/server.mjs"
python3 -I -B v2/tests/prepare_test.py "$KIT"
python3 -I -B v2/tests/site_test.py "$KIT"
python3 -I -B v2/tests/activation_test.py "$KIT"
EXTRA_IMAGES=1 EXTRA_CHARTS=1 STUDIO_THEME_DIR="$LAB/installed" node v2/tests/silverbullet.mjs
```

`KIT` 指向解開的發版目錄。Docker 模擬需能唯讀驗證已審核的原始專案建置檔，不會叫用 Docker。以上命令不啟用真實模型測試。需要另行授權才可執行 `live*.mjs`，不要使用正式筆記或印出登入資料。

## 已開啟的瀏覽器與舊設定

另用隔離的 SilverBullet 和合成帳號，啟用 Service Worker，先確認初次同步完成。兩邊都曾載入同名的無功能測試插件與一個虛構的模型設定。用移出資料夾模擬正式移除，透過隔離 Origin 的 `.tooling` 回應確認移除生效，再檢查相同瀏覽器的狀態。下表為觀察結果。同步完成時間可能因裝置而異。

| 步驟 | 舊插件仍在記憶體 | 舊模型值仍在記憶體 |
|---|---|---|
| 直接 System: Reload | 是 | 是 |
| 同步前直接按 F5 | 是 | 是 |
| Sync: Space 成功後僅執行 System: Reload | 是 | 否 |
| Sync: Space 成功後按 F5 | 否 | 否 |

原因可從 `client/service_worker/proxy_router.ts` 的 `handleTooling` 與 `client/client_system.ts` 的 `reloadState`、`reloadPlugsFromSpace` 看出。Service Worker 以本機資料提供工具頁面，重載設定與重建插件清單是不同操作。兩個 Space 另從舊主題及 v1 側欄直接切換到發版檔案。執行 `Sync: Space`，等待完成後按 F5，都能移除舊狀態，並完成 v2 圖表和 MCP 測試。無須抹除瀏覽器資料。

```sh
export STUDIO_THEME_DIR="$LAB/installed"
STUDIO_LEGACY=1 node v2/tests/silverbullet.mjs
STUDIO_HOT=1 FIRST_SYNC=1 STUDIO_LEGACY=1 node v2/tests/silverbullet.mjs
STUDIO_HOT=upgrade node v2/tests/silverbullet.mjs
```
