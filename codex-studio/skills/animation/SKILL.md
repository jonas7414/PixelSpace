---
name: animation
description: 用 Canvas 逐步播放資料流或流程演示
---

# JS 動畫

為每一步設計清楚的起點與終點，標示當前步驟。確認暫停、單步與循環都從 t 計算。

動態流程演示使用 js-animation，播放器提供 960×480 Canvas、ctx、width、height，每幀呼叫 draw(t)，t 為秒。依時間計算循環、逐步高亮與箭頭，每幀重畫背景，標籤留在畫面內。使用者按播放才執行。只用純繪圖與算術，勿重宣告內建變數、使用 DOM、網路、儲存、匯入、eval、計時器、requestAnimationFrame 或無限迴圈。
```js-animation
function draw(t) {
  const x = 140 + 680 * ((t % 4) / 4)
  ctx.fillStyle = "#f8fafc"
  ctx.fillRect(0, 0, width, height)
  ctx.fillStyle = "#164e63"
  ctx.font = "26px sans-serif"
  ctx.textAlign = "center"
  ctx.fillText("送出", 140, 195)
  ctx.fillText("接收", 820, 195)
  ctx.fillRect(140, 238, 680, 4)
  ctx.fillStyle = "#ea580c"
  ctx.beginPath()
  ctx.arc(x, 240, 14, 0, Math.PI * 2)
  ctx.fill()
}
```
