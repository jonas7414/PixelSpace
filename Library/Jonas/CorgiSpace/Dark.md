---
tags: meta/theme
displayName: CorgiSpace Dark
description: Cool slate-blue pixel-minimal CorgiSpace workspace.
scheme: dark
counterpart: "[[Library/Jonas/CorgiSpace/Light]]"
fonts:
  editor: inter
  code: ia-writer-mono
  editorSize: 17
---

# CorgiSpace Dark

```space-style
html[data-sb-theme="Library/Jonas/CorgiSpace/Dark"] {
  --root-background-color: #121720;
  --root-color: #E0E8F2;
  --subtle-color: #A7B6CA;
  --subtle-background-color: #202A38;
  --ui-surface-border-color: #354354;
  --ui-accent-color: #9DBDEB;
  --ui-accent-contrast-color: #142338;
  --ui-accent-strong-color: #42638E;
  --ui-accent-strong-contrast-color: #FFFFFF;
  --link-color: #A8C8F5;
  --panel-background-color: #1A2330;
  --editor-code-background-color: #1B2533;
  --editor-code-color: #D9E6F3;
  --editor-code-variable-color: #9CC9EC;
  --editor-code-typename-color: #A4D2D0;
  --editor-code-string-color: #A6CFC3;
  --editor-code-number-color: #BFB4F0;
  --editor-code-operator-color: #CCD9EA;
  --editor-code-atom-color: #C9B9EF;
  --editor-code-comment-color: #A3B2C7;
  --panel-border-color: #354354;
  --modal-background-color: #1A2330;
  --editor-heading-color: var(--root-color);
  --editor-width: 920px;
  --editor-hashtag-border-radius: 3px;
  --corgispace-room-border: #354354;
}
html[data-sb-theme="Library/Jonas/CorgiSpace/Dark"] #sb-top { border-bottom: 1px solid var(--ui-surface-border-color); }
html[data-sb-theme="Library/Jonas/CorgiSpace/Dark"] #sb-main .cm-editor .sb-line-h1 { font-weight: 650; letter-spacing: -.025em; }
html[data-sb-theme="Library/Jonas/CorgiSpace/Dark"] #sb-main .cm-editor .sb-line-h2 { font-weight: 620; letter-spacing: -.014em; }
html[data-sb-theme="Library/Jonas/CorgiSpace/Dark"] #sb-main .cm-editor .sb-line-fenced-code { font-variant-ligatures: none; }
html[data-sb-theme="Library/Jonas/CorgiSpace/Dark"] #sb-main .cm-editor .sb-wiki-link { text-underline-offset: 3px; }
html[data-sb-theme="Library/Jonas/CorgiSpace/Dark"] #sb-main .cm-editor .sb-line-blockquote { color: var(--subtle-color); }
html[data-sb-theme="Library/Jonas/CorgiSpace/Dark"] #sb-root { scrollbar-color: var(--ui-surface-border-color) transparent; scrollbar-width: thin; }
@media (max-width: 600px) {
  html[data-sb-theme="Library/Jonas/CorgiSpace/Dark"] { --editor-width: 100%; }
}
```
