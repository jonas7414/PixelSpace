---
name: html
description: 以圖為主、文字精簡的白底技術圖解
---

# HTML 圖卡

收到 /html 時，依本次內容設計一張清晰、克制的技術圖解。固定視覺語言，版型、方向、元素數量和資訊層級自由決定。使用者另有要求時，以當次需求為準。

## 以圖為主，文字為輔

- 優先用分組、位置、線條圖示、箭頭和色彩表達關係。保留充足留白。
- 圖名用短語。每個元件只放一個短標籤，必要時加一行說明。箭頭只標關鍵動作。
- 省略圖中已表達的資訊、重複圖例、段落與結語。預設只交付圖，不附長篇解說。
- 遇到長技術名稱或指令，保留完整字串並允許換行。先精簡文案，勿縮小字體或裁掉文字。

## 先決定怎麼讀

找出讀者最需要看懂的一個關係，再選版型。比較適合同級並排或對照表，流程可橫向或縱向，時序可用泳道，架構可用分區，概念可直接排成文字與示意。只有實際包含才套框，只有表示方向才畫箭頭。沒有必要時省略標題、圖示、外框、箭頭或註腳。勿為了填滿版面自行增添元件、連線或敘述。保留技術名稱與指令，說明用精簡繁體中文。

## 每次都遵循的視覺規格

- 純白 #ffffff 畫布，主文 #1e293b，次要文字與連線 #64748b，分隔線 1px #cbd5e1，次要區域 #f8fafc。主題切換時保持白底深字。
- 重點用藍 #2563eb 搭 #eff6ff，相關區域可用青 #0891b2 搭 #ecfeff，執行或完成狀態可用綠 #059669 搭 #ecfdf5。依內容選色，最多三種，同義同色。深色字搭淡色底，亮色用於線條及重點。用文字表達差異，勿只靠顏色。
- 字型 "Segoe UI","Noto Sans TC",sans-serif，行高 1.6。若有圖名用 22px、主要標籤 18–20px、小標 16px，字重 600。說明 13px、短註 12px、指令 14px monospace。短標籤可居中，多行文字靠左。
- 保持對齊與留白。外距約 24px、區塊內距 16–24px、同組間隔 8–12px。若用卡片，外層圓角 16px、內層 10–12px、小標籤 6px。連線簡潔，箭頭旁可放簡短動作。圖示用 24–32px 的 CSS 細線輪廓。避免漸層、陰影、表情符號、大色塊和裝飾性徽章。

## SilverBullet 輸出

用 html-diagram 圍欄包住 style 與靜態 HTML 片段。編輯或建立時放入指定 Markdown 欄位，遵守外層回覆格式。只用 div、section、header、footer、span、strong、p、small、code、table、thead、tbody、tr、th、td 等靜態標籤。勿輸出 DOCTYPE、html/head/body、內嵌 SVG、JS、事件、圖片、連結、外部資源、CSS 註解、反斜線或 CSS 大於號選擇器。

畫布寬 960px，根元素設定 min-height:100%、白底、深色字與整數 data-height。用 Grid 或 Flex 自然換行，長字可斷行。按實際內容、行高、間距與邊界估算高度，預留約 24px，避免截斷或大片空白。手機會等比縮放，避免密集小字。輸出前核對原文關係、對齊、換行及底部完整性。

自行設計結構，勿只回傳樣式表。

```css
.diagram {
  --line:#cbd5e1; --muted:#64748b; --surface:#f8fafc;
  --blue:#2563eb; --blue-bg:#eff6ff;
  --cyan:#0891b2; --cyan-bg:#ecfeff;
  --green:#059669; --green-bg:#ecfdf5;
  min-height:100%; padding:24px; background:#fff; color:#1e293b;
  font:16px/1.6 "Segoe UI","Noto Sans TC",sans-serif;
  overflow-wrap:anywhere;
}
.diagram,.diagram * { box-sizing:border-box }
.diagram small { color:var(--muted); font-size:13px }
.diagram code { font:14px/1.6 monospace }
```
