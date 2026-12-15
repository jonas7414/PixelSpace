---
tags: meta/theme
displayName: CorgiSpace Dark
description: Warm pixel-minimal CorgiSpace workspace.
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
  --root-background-color: #181818;
  --root-color: #E8E0D6;
  --subtle-color: #B7ACA1;
  --subtle-background-color: #272421;
  --ui-surface-border-color: #403932;
  --ui-accent-color: #D6A36C;
  --ui-accent-contrast-color: #25170C;
  --ui-accent-strong-color: #A36A39;
  --ui-accent-strong-contrast-color: #FFFFFF;
  --link-color: #E5B988;
  --panel-background-color: #20201F;
  --editor-code-background-color: #292725;
  --editor-code-color: #E4DAD0;
  --editor-code-variable-color: #A1C3D8;
  --editor-code-typename-color: #A8C7A0;
  --editor-code-string-color: #E9AE9B;
  --editor-code-number-color: #E4B985;
  --editor-code-operator-color: #DDD0C4;
  --editor-code-atom-color: #BAADE2;
  --editor-code-comment-color: #B3A79A;
  --panel-border-color: #403932;
  --modal-background-color: #20201F;
  --editor-heading-color: var(--root-color);
  --editor-width: 920px;
  --editor-hashtag-border-radius: 3px;
  --corgispace-room-border: #403932;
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
