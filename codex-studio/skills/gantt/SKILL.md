---
name: gantt
description: 用 Mermaid 規劃工期及相依任務
---

# 甘特圖

先檢查日期、工期與相依順序。缺少排程依據時列出待確認事項，不要把範例時程當成既定日期。

排程用 mermaid，任務 ID 唯一，after 只引用已定義的 ID。沿用使用者日期，假設的日期須在筆記標明。
```mermaid
gantt
  dateFormat YYYY-MM-DD
  section 專案
  規劃 :a1, 2026-01-05, 3d
  開發 :a2, after a1, 5d
```
