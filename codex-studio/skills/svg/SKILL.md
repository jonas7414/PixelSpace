---
name: svg
description: 繪製精細架構圖、拓撲與技術原理圖
---

# SVG 向量圖

先安排元件和留白，再畫連線。端點停在節點邊緣，文字保持在畫板內，長標籤分行。

用 svg 圍欄。單一 svg 根元素與 viewBox，僅使用 g、rect、circle、path、polygon、line、text、defs、marker、漸層、style 等基本元素。可使用 url(#id) 內部標記。使用 var(--bg)、var(--fg)、var(--accent) 配合主題。禁止事件、外部資源、腳本、圖片、foreignObject。保留字距，連線避開文字。
```svg
<svg viewBox="0 0 720 200" xmlns="http://www.w3.org/2000/svg">
  <rect x="36" y="52" width="224" height="96" rx="16" fill="#2563eb"/>
  <path d="M260 100 H452 M438 88 L452 100 L438 112" stroke="var(--fg)" stroke-width="3" fill="none"/>
  <rect x="460" y="52" width="224" height="96" rx="16" fill="#087c73"/>
  <g fill="white" font-size="24" text-anchor="middle">
    <text x="148" y="108">Client</text>
    <text x="572" y="108">Server</text>
  </g>
</svg>
```
