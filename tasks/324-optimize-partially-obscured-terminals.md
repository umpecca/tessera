# Task 324: Optimize partially obscured terminals

Status: complete (2026-12-15).

## Request

Investigate and reduce unnecessary terminal rendering in overlapping workspaces.

## Scope

- Measure the current behavior, prototype a conservative optimization and retain only verified gains.
- Keep visible output current and preserve input, focus, session continuity and full coverage behavior. Use the same logic across devices.
- Approval: user directed work on the proposed Task 324.

## Acceptance criteria

- [x] Measure overlapping panes and identify which work can be avoided.
- [x] Verify partially visible content and exposure after moving, resizing or reordering windows.
- [x] Test retained changes and record results and limitations.

## Verification

- Passed `node --test web/terminal-{visibility,hidden-output,render-scheduler}.test.mjs` (53 tests). Included geometry thresholds, pending output, active priority, interaction, recovery, phone view and live attachment behavior.
- Passed `npm run build:web`, `node --test internal/terminalcore/core.test.mjs web/*.test.mjs scripts/*.test.mjs extensions/firefox-clipboard/bridge.test.mjs` (1,262 tests), `go test ./web` and `git diff --check`. Rebuilt bundle hash matched the measured candidate.
- A temporary two-window browser probe used the actual overlap helper and scheduler, wrote five successive grids, then moved, narrowed or lowered the covering window. After three animation frames all 24 exposed canvases matched forced full redraws across WebKit and Chromium. This exercised browser fixtures, not live desktop drag gestures or physical iPad hardware.

### Paired browser results

Saved the Task 323 bundle before changes. Ran the new overlap fixture with each engine.

```sh
node scripts/benchmark-terminal-browser.mjs --playwright="$PLAYWRIGHT" --browser=webkit --group=load --filter='{"scenario":"overlap"}' --baseline="$BASELINE" --repeats=3
node scripts/benchmark-terminal-browser.mjs --playwright="$PLAYWRIGHT" --browser=chromium --group=load --filter='{"scenario":"overlap"}' --baseline="$BASELINE" --repeats=3
```

Headless Apple M5 Max, four 80×24 terminals, ratio cap 1.25, one foreground echo pane and three two-thirds-covered panes sharing 2 MiB/s of build output for four seconds. Median of three runs per version with alternating order. Paint time sums the browser render callbacks for all three background panes. Echo timing measures browser receipt through paint.

| Engine | Background paint ms before → after | Mean background fps per pane | Active echo p95 ms |
| --- | ---: | ---: | ---: |
| WebKit 27.2 | 586 → 350 | 48.3 → 27.2 | 15 → 15 |
| Chromium 159.0.8154.6 | 234.7 → 170.1 | 53.1 → 29.9 | 15.1 → 15.6 |

All 12 runs drained every byte and painted all 785 echoes. The tradeoff is a lower refresh rate for partly hidden background output. The longest observed WebKit background paint gap increased from 38 to 52 ms. No physical-device, battery or end-to-end latency claims.

## Implementation notes

Baseline includes Task 323. Preserve prior changes.

- With paint coalescing enabled, limit output paints to about 30 fps for an inactive pane when a single higher non-minimized, non-pending window covers at least half its area. Use existing layout coordinates. Do not sum overlaps or change full-coverage or phone visibility decisions.
- Keep parsing and paint complete frames so moving windows cannot expose unpainted regions. Recheck pending paints on each animation frame. Activation, interaction, exposure below the threshold, recovery and forced redraws bypass the extra delay. Retain configured limits and normal quiet-time coalescing.
- Updated the existing settings description, terminal documentation, changelog and generated browser bundle. No new preferences or server changes.
