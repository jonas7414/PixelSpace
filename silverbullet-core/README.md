# SilverBullet 3.0.1 的選用修補檔

PixelSpace 和 CorgiSpace 共用同一套 SilverBullet 前端。安裝主題只會更新 Library。若要套用下列 Core 修正，請在 SilverBullet 原始碼套用補丁，重建內嵌前端、內建插件和伺服器。

- 自動儲存期間再次編輯同一頁時，先前寫入的完成通知會比對文件內容，保留新內容的待儲存狀態。
- 長文編輯先檢查標記，略過無關的語法樹走訪。引用區塊依變動範圍更新。
- 索引佇列會依序處理續期、確認與逾時回收。包含前幾次更新的切頁、索引讀取、語法檢查及啟動修正。

## 適用版本

基準為 [SilverBullet 3.0.1](https://github.com/silverbulletmd/silverbullet/tree/1a4e3ad61b2ae696cdb33790a7282b5a30a5e63d)。這份累積差異包含回歸測試，適用於未套過相關修正的乾淨原始碼。已套用其中部分提交的專案需要先比對差異。

在獨立工作樹執行下列步驟。將 PATCH 改成補丁的絕對路徑。

~~~sh
PATCH=/path/to/PixelSpace/silverbullet-core/silverbullet-3.0.1.patch
git apply --check "$PATCH"
git apply "$PATCH"
git diff --check
~~~

按照該版本的原始碼建置流程產生具獨立版本識別的映像。升級前先在測試 Space 驗證連續編輯、儲存讀回、重新開啟與同步，再保留舊映像以便回滾。若僅套用差異尚未進行其他編輯，可先執行 git apply --reverse --check，再用 git apply --reverse 還原同一份補丁。

本目錄包含依 SilverBullet 授權條款發布的衍生差異，見 LICENSE.md。
