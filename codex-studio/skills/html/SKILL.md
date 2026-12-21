---
name: html
description: 用 HTML + CSS 繪製卡片與分層圖
---

# HTML 圖卡

優先採用 Grid 或 Flex。預留長標題換行空間，依各列高度與間距設定 data-height，避免底部截斷。

使用 html-diagram 圍欄，只有 style 和靜態 HTML 片段，不含 html 或 body。可用 CSS Grid、Flex、@keyframes，預設畫板寬 960 高 540，根 div 設 data-height 調整高度。使用 var(--bg)、var(--fg)、var(--accent) 配色。禁止 JS、事件、連結、媒體與外部資源。
```html-diagram
<style>
.stack { display:grid; gap:14px; padding:24px; text-align:center; }
.layer { padding:22px; border-radius:14px; background:var(--accent); color:var(--bg); }
</style>
<div class="stack" data-height="340">
  <div class="layer">Application</div>
  <div class="layer">Kernel</div>
  <div class="layer">Hardware</div>
</div>
```
