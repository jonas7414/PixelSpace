# Desktop layout verification

PixelSpace and CorgiSpace were tested in Linux Headless Chrome 158 using the running SilverBullet application in same-origin frames. The outer client was 800 × 600. The inner browser viewports used the CSS pixel sizes below. Scaling the outer frame for screen inspection does not change its layout width.

| Target display | 100% | 125% equivalent | 150% equivalent |
| --- | --- | --- | --- |
| Laptop | 1366 × 768 | 1093 × 614 | 911 × 512 |
| Full HD | 1920 × 1080 | 1536 × 864 | 1280 × 720 |
| QHD | 2560 × 1440 | 2048 × 1152 | 1707 × 960 |

## Repeatable checks

Use disposable notes and a separate project. Run the checks for both themes.

1. Open the dashboard with the default layout. Measure the dashboard width and compare scrollWidth with clientWidth. Open the tree and comments panes, then repeat. When the dashboard itself has at least 1040 CSS pixels and the two widgets are adjacent, folders and recent notes can share a row. At QHD the dashboard reached 1440px without changing ordinary note widths.
2. Open a note containing a studio-columns block, long English identifiers and Chinese text. Verify both sidebars, tabs, editor toolbar, comments and the two-column dialog. At the 911 × 512 viewport with two panes, the previously 145px cells stacked into a single 304px inner column. At 1366 × 768 the same note retained two columns. Check the dialog text fields and close control at all sizes.
3. Open a project with three tasks. Switch through the table, board, calendar and gallery. Check the outer dialog and section for unexpected scrollbars. The four-lane board had 69px horizontal overflow at the smallest viewport before the change and none after. The calendar scroll stayed inside the grid. Long boards and wide tables can scroll within their own content areas.
4. Drag a task to Done using browser drag events. Verify 1 of 3 complete, then reopen the project through Database Studio and confirm the record. Test the selector for keyboard access.
5. For a layout stress check, duplicate rendered rows and columns in the DOM only. Scroll down and right. The sticky header and action cells should remain within the table border. Discard synthetic rows by switching views.
6. Restore the original theme selection and panel layout. Remove only the disposable records, project and note used for the test.

## Coverage limits

Light and dark layouts were inspected. The deployed build was reloaded and rechecked in dark mode. Equivalent viewport sizes do not reproduce browser zoom rasterization, OS scaling or actual mouse behavior. Some Traditional Chinese glyphs were unavailable in this headless environment. Check font fallback and baseline alignment on native desktop Chrome, Edge and Safari separately. The synthetic table check measures layout only, not large dataset throughput.
