---
tags: meta/theme
displayName: PixelSpace Light
description: Pixel minimalist workspace with muted sage accents.
scheme: light
counterpart: "[[Library/Jonas/KnowledgeBase/Dark]]"
fonts:
  editor: inter
  code: ia-writer-mono
  editorSize: 17
---

# PixelSpace Light

```space-style
html {
  --jkb-pixel-scene: #EEF1EB;
  --jkb-pixel-line: #D0D8CF;
  --jkb-pixel-green: #49704D;
  --jkb-pixel-ink: #414B43;
  --jkb-pixel-leaf: #769477;
  --jkb-pixel-pot: #886C4F;
  --jkb-pixel-cat: #505B52;
  --jkb-pixel-screen: #DCE7D9;
  --root-background-color: #FAFAFA;
  --root-color: #242529;
  --subtle-color: #626670;
  --subtle-background-color: #F0F1F3;
  --ui-surface-border-color: #DFE1E5;
  --ui-accent-color: #49704D;
  --ui-accent-contrast-color: #FFFFFF;
  --ui-accent-strong-color: #3E6848;
  --ui-accent-strong-contrast-color: #FFFFFF;
  --link-color: #3E6848;
  --panel-background-color: #F3F4F5;
  --panel-border-color: #DFE1E5;
  --editor-code-background-color: #F0F1F3;
  --editor-code-color: #30333A;
  --editor-code-variable-color: #205D91;
  --editor-code-typename-color: #286757;
  --editor-code-string-color: #386A35;
  --editor-code-number-color: #8C4E18;
  --editor-code-operator-color: #50545D;
  --editor-code-atom-color: #664498;
  --editor-code-comment-color: #626670;
  --modal-background-color: #FFFFFF;
  --meta-color: #737680;
  --meta-subtle-color: #777B84;
  --editor-width: 960px;
  --editor-hashtag-border-radius: 2px;
  --editor-heading-color: var(--root-color);
  --modal-backdrop-color: rgba(0, 0, 0, 0.24);
}

#sb-top { border-bottom: 1px solid var(--ui-surface-border-color); }
.sb-modal-box { border-radius: 4px; }
#sb-main .cm-editor .sb-line-h1 { letter-spacing: -0.025em; font-weight: 650; }
#sb-main .cm-editor .sb-line-h2 { letter-spacing: -0.012em; font-weight: 620; }
#sb-main .cm-editor .sb-line-h3 { font-weight: 600; }
#sb-main .cm-editor .sb-line-fenced-code { font-variant-ligatures: none; }
#sb-main .cm-editor .sb-wiki-link { text-underline-offset: 3px; }
#sb-main .cm-editor .sb-admonition[admonition] { border-radius: 3px; }
#sb-main .cm-editor .sb-line-blockquote { color: var(--subtle-color); }
#sb-root { scrollbar-color: var(--ui-surface-border-color) transparent; scrollbar-width: thin; }
@media (max-width: 600px) {
  html { --editor-width: 100%; }
}
@media (prefers-reduced-motion: no-preference) {
  #sb-top button, .sb-panel button { transition: background-color 140ms ease, color 140ms ease; }
}

```
