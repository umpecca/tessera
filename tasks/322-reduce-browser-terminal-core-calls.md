# Task 322: Reduce browser terminal core calls

Status: complete (2026-12-15).

## Request

Investigate and prototype skipping redundant browser metadata checks after terminal writes.

## Scope

- Use core state to avoid polling unchanged title, working directory, pointer, colors, reverse video and cursor. Inspect image cleanup for savings.
- Approval: user directed implementation of Task 322, retaining only measured gains with correct behavior.

## Acceptance criteria

- [x] Measure current and candidate call counts and browser performance in WebKit and Chromium.
- [x] Preserve event ordering, split writes, reset and snapshot behavior, graphics and normal rendering.
- [x] Keep changes only when benchmarks demonstrate meaningful gains. Record tradeoffs and tests.

## Verification

- Passed `npm run build:terminal-core`, `npm run build:web` and `npm run verify:terminal-core` with local Git mirrors of the pinned sources, Zig 0.15.2 and six Zig tests. Confirmed the generated bundle embeds the exact WASM and SHA-256 and matches the benchmarked bundle.
- Passed `node --test web/terminal-entry.test.mjs` and `node --test internal/terminalcore/core.test.mjs web/*.test.mjs scripts/*.test.mjs extensions/firefox-clipboard/bridge.test.mjs` (1,255 tests). Added real WASM tests for individual queues, split and partial drains, observed calls and combined metadata changes. Updated the clipboard regression to verify lazy allocation after completion.
- Passed `go test ./...`, `go vet ./internal/terminalcore ./internal/terminal`, Zig formatting and `git diff --check`.
- Ran the Task 321 temporary pixel probe against the saved Task 321 bundle. All 216 frame comparisons matched across both browsers and ratios 1.25 and 2, including images, cursor, colors, Unicode, selection, resizing and alternate screens.

### Browser measurements

Headless WebKit 27.2 and Chromium 159.0.8154.6 on Apple M5 Max. Used a temporary variant of `scripts/benchmark-terminal-browser.mjs --group=parse` with the previous bundle as baseline. A same-page run verified equal final viewports across six workloads per engine and counted exported calls separately from timing. A warmed ordinary write fell from 12 calls to 3 including the write. The combined metadata and query case fell from 20 to 18.

Same-page order skewed the timings. Timed each bundle on its own page without counters, alternating order for four runs per engine. Small inputs warmed for 30,000 writes then ran 15 batches of 12,000. Large inputs warmed for 100 and ran 15 batches of 150. Median microseconds per write, excluding animation frame waits and paint.

| Workload | WebKit before → after | Chromium before → after |
| --- | ---: | ---: |
| Single x | 0.178 → 0.153 | 0.238 → 0.167 |
| ANSI build redraw | 0.753 → 0.731 | 0.685 → 0.626 |
| OSC 9 progress | 0.667 → 0.653 | 0.451 → 0.385 |
| Title, directory and cursor position query | 2.750 → 2.758 | 1.513 → 1.507 |
| 8,432-byte build output | 68.22 → 69.33 | 76.58 → 76.84 |
| Unicode | 231.11 → 229.78 | 234.71 → 234.78 |

Retained for the small-write improvements, including 14% and 30% for echo. Bulk build output measured 1.6% slower in WebKit and 0.3% slower in Chromium. No claim about physical iPad latency, battery life or live-server performance.

## Implementation notes

Baseline includes Tasks 319 and 321. Preserve prior work.

- Added two read-only browser exports. One detects pending response queues. The other returns a field mask using the browser's observed values. The first prototype refreshed every field for any metadata change. The retained version limits those reads while preserving callback order and the initial sync.
- Kept image pruning unchanged. It makes no core calls without cached images and must check existing image lifetimes. The host write path and wire protocol are unchanged. Rebuilding the shared WASM changes its compatibility hash. Updated the browser bundle, docs and changelog.
