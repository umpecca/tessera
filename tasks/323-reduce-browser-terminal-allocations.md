# Task 323: Reduce browser terminal allocations

Status: complete (2026-12-15).

## Request

Profile temporary allocations and garbage collection during sustained terminal output and test a targeted reduction.

## Scope

- Measure allocation sources, prototype a focused browser optimization and retain only verified improvements.
- Preserve cell ownership, rendering, scrolling, selection, image handling and terminal lifecycle.
- Approval: user directed work on the proposed Task 323.

## Acceptance criteria

- [x] Measure allocation and garbage collection behavior before and after.
- [x] Check rendering correctness, cell ownership and browser performance.
- [x] Record tests and tradeoffs and document any retained changes.

## Verification

Completed Chromium allocation profiling, paired WebKit and Chromium browser probes, Node regressions and the web build. Results below.

## Implementation notes

Baseline includes Task 322.

The pinned canvas renderer used Ghostty's public row reader, which cloned every cell even for synchronous, read-only drawing. In the initial four-pane sample that cloning accounted for about 94 MB of 121 MB allocated. Sparse reads made a second copy of the already isolated row.

The web build marks the six pinned canvas row reads with the renderer identity. The viewport reader only lends decoded cells to that renderer on the live screen. Bulk reads slice the decoded pool once per requested row without cloning each cell. Sparse reads share their paint-local copy. Scrolling keeps independent cells because it may retain the bottom row. Unmarked reads still receive independent copies. The source patch checks the expected call sites and fails if they change. No extra cross-frame pool, host, WASM or protocol changes.

### Allocation profiling

Temporary Playwright harness based on the Task 320 paint probe and the repository's load fixture. Chromium 159.0.8154.6, headless, Apple M5 Max. Used CDP HeapProfiler.startSampling with a 32,768-byte interval and both includeObjectsCollectedByMinorGC and includeObjectsCollectedByMajorGC enabled. Summed profile node selfSize. Counted complete MinorGC events in v8 and devtools.timeline tracing, after a pre-run collection. Excluded post-paint pixel hashing from both profiled builds because iterating the readback buffer dominated the first trace. Pixel verification ran separately.

Medians of three runs per version. Allocation estimates are cumulative decimal MB, including fixture setup. These are not retained heap or process memory measurements. GC times sum traced minor collections in milliseconds.

| Workload | Sampled MB before → after | Minor collections | Minor GC ms |
| --- | ---: | ---: | ---: |
| Four panes, 2 MiB/s total for 4 s | 116.4 → 20.7 | 69 → 12 | 10.34 → 2.51 |
| Sparse redraw | 19.2 → 11.0 | 9 → 6 | 2.06 → 1.37 |
| Repeated redraw | 92.4 → 19.2 | 51 → 10 | 7.92 → 1.75 |
| All rows changing | 90.9 → 15.0 | 50 → 8 | 4.24 → 0.94 |

All profiled four-pane runs drained their input. Median paint count rose from 685 to 697, so fewer paints did not account for the allocation drop. Major collection counts stayed at two per run.

### Browser checks

Paired Task 320 synthetic 160×60 paint benchmark against the saved Task 322 bundle, scale 2, bundled JetBrains Mono 14px, three runs, 16 warmup and 80 measured frames each. Median run mean in milliseconds without profiling.

| Workload | WebKit 27.2 before → after | Chromium before → after |
| --- | ---: | ---: |
| Sparse | 0.763 → 0.638 | 0.323 → 0.300 |
| Repeated | 1.675 → 1.138 | 0.866 → 0.484 |
| All rows changing | 2.075 → 2.088 | 2.075 → 1.860 |

All 18 final comparisons matched full repaints exactly. All 216 separate original-versus-candidate pixel comparisons passed with the Task 321 probe on both engines at ratios 1.25 and 2, including selection, cursor, images, palette, Unicode and screen switches. No physical iPad, battery, live server or real Codex session measurements.

- Passed `node --test web/terminal-viewport.test.mjs scripts/ghostty-web-paint-rows.test.mjs` (13 tests). Covered painter identity, independent public and retained scroll rows, memory growth, sparse-to-bulk transition and upstream source changes.
- Passed `npm run build:web` with byte-for-byte match to the profiled candidate, `node --test internal/terminalcore/core.test.mjs web/*.test.mjs scripts/*.test.mjs extensions/firefox-clipboard/bridge.test.mjs` (1,258 tests), `go test ./web` (retried with build cache access) and `git diff --check`.
- Ran `scripts/benchmark-terminal-browser.mjs` with both engines and the saved baseline. All eight unprofiled four-pane load runs drained every byte and painted every echo. WebKit p95 receive-to-paint ranged from 14–15 ms before and 14–16 ms after, Chromium 14.8–15.2 ms before and 14.4–14.9 ms after. No clear latency change. All 120 scroll comparisons passed at ratio 2 with the scroll cache active. Single-run ASCII and Unicode mean paint differences ranged from −0.038 ms to +0.020 ms.
