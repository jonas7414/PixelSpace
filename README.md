# PixelSpace

Minimal pixel-inspired workspace for SilverBullet 3.0: light/dark themes, animated desk, note statistics, folder cards and recently modified notes. CSS-only pixel art and gentle motion; no external assets or server changes.

## Install

In SilverBullet, open **Workbench → Libraries → Install** and enter:

```text
github:jonas7414/PixelSpace@main/Library/Jonas/KnowledgeBase.md
```

Select **PixelSpace Dark** or **PixelSpace Light** via `Theme: Select`. To set the Space default, use Workbench → Configuration → Appearance → Theme. Open the dashboard at `Library/Jonas/KnowledgeBase/Home`, or create a content page named `Jonas/Home` with the expression below, then set that page as the Index page in Space settings.

```text
${jonasKB.dashboard()}
```

Enable the native folder tree with `Navigate: Tree`. Save your layout in Workbench → Configuration → Layout.

To update, open Workbench → Libraries → Check for updates → Update. If needed, run System: Reload.

Alternatively add the library catalog using the following Repository URI:

```text
github:jonas7414/PixelSpace@main/REPO.md
```

## Existing Jonas Knowledge Base installations

The package retains the existing internal page paths under `Library/Jonas/KnowledgeBase` to avoid breaking selected theme IDs or the existing `Jonas/Home` expression. Only the display names change.

Back up the old library pages outside the Space before installing from the remote URI. If the existing locally copied library prevents installation, move only those old package files out of the Space first, then install via Workbench. Do not remove existing notes or the entire Library. Existing `Jonas/Home` can remain untouched.

The packaged dashboard is a Library page so fresh installations can open it immediately; a separate content page is optional.

## Uninstall

Change the default and device theme back first, restore the previous Index page and then remove PixelSpace in Workbench → Libraries. Existing regular content notes are not part of the remote manifest. Back up any local customizations before updating or removing the library.

## Development and validation

- `Library/Jonas/KnowledgeBase.md`: library manifest
- `Library/Jonas/KnowledgeBase/`: two themes, dashboard widget, dashboard page
- `REPO.md`: optional library catalog
- `examples/Home.md`: optional content homepage
- `tests/validate.py`: local checks using PyYAML and liblua5.4
- `VALIDATION.md`: limitations

Local mock Lua tests and style structural checks pass. Actual SilverBullet/browser rendering and live deployment require end-user verification. See the validation report. No user notes, credentials, or server configuration are included.
