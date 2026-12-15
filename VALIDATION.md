# Validation

Target: SilverBullet 3.0.0 documented interfaces. PixelSpace includes the original scene, an independent Westie companion, and confirmed recursive folder deletion. Review date: 2026-12-15.

| Check | Result |
| --- | --- |
| Library manifest relative files, YAML, mutually linked theme counterpart | PASS (local static test) |
| Lua 5.4 syntax and mock DOM execution | PASS |
| Empty index, root-only note, missing date, 10-note and 8-folder limits, counts | PASS (mock query results) |
| Folder/note callbacks, command palette, theme and native tree actions | PASS (mock APIs) |
| CSS balanced rules, pixel art, only local assets, responsive and reduced-motion rules present | PASS (structural check, not visual) |
| Westie idle/blink/step/sleep sprites, sidebar command, animation toggle, event refresh | PASS (structural and mocked Lua) |
| Folder deletion: protected paths, read-only files, wrong confirmation, stale inventory, current page, partial failure, successful recursion | PASS (in-memory Lua mock only) |
| Actual SilverBullet Lua query parsing and UI runtime | NOT RUN |
| Browser rendering and touch layout | NOT RUN: local Chromium launcher exists but its executable is missing |
| NAS installation, sync, Cloudflare Access | NOT RUN: no live instance access |

The Lua test exercises the standard Lua implementation against stub SilverBullet APIs; it does not prove that SilverBullet's own Lua interpreter, index query parser or DOM integration will behave identically. Query syntax and API signatures were separately compared with official 3.0 documentation. CSS uses documented base/specific variables and stable selectors; hashtag corner radius is documented as experimental in 3.0 and can be removed if a future update changes it. The homepage widget styles are namespaced. No private data, external trackers or remote dependencies are included.

Run the included optional developer test on a Linux machine with Python 3, PyYAML and liblua5.4.so.0:
```sh
python3 tests/validate.py
```
For the additional static mock-layout browser test, install Python Playwright and provide the path to an installed Chromium executable:
```sh
python3 tests/validate.py --browser /path/to/chromium
```
Neither command installs anything on the NAS or requires Docker. Complete the README live acceptance checks after import.
