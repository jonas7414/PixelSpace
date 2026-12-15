---
tags: meta/theme
displayName: CorgiSpace Light
description: Warm pixel-minimal CorgiSpace workspace.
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
  --root-background-color: #F8F5EF;
  --root-color: #413A32;
  --subtle-color: #6D6256;
  --subtle-background-color: #EEE8DE;
  --ui-surface-border-color: #D6CDC0;
  --ui-accent-color: #95602F;
  --ui-accent-contrast-color: #FFFFFF;
  --ui-accent-strong-color: #8A5428;
  --ui-accent-strong-contrast-color: #FFFFFF;
  --link-color: #855124;
  --panel-background-color: #F1EBE2;
  --editor-code-background-color: #F0E9DF;
  --editor-code-color: #483C30;
  --editor-code-variable-color: #245C7A;
  --editor-code-typename-color: #416744;
  --editor-code-string-color: #91504B;
  --editor-code-number-color: #8A551B;
  --editor-code-operator-color: #473B32;
  --editor-code-atom-color: #6B4B8D;
  --editor-code-comment-color: #75695B;
  --panel-border-color: #D6CDC0;
  --modal-background-color: #F1EBE2;
  --editor-heading-color: var(--root-color);
  --editor-width: 920px;
  --editor-hashtag-border-radius: 3px;
  --corgispace-room-border: #D6CDC0;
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
