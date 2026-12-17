"""Build the public reader from the same restricted renderer as the share preview."""
from pathlib import Path
import re
import sys

root = Path(__file__).resolve().parents[1]
library = root / "Library/Jonas"
source = library / "KnowledgeBase"
tokens = ("root-background-color root-color subtle-color ui-surface-border-color "
          "ui-accent-color editor-code-background-color editor-code-color "
          "editor-code-string-color editor-code-number-color editor-width").split()


def palette():
    result = []
    for folder, pack in (("KnowledgeBase", "PixelSpace"), ("CorgiSpace", "CorgiSpace")):
        for mode in ("Light", "Dark"):
            text = (library / folder / (mode + ".md")).read_text()
            dark = mode == "Dark"
            selector = ":root" + ("[data-pack=CorgiSpace]" if pack == "CorgiSpace" else "")
            result.append(selector + (".dark" if dark else "") + " {")
            if dark:
                result.append("  color-scheme:dark;")
            for name in tokens:
                match = re.search(r"^\s*--" + name + r":\s*([^;]+);", text, re.M)
                pattern = r"\d{2,4}px" if name == "editor-width" else r"#[\da-fA-F]{6}"
                if not match or not re.fullmatch(pattern, match[1]):
                    raise SystemExit(f"Invalid theme token {pack}/{mode}/{name}")
                result.append(f"  --{name}:{match[1]};")
            result.append("}")
    return "\n".join(result) + "\n"


def replace(text, content, name, prefix, suffix):
    start = prefix + name + " start" + suffix + "\n"
    end = prefix + name + " end" + suffix
    if content is None:
        file = source / ("Workspace.md" if suffix else "export.js")
        shared = file.read_text()
        if shared.count(start) != 1 or shared.count(end) != 1 or shared.index(end) <= shared.index(start):
            raise SystemExit(f"Missing or ambiguous reader boundary in {file}")
        content = shared.split(start, 1)[1].split(end, 1)[0]
    return text[:text.index(start)+len(start)] + content + text[text.index(end):]


for ext in ("css", "js"):
    target = root / "share" / ("viewer." + ext)
    text = target.read_text()
    if ext == "css":
        text = replace(text, palette(), "generated theme", "/* ", " */")
        text = replace(text, None, "shared paper", "/* ", " */")
    else:
        text = replace(text, None, "shared paper", "// ", "")
    if "--check" in sys.argv:
        if target.read_text() != text:
            raise SystemExit("Run python3 scripts/sync_reader.py")
    elif target.read_text() != text:
        target.write_text(text)
