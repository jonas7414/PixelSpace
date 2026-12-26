"""Build the independently installable CorgiSpace editor from PixelSpace."""
from pathlib import Path
import sys
root = Path(__file__).resolve().parents[1] / "Library/Jonas"
src = (root / "KnowledgeBase/Editor.md").read_text()
target = root / "CorgiSpace/Editor.md"
for a,b in [("jonasKB","corgiSpace"),("PixelSpace","CorgiSpace"),
            ("pixelspace","corgispace"),("Library/Jonas/KnowledgeBase/","Library/Jonas/CorgiSpace/")]:
    src=src.replace(a,b)
if "--check" in sys.argv:
    if target.read_text()!=src:
        raise SystemExit("Run python3 scripts/sync_editor.py")
else:
    target.write_text(src)

for asset in ("block-drag.js","flow-editor.js","image-tools.js","export.js","projects.js","note-tools.js"):
    source = (root / "KnowledgeBase" / asset).read_bytes()
    copy = root / "CorgiSpace" / asset
    if "--check" in sys.argv:
        if copy.read_bytes() != source:
            raise SystemExit("Run python3 scripts/sync_editor.py")
    else:
        copy.write_bytes(source)

# Keep the standalone public reader in step with the theme assets.
import runpy
runpy.run_path(str(Path(__file__).with_name("sync_reader.py")))
