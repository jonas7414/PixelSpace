# 將網頁選文送到快速收件匣

剪藏先放在系統剪貼簿。切換到目的 Space，在首頁選「快速收件匣」，或從指令面板執行 `Workspace: Quick inbox`。點「貼上剪藏」，檢查來源、標題、選文與目的 Space 後再儲存。請先確認是否接受系統跨裝置同步剪貼簿。含私人內容的路徑或選文請改用手動輸入。

## 桌面瀏覽器

1. 建立一個名為「複製剪藏」的書籤，把下方整行貼入書籤的網址欄，保留開頭的 `javascript:`。可以先檢閱[完整原始碼](../scripts/clip-selection.js)。
2. 在信任的網頁選取要保留的文字，按一下書籤。沒有選取文字時會保留來源網址和頁面標題。
3. 確認視窗會顯示清理後的網址、標題和選文前 240 個字元。確認才會覆蓋剪貼簿。書籤只複製純文字，沒有連線到筆記站台。接著回到快速收件匣完成預覽與儲存。

```text
javascript:void%20(async%20()%20%3D%3E%20%7B%0A%20%20try%20%7B%0A%20%20%20%20const%20url%20%3D%20new%20URL(location.href)%0A%20%20%20%20if%20(!%2F%5Ehttps%3F%3A%24%2F.test(url.protocol)%20%7C%7C%20url.username%20%7C%7C%20url.password)%20%7B%0A%20%20%20%20%20%20return%20alert('%E8%AB%8B%E7%94%A8%E7%84%A1%E5%B8%B3%E5%AF%86%E7%9A%84%E7%B6%B2%E9%A0%81%E7%B6%B2%E5%9D%80%E3%80%82')%0A%20%20%20%20%7D%0A%20%20%20%20url.search%20%3D%20url.hash%20%3D%20''%0A%20%20%20%20const%20title%20%3D%20document.title.replace(%2F%5B%5Cr%5Cn%5Ct%5Cu2028%5Cu2029%5D%2B%2Fg%2C%20'%20').trim()%20%7C%7C%20url.hostname%0A%20%20%20%20const%20text%20%3D%20String(getSelection()%20%3F%3F%20'').replace(%2F%5Cr%5Cn%3F%2Fg%2C%20'%5Cn')%0A%20%20%20%20if%20(url.href.length%20%3E%202048%20%7C%7C%20title.length%20%3E%20180%20%7C%7C%20text.length%20%3E%2032000%20%7C%7C%0A%20%20%20%20%20%20%20%20%2F%5B%5Cx00-%5Cx08%5Cx0b-%5Cx1f%5Cx7f%5Cu202a-%5Cu202e%5Cu2066-%5Cu2069%5D%2F.test(title%20%2B%20text))%20%7B%0A%20%20%20%20%20%20return%20alert('%E5%85%A7%E5%AE%B9%E9%81%8E%E9%95%B7%E6%88%96%E5%90%AB%E6%8E%A7%E5%88%B6%E5%AD%97%E5%85%83%E3%80%82')%0A%20%20%20%20%7D%0A%20%20%20%20const%20preview%20%3D%20text.length%20%3E%20240%20%3F%20text.slice(0%2C%20240)%20%2B%20'%E2%80%A6'%20%3A%20text%0A%20%20%20%20if%20(!confirm('%E8%A4%87%E8%A3%BD%E5%89%AA%E8%97%8F%E8%87%B3%E5%89%AA%E8%B2%BC%E7%B0%BF%EF%BC%9F%5Cn'%20%2B%20url.href%20%2B%20'%5Cn'%20%2B%20title%20%2B%20'%5Cn'%20%2B%20preview))%20return%0A%20%20%20%20await%20navigator.clipboard.writeText(%5B'PixelSpace%20Clip%20v1'%2C%20url.href%2C%20title%2C%20text%5D.join('%5Cn'))%0A%20%20%20%20alert('%E5%B7%B2%E8%A4%87%E8%A3%BD%EF%BC%8C%E8%AB%8B%E8%87%B3%E5%BF%AB%E9%80%9F%E6%94%B6%E4%BB%B6%E5%8C%A3%E8%B2%BC%E4%B8%8A%E5%89%AA%E8%97%8F%E3%80%82')%0A%20%20%7D%20catch%20%7B%0A%20%20%20%20alert('%E8%AB%8B%E6%94%B9%E7%94%A8%E6%89%8B%E5%8B%95%E8%A4%87%E8%A3%BD%E8%88%87%E8%B2%BC%E4%B8%8A%E3%80%82')%0A%20%20%7D%0A%7D)()
```

書籤拒絕含帳號或密碼的網址，只接受 HTTP 和 HTTPS，並移除查詢字串與片段。如果網站靠參數指定文章，請核對剪藏後的來源是否仍指向該篇。清理後網址、單行標題與選文的上限依序為 2,048、180、32,000 個 UTF-16 單位。超過上限會停止複製。若瀏覽器、網頁或權限設定不允許書籤執行或寫入剪貼簿，請直接複製選文，手動填入收件匣。

## iPhone 和 iPad

使用「捷徑」建立「複製剪藏」，在詳細資訊啟用「在分享表單中顯示」，將輸入類型設為 URL。設定方式可參考 Apple 的[在其他 App 執行捷徑](https://support.apple.com/zh-tw/guide/shortcuts/apd163eb9f95/ios)和[捷徑輸入類型](https://support.apple.com/zh-tw/guide/shortcuts/apd7644168e1/ios)。

1. 以一次分享一個網頁為例，加入「取代文字」動作，把「捷徑輸入」作為文字，開啟規則運算式，用空字串取代 `[?#].*$`。將結果命名為「來源」。只分享不含帳密的 HTTP 或 HTTPS 網址。
2. 加入兩個[「要求輸入」](https://support.apple.com/zh-tw/guide/shortcuts/apd68b5c9161/ios)動作，依序詢問單行標題和選文。可將先前複製的段落貼進選文欄。只需網址時，選文留空。
3. 加入「文字」動作，依下方排列。第 1 行是固定文字，第 2 到 4 行請插入對應的動作結果變數，勿輸入括號。

```text
PixelSpace Clip v1
〈來源〉
〈單行標題〉
〈選文〉
```

4. 加入「顯示提示」，讓使用者檢查組好的文字，可取消。最後加入「拷貝至剪貼板」，指定第 3 步的文字為輸入。
5. 在 Safari 透過分享表單執行「複製剪藏」，回到目的 Space 的快速收件匣貼上並確認。若 App 只分享選文，可直接把純文字貼到收件匣的內文欄，再手動補上來源。
