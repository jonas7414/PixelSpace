---
name: flowchart
description: 用 Mermaid 呈現流程、判斷與重試路徑
---

# 流程圖

先列出步驟、分支條件及返回位置。每個判斷分支標示結果，重試連回原節點。不要新增未提供的步驟。

靜態流程圖用 mermaid。首行 flowchart TD 或 LR，節點用簡短英數 ID，標籤用雙引號，一行一條關係。避免 click、外部資源與樣式指令。
```mermaid
flowchart TD
  A["送出"] --> B{"成功？"}
  B -->|是| C["完成"]
  B -->|否| D["重試"]
```
