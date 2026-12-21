---
name: sequence
description: 用 Mermaid 描述多方互動與請求順序
---

# 時序圖

按時間整理參與者、訊息方向和回覆。別名固定，成功與失敗分支只採用已知資訊。

互動順序用 mermaid，先宣告參與者再描述訊息。
```mermaid
sequenceDiagram
  participant U as 使用者
  participant S as 系統
  U->>S: 送出請求
  S-->>U: 回傳結果
```
