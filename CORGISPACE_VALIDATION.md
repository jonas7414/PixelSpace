# CorgiSpace validation

Target: SilverBullet 3.x (current documented native APIs), Synology Docker / subpath-hosted spaces. No server or image changes.

## Evidence and automated results

| Check | Result |
|---|---|
| Manifest / YAML / referenced files / theme counterpart / catalog | PASS |
| Lua 5.4 compilation and execution with mocks of documented Space Lua APIs | PASS |
| Device preference read/write, false-value persistence, validation, reset, focus and day/night boundaries | PASS |
| Dashboard empty/root note paths, folder/card limits and navigation callbacks | PASS |
| Theme switch buttons, companion view registration, optional view fallback | PASS |
| CSS selector namespace, theme-specific selectors, balanced blocks, no URL assets, reduced-motion/RWD declarations | PASS |
| Original PixelSpace baseline tests (tests/validate.py without --browser) | PASS |
| Chromium responsive fixture | BLOCKED: environment lacks the Chromium executable behind /usr/bin/chromium |
| Real SilverBullet server/browser integration | NOT RUN: workspace has no Docker/Podman or SilverBullet binary; external GitHub download timed out. No changes made to the user's NAS. |

The Lua tests are a unit harness, not the actual SilverBullet Lua VM or real index.
The Chromium fixture is available to run against a working browser; it exercises
the HTML produced by mock Lua DOM, not the running SilverBullet UI.

## Official API contract checked

- Library manager: https://docs.silverbullet.md/Features/Workbench/Libraries
- Theme metadata and active selection: https://docs.silverbullet.md/Reference/Theming
- Theme API: https://docs.silverbullet.md/Reference/API/theme
- Native DOM (literal untrusted text via dom.text): https://docs.silverbullet.md/Reference/API/dom
- Live widget content/refreshOn: https://docs.silverbullet.md/Reference/API/widget
- Dockable view: https://docs.silverbullet.md/Reference/API/view
- Device persistence: https://docs.silverbullet.md/Reference/API/clientStore
- Local clock: https://docs.silverbullet.md/Reference/API/os
- Navigation/dialogs: https://docs.silverbullet.md/Reference/API/editor
- Event bus: https://docs.silverbullet.md/Reference/API/event

Checked against currently published 3.x docs; exact early 3.x patch-level support
requires testing the installed version. Companion sidebar registers only if
view.define exists. Dashboard uses the documented live widget API.

## Run the tests

```sh
python tests/validate.py
python tests/validate_corgispace.py
python tests/validate_corgispace.py --browser /path/to/chromium
```

Dependencies: Python 3, PyYAML, liblua5.4.so.0; optionally Playwright and Chromium.
The third command requires an installed working Chromium executable.

## Actual SilverBullet acceptance checklist (fresh or test space)

1. In Libraries choose Install (not Add repository), enter
   github:jonas7414/PixelSpace@main/Library/Jonas/CorgiSpace.md.
2. Verify both CorgiSpace themes are listed. Select each, then verify Theme:
   Toggle Light/Dark selects its counterpart.
3. Open Library/Jonas/CorgiSpace/Home. Verify recent real notes, folder count,
   note navigation, empty-space rendering, and the dog summary's interactive hop.
4. Open Navigate: Tree, then CorgiSpace: Companion. Navigate to another note;
   verify sidebar stays open, its close button works, and editing is unaffected.
5. Open Settings and change name, motion, daylight, companion and focus.
   Re-open the home and sidebar, refresh the browser; verify preferences persist.
   Confirm no-motion mode and OS reduced motion. The animation is a low-frequency
   decorative cycle, not actual idle/typing detection.
6. Verify normal markdown headings, code blocks, 360/390/768/1280px viewports,
   no horizontal overflow or obstruction; close native companion sidebar on mobile.
7. With both libraries installed, choose PixelSpace Dark/Light; compare its
   original dashboard, native tree and theme to the pre-install baseline.
8. Switch away from CorgiSpace, close its sidebar, optionally reset preferences,
   restore the previous Index page, then remove only CorgiSpace. Verify PixelSpace,
   notes and default theme remain intact.

## Isolation and limitations

All package files have distinct paths under Library/Jonas/CorgiSpace, global Lua
functions live under corgiSpace, device keys and events are prefixed, CSS classes
and keyframes use corgispace-, and theme-wide overrides require the active
CorgiSpace theme ID. The sidebar is opt-in, not automatically opened. No original
PixelSpace theme, Lua or test files are changed. Only README and the shared catalog
have additive entries.

Original art is CSS pixel shadows and simple CSS shapes, without HTTP assets.
Actual idle-event detection is intentionally not used: sleep/walk/blink are
decorative poses and timed cycles. Platform-specific panel APIs and animation
rendering need the live acceptance check. Preferences are local, not cross-device.

## Interface-only navigation regression

Settings implementation is isolated in SettingsRuntime.md, listed in the
manifest; Settings.md contains only a heading and widget expression. Both
dashboard and companion settings actions open a native view first, with a
UI-only fallback. The landing page uses direct theme actions; no theme source
links. Internal implementation pages are hidden from ordinary navigation via
pageDecoration (still available in All). CorgiSpace: Home navigates to the
read-only virtual page corgispace:home when the supported API exists.

Added Lua mock assertions for native settings registration, all launcher
actions, virtual homepage registration/command, and both fallback paths;
the original PixelSpace and CorgiSpace unit suites pass. Live integration
remains unverified for the reasons noted above.

Official references:
- https://docs.silverbullet.md/Features/Live%20Preview
- https://docs.silverbullet.md/Reference/Concepts/Virtual%20Pages
- https://docs.silverbullet.md/Reference/Theming/Page%20Decorations
- https://docs.silverbullet.md/Reference/API/view

## Cool palette and minimal copy regression

Both CorgiSpace themes and the day/night room palette use cool slate blue-gray;
the original tan/white corgi sprites remain unchanged. Dashboard filler copy,
repeated recent-folder hint and the pet message are removed. The dashboard
places actual note/folder counts next to the scene; pet interaction uses a
pixel heart instead of a text bubble. The hidden-pet state remains visible
only when applicable. Unit tests verify the removed copy and key UI text
color pairs against 4.5:1 contrast. PixelSpace baseline tests still pass.
Actual browser rendering remains unverified.

## Folder deletion (CorgiSpace only)

Added a dashboard action and command using documented
https://docs.silverbullet.md/Reference/API/space (listFiles, deleteFile, fileExists),
https://docs.silverbullet.md/Reference/API/system (getMode, getConfig), and
https://docs.silverbullet.md/Reference/API/editor (filterBox, confirm, prompt).
The native Space Tree has a separate built-in Delete menu.

In-memory mock regression tests pass: nested folder counts and exact prefix
boundary, protected Library/index/Corgi home, hidden and malformed paths,
read-only and unknown permissions, duplicate file rejection, cancellation,
incorrect typed confirmation, open-note guard, changed file list abort,
partial error stop, and verified successful deletion without neighboring
folder deletion. No real notes were deleted and no real SilverBullet runtime
was available. This is permanent per-file deletion rather than an atomic
transaction or recycle bin; a failure can leave a partially deleted folder.
The server's actual file metadata and permission behavior need a fresh test
space smoke check. Empty physical directories are outside this API.
