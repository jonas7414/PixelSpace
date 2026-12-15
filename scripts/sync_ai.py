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
# Keep the controls shared but give each library its own opt-in example.
start = source.index("local exampleInfo =")
end = source.index("local function profileButton", start)
source = source[:start] + """local exampleInfo = "I am a data analyst."
local exampleInstructions = [[請使用繁體中文回答，先說明主要發現，再列出依據。
優先參考知識庫中的筆記，引用時附上筆記名稱。
比較數據時，請確認指標定義、分母、時間範圍與單位是否一致。
區分相關性與因果關係。資料不足時，請說明限制，不要編造數字。
需要程式碼時，請提供可重現的步驟與驗證方法，程式碼不要加入 Emoji。]]

""" + source[end:]
if "--check" in sys.argv:
    if target.read_text() != source:
        raise SystemExit("AI adapters differ. Run python3 scripts/sync_ai.py")
else:
    target.write_text(source)
