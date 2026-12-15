---
tags: meta/theme
displayName: CorgiSpace Light
description: Cool slate-blue pixel-minimal CorgiSpace workspace.
scheme: light
counterpart: "[[Library/Jonas/CorgiSpace/Dark]]"
fonts:
  editor: inter
  code: ia-writer-mono
  editorSize: 17
---

# CorgiSpace Light

```space-style
html[data-sb-theme="Library/Jonas/CorgiSpace/Light"] {
  --root-background-color: #F3F6FA;
  --root-color: #26364A;
  --subtle-color: #50647D;
  --subtle-background-color: #E5EBF3;
  --ui-surface-border-color: #C8D4E3;
  --ui-accent-color: #315D91;
  --ui-accent-contrast-color: #FFFFFF;
  --ui-accent-strong-color: #294E7C;
  --ui-accent-strong-contrast-color: #FFFFFF;
  --link-color: #315D91;
  --panel-background-color: #EBF0F7;
  --editor-code-background-color: #E6EDF5;
  --editor-code-color: #26364A;
  --editor-code-variable-color: #245C7A;
  --editor-code-typename-color: #35666B;
  --editor-code-string-color: #38675F;
  --editor-code-number-color: #5D4B8C;
  --editor-code-operator-color: #34455D;
  --editor-code-atom-color: #634D91;
  --editor-code-comment-color: #52657C;
  --panel-border-color: #C8D4E3;
  --modal-background-color: #EBF0F7;
  --editor-heading-color: var(--root-color);
  --editor-width: 920px;
  --editor-hashtag-border-radius: 3px;
  --corgispace-room-border: #C8D4E3;
}
html[data-sb-theme="Library/Jonas/CorgiSpace/Light"] #sb-top { border-bottom: 1px solid var(--ui-surface-border-color); }
html[data-sb-theme="Library/Jonas/CorgiSpace/Light"] #sb-main .cm-editor .sb-line-h1 { font-weight: 650; letter-spacing: -.025em; }
html[data-sb-theme="Library/Jonas/CorgiSpace/Light"] #sb-main .cm-editor .sb-line-h2 { font-weight: 620; letter-spacing: -.014em; }
html[data-sb-theme="Library/Jonas/CorgiSpace/Light"] #sb-main .cm-editor .sb-line-fenced-code { font-variant-ligatures: none; }
html[data-sb-theme="Library/Jonas/CorgiSpace/Light"] #sb-main .cm-editor .sb-wiki-link { text-underline-offset: 3px; }
html[data-sb-theme="Library/Jonas/CorgiSpace/Light"] #sb-main .cm-editor .sb-line-blockquote { color: var(--subtle-color); }
html[data-sb-theme="Library/Jonas/CorgiSpace/Light"] #sb-root { scrollbar-color: var(--ui-surface-border-color) transparent; scrollbar-width: thin; }
@media (max-width: 600px) {
  html[data-sb-theme="Library/Jonas/CorgiSpace/Light"] { --editor-width: 100%; }
}
```
