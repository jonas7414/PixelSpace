"""Generate the independently installable CorgiSpace adapter from PixelSpace."""
from pathlib import Path
import sys
base = Path(__file__).resolve().parents[1] / "Library/Jonas"
source = (base / "KnowledgeBase/AI.md").read_text()
target = base / "CorgiSpace/AI.md"
for before, after in [
    ("jonasKB", "corgiSpace"), ("PixelSpace", "CorgiSpace"),
    ("Library/Jonas/KnowledgeBase/", "Library/Jonas/CorgiSpace/"),
    ("jkb-westie-panel", "corgispace-panel"), ("jkb-dashboard", "corgispace-ui"),
    ("jkb-action", "corgispace-button"),
]:
    source = source.replace(before, after)
if "--check" in sys.argv:
    if target.read_text() != source:
        raise SystemExit("AI adapters differ. Run python3 scripts/sync_ai.py")
else:
    target.write_text(source)
