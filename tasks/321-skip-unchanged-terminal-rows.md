# Task 321: Skip unchanged terminal rows

Status: complete (2026-12-15).

## Request

Measure repeated row painting and reduce redundant draws during TUI updates.

## Scope

- Profile repeats, prototype bounded exact comparisons for simple rows in the default renderer, and retain only if meaningful gains survive correctness checks.
- Preserve cursor, overlays, selection, Unicode, images, scrolling and lifecycle behavior.
- Approval: user directed implementation of the proposed Task 321.

## Acceptance criteria

- [x] Measure repeated rows and compare WebKit and Chromium performance against the current bundle.
- [x] Verify exact pixels against forced repaints and preserve fallbacks.
- [x] Add tests for any retained change and record outcomes.

## Verification

The Task 320 probes, browser pixel checks, Node tests, web build and `git diff --check` passed. Details below.

## Implementation notes

Baseline includes Task 319.

### Measurement and implementation

- Counted simple rows and exact codepoint/foreground/background repeats in a separate instrumented run of Task 320's 160×60 synthetic synchronized redraws. Including startup and verification, 5,665 of 5,880 row calls repeated when the program rewrote 60 rows but changed one. Only 60 of 5,880 repeated when all changed. The four-pane build fixture repeats synthetic lines too, but native full redraws bypass this optimization.
- The viewport reader enables comparison only after its existing eight-dirty-row threshold on incremental frames. The default Experimental painter compares two packed words per simple cell. It never retains borrowed cells. The per-renderer limit is 32,768 cells, 256 KiB plus a validity byte per row at the limit.
- Invalidate the cursor row after painting. Drop reuse on sparse or forced paints, graphics, selection, hover, search, scroll, geometry, theme or font changes, and painting failures. Complex cells stop comparisons for the rest of the paint and invalidate its results. Release storage on renderer switches, resize, pause and disposal. Stable drawing is unchanged.
- Updated the generated bundle, terminal core documentation and changelog. No changes to the server, protocol or settings.

### Paired browser measurements

Headless Playwright, Apple M5 Max, WebKit 27.2 and Chromium 159.0.8154.6, bundled JetBrains Mono 14px. Used the Task 320 temporary paint probe with the saved pre-change bundle via `--baseline`, alternating order on each frame. Median of three runs of 80 measured frames after 16 warmups. Ratio 2. Values in milliseconds per paint.

| 160×60 redraw | WebKit before → after | Chromium before → after |
| --- | ---: | ---: |
| Sparse write | 0.675 → 0.6375 | 0.327 → 0.318 |
| Rewrite 60 rows, change one | 2.8125 → 0.5875 | 2.204 → 0.533 |
| Change all rows | 2.075 → 2.075 | 2.006 → 2.042 |

All 18 final canvas comparisons against forced full repaints matched exactly. The repeated case improved about 79% and 76%. Chromium's all-changing case cost about 0.036 ms more per paint (1.8%). These are synthetic desktop measurements. No physical iPad, battery, live server or real Codex trace measurements.

- Separate temporary paired browser probe compared original and new canvas pixels after every frame for 54 steps at ratios 1.25 and 2 on both engines. All 216 matched. Included moving cursor, foreground/background changes, selection, hover, search, forced redraw, renderer switches, resize, palette, Sixel, Unicode and alternate screen transitions. Confirmed reduced text draw calls in 20 frames per configuration.
- `npm run build:web` passed. `node --test internal/terminalcore/core.test.mjs web/*.test.mjs scripts/*.test.mjs extensions/firefox-clipboard/bridge.test.mjs` passed all 1,253 tests. New tests combine the viewport reader and plain painter with mutable mock cells. Also ran the targeted plain renderer tests.
- Ran `scripts/benchmark-terminal-browser.mjs` with both engines, the saved baseline and the Experimental renderer. For `--group=load` (four 80×24 panes, 2 MiB/s, two repetitions), all eight before/after runs drained all bytes and painted every echo. Current p95 receive-to-paint was 14 ms in WebKit and 14.7–15.6 ms in Chromium.
- For `--group=scroll` (80×24, ratio 1.25, one run each for ASCII and Unicode), all 120 scroll pixel checks matched. WebKit mean times changed by −0.06 ms per frame, Chromium by +0.02 to +0.03 ms. These small differences do not establish a scrolling speedup.
