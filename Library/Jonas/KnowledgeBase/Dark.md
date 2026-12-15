---
tags: meta/theme
displayName: PixelSpace Dark
description: Pixel minimalist workspace with muted sage accents.
scheme: dark
counterpart: "[[Library/Jonas/KnowledgeBase/Light]]"
fonts:
  editor: inter
  code: ia-writer-mono
  editorSize: 17
---

# PixelSpace Dark

```space-style
html {
  --jkb-pixel-scene: #1C2020;
  --jkb-pixel-line: #303934;
  --jkb-pixel-green: #A7C9A8;
  --jkb-pixel-ink: #D4D8D4;
  --jkb-pixel-leaf: #89A58B;
  --jkb-pixel-pot: #B0A58C;
  --jkb-pixel-cat: #CAD2CD;
  --jkb-pixel-screen: #202B24;
  --root-background-color: #121314;
  --root-color: #E7E7E8;
  --subtle-color: #A4A6AB;
  --subtle-background-color: #1E2022;
  --ui-surface-border-color: #303236;
  --ui-accent-color: #A7C9A8;
  --ui-accent-contrast-color: #172019;
  --ui-accent-strong-color: #3D5945;
  --ui-accent-strong-contrast-color: #FFFFFF;
  --link-color: #B0D4B6;
  --panel-background-color: #191A1C;
  --panel-border-color: #303236;
  --editor-code-background-color: #1D1F22;
  --editor-code-color: #DBDEE4;
  --editor-code-variable-color: #9BC6E9;
  --editor-code-typename-color: #95C5AA;
  --editor-code-string-color: #A9CE9A;
  --editor-code-number-color: #E4B98D;
  --editor-code-operator-color: #C7CAD3;
  --editor-code-atom-color: #C1B2F2;
  --editor-code-comment-color: #A0A5AE;
  --modal-background-color: #1B1C1E;
  --meta-color: #9699A3;
  --meta-subtle-color: #838791;
  --editor-width: 960px;
  --editor-hashtag-border-radius: 2px;
  --editor-heading-color: var(--root-color);
  --modal-backdrop-color: rgba(0, 0, 0, 0.56);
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
