# 限時分享服務

以獨立低權限帳號執行，工作目錄放在所有 Space 以外，限該帳號讀寫。需要 Python 3.9 以上與 SQLite。將 server.py、viewer.html、viewer.css、viewer.js、start.sh 放在同一目錄，另建 origin.txt，內容為單行 HTTPS 網站來源，例如 https://notes.example.org，不含結尾斜線。執行 /bin/sh /path/to/share/start.sh，並由主機的服務管理工具負責開機啟動。

- SilverBullet 須在同主機的 127.0.0.1:3030，啟用原生登入。server.py 的 THEMES 對應兩個私人 Space，管理操作會回查原生工作階段與寫入權限。
- 在同網域將 ^/public/share(/.*)?$ 優先轉送至 http://127.0.0.1:3031，保留原始 Host、Origin、Cookie 和完整路徑，停用此路徑的快取及外部腳本注入。私人路徑維持原驗證。
- 驗證 /public/share/health 回傳 note-share，未登入的同來源 JSON POST /public/share/list 應回 403。用合成筆記驗證建立、匿名瀏覽與撤銷。資料庫測試可執行 python3 -B share/test_store.py。
- 瀏覽器以 AES-GCM 加密快照，解密金鑰位於網址片段。請保護剪貼簿與瀏覽紀錄。伺服器保存密文、識別摘要、主題及到期時間，每次讀取都檢查期限。每個 Space 的每位分享者最多 64 份，全站最多 256 份，單份 Base64 密文最多 8 MiB。
- 回滾時先停用分享路由並停止此服務，再還原兩套主題的 Editor.md、Workspace.md 與 export.js。停機期間連結不可用，重新啟動會清除已過期紀錄。

## 同步分享升級

先備份 SQLite，更新 server.py 和 viewer.js 並重啟分享服務。啟動時會在舊資料表新增收件公鑰、圖片偏好與版本欄位。確認 /public/share/health 回傳 sync 為 true，再更新兩套主題的 Workspace.md 與 export.js。若只更新主題，舊服務仍可建立靜態快照。

同步連結的 P-256 私鑰只放在網址片段。分享端每次產生臨時金鑰，使用 ECDH 與收件公鑰導出 AES-GCM 金鑰後加密。主題在儲存後背景查詢目前帳號及 Space 的同步清單。2.6.39 起同步連結的識別摘要與舊版及靜態快照分開，更新前另需瀏覽器工作階段的原始內容摘要、修改時間及對應版本。升級前請撤銷舊同步連結，確認所有用戶端已更新。更新須符合擁有者、Space、筆記摘要、連結、版本與原期限。多個分頁同時更新造成版本衝突時，請核對原文、撤銷後再建立連結。測試見 share/test_store.py 和 tests/share.mjs。

若需回退，先撤銷同步連結。舊版服務不支援新版欄位的新增操作，請保留新版服務並僅回退主題，或停機後用升級前備份回復並核對撤銷紀錄。
