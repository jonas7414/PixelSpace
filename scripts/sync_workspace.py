"""Generate independently installable CorgiSpace workspace pages."""
import sys
from pathlib import Path
root=Path(__file__).resolve().parents[1]/"Library/Jonas"
for page in ("Language.md","Core.md","Workspace.md","FolderActions.md"):
    text=(root/"KnowledgeBase"/page).read_text()
    target=root/"CorgiSpace"/page
    for old,new in [
        (".jkb-westie-scene:not(.jkb-westie-still) .jkb-westie-pet",".corgispace-scene:not(.corgispace-motion-off) .corgispace-pet-toggle"),
        ('if page=="Jonas/Home" then','if page=="Corgi/Home" or page=="Clay/Home" or page=="corgispace:home" then'),
        ("pixelSpace.westieChanged","corgiSpace.preferences"),
        ("jonasKB","corgiSpace"),("PixelSpace","CorgiSpace"),("pixelSpace","corgiSpace"),
        ("pixelspace","corgispace"),("Library/Jonas/KnowledgeBase/","Library/Jonas/CorgiSpace/"),
        ("jkb-dashboard","corgispace-dashboard"),("960px","920px")
    ]:
        text=text.replace(old,new)
    if "--check" in sys.argv:
        if target.read_text()!=text:
            raise SystemExit("Run python scripts/sync_workspace.py")
    else:
        target.write_text(text)

# Keep the standalone public reader in step with the theme assets.
import runpy
runpy.run_path(str(Path(__file__).with_name("sync_reader.py")))
