# 安裝、驗證與回退

**已經在用 Studio 2.0 的站台**　請看[頁面 MCP 增量安裝與回退](PAGE-MCP.md#發行與回退)。下列步驟僅供舊站首次遷移。

此發版只適用於通過預檢的兩個原始安裝。程式會比對檔案版本、路徑及每個側欄的單一 Space 註冊。不可將合併後的側欄、備份或站台設定上傳到 Git。

## 安裝前

在 NAS 用一般管理帳號操作，選一個只有自己可以存取的新目錄。先核對獨立取得的壓縮檔雜湊，再於發版目錄執行以下指令。請使用 Python 3.8 以上版本。

```sh
umask 077
sha256sum -c SHA256SUMS
tar -xzf codex-studio-2.tar.gz
cd codex-studio-2
sha256sum -c SHA256SUMS
python3 -I -B prepare.py
python3 -I -B site.py check
```

兩個預檢均為唯讀。若需要在本機檢查合併後的側欄和伺服器程式，可另用 `python3 -I -B prepare.py --out /tmp/private-studio-review`，只能指定未存在的目錄。這份輸出含站台註冊資訊，請勿放入筆記及共用資料夾。

## 切換側欄與主題

確認使用者已完成編輯、兩個 Worker 原來可用，再執行 `python3 -I -B site.py install`。記下輸出的私有回退路徑。腳本一次預檢兩個 Space，先更新側欄與主題的 Codex 功能，最後移出舊插件。新版側欄同時相容舊服務的單次問答。重複安裝會因基準已改變而停止。

- 保存與舊提供者無關的設定，不改兩份 `Library/Config.md`、私人筆記、SSO、Cloudflare 與已固定的 Core。
- 僅接受預期的 9 個舊插件檔案。遇到未知內容會停止。Jonas 舊根目錄 `CONFIG.md` 會保留原有標題。完整舊設定和插件都在私有回退目錄，不能以網頁分享該目錄。
- 先確認沒有待存內容。每個已使用的瀏覽器與 Space 各執行一次 `Sync: Space`，等同步完成，再按 F5 重新載入。若同步已停用，直接重新整理。關閉尚未更新的其他分頁。只執行 `System: Reload` 可能沿用 Service Worker 的舊資料，已啟動的插件也可能繼續駐留。確認工作台已無舊插件，按 AI → Codex。首次開啟請使用各自帳號。勿在此階段新增真實測試筆記。
- 此操作不會撤銷供應商端金鑰，也不會清除 Synology 快照、歷史版本或其他裝置的離線快取。

## 後端與驗證

版本固定為 Codex CLI 0.180.0。使用 Node 24，保留系統 CA 檢查、非 root 執行、唯讀根目錄、兩個獨立 `/data` Volume、各自的網路以及 Router 的本機連接埠。部署時僅更新 Codex 的兩個 Worker 和 Router。不得操作 SilverBullet 核心或重建資料卷。原生圖片是每個 Worker 的選項，`images.yaml` 只給兩個私人 Worker 設定 `STUDIO_IMAGES=1`。

於發版包內執行下列命令。本機 sudo 僅供 Docker，需要輸入 NAS 密碼時請在 NAS 終端機操作。`--build-host` 只影響建置過程的網路模式，執行中的服務會繼續使用原本的 Docker 網路。若不需要生圖，省略 `--images`。啟用後日後使用 Compose 手動重建時，須在原本的檔案清單後加上 `-f images.yaml`。

```sh
python3 -I -B activate.py check
python3 -I -B activate.py install --build-host --images
```

先保存終端的 Backend rollback location。若後端需要回退，指定該路徑執行 `python3 -I -B activate.py rollback --backup "$BACKEND_BACKUP"`。側欄與後端使用不同的回退目錄。後端回退不會重新安裝舊 AI 插件。

確認兩個帳號、兩個資料卷、原來的網路及 CA 都正常。檢查側欄有模型選單，普通對話可重開，收合不影響編輯。一則合成問答完成後測試停止、重新開啟，再用圖表產生預覽並取消。若模型清單或網路異常，先驗證容器的連線和 DSM 例外，不要關閉 TLS 或開放公開連接埠。

## 回退側欄

關閉工作中的分頁。使用安裝時記錄的同一個回退位置。

```sh
python3 -I -B site.py verify --backup "$PRIVATE_BACKUP"
python3 -I -B site.py rollback --backup "$PRIVATE_BACKUP"
```

回退會先檢查所有檔案是否仍是已知版本。發現安裝後有其他改動會停止，避免覆蓋後續工作。此操作會恢復先前的私人插件與設定，請只在仍信任原本憑證與服務的情況使用。回退後也要在兩個 Space 先完成同步，再重整。不要刪除 Volume，舊服務無法顯示 2.0 的 SQLite 歷史，保留同一份資料可供日後重新啟用。
