# Task 334: Limit busy inactive terminal output to 30 fps

Status: complete (2026-12-16).

## Request

Try extending the existing 30 fps output limit to fully visible inactive terminals while keeping active terminals responsive.

## Scope

- Approval: user directed this experiment after Task 333. Benchmark the shared client with coalescing enabled. Keep existing settings and visibility, parsing, input and recovery behavior.

## Acceptance criteria

- [x] Compare three busy side-by-side terminals before and after in Chromium and WebKit.
- [x] Keep active and interactive output responsive and deliver the last pending frame.
- [x] Verify existing coalescing controls, recovery and hidden panes.

## Verification

Run isolated browser comparisons, scheduler tests, full web tests and the web build. Record performance and tradeoffs before deciding whether to retain the change.

## Implementation notes

Preserve prior changes. Earlier roadmap numbers were tentative. Task 333 was the preceding work item.

### Implementation and results

Retained the change. With Paint coalescing on, the scheduler applies the existing 30 fps output limit to all visible inactive terminals. Removed the partial overlap calculation. Complete coverage, minimization and page visibility still control pausing. The extra delay is bypassed for activation, recent input, forced redraw and recovery. Updated the settings description, docs/terminal.md, CHANGELOG.md and browser bundle.

Temporary Playwright probes compared Task 333 and Task 334 binaries on loopback, each with three side-by-side PTYs at 2× pixel ratio rewriting 12 rows 60 times per second. Each run sampled four seconds before and four seconds after transferring focus from the third pane to the first. Timings sum scheduled terminal frame work in the two inactive panes across those eight seconds. Rates are average draws per second per pane.

| Browser | Inactive fps before → after | Inactive draw time before → after | Active fps before → after |
| --- | ---: | ---: | ---: |
| WebKit | 53.7 → 26.5 | 221 → 150 ms | 53.5 → 53.6 |
| Chromium | 60.1 → 30.0 | 178.7 → 115.6 ms | 60.1 → 56.5 |

All panes received 240 writes per four-second sample in these comparisons. The newly active pane started its next draw after 6 ms in WebKit and 6.3 ms in Chromium. Both engines retained focus and reached the final numbered output. A further check compared the upper third of each canvas containing the numbered output against a forced repaint. All six comparisons matched. In the second Chromium run the first pane was already selected, so that run was used for pixel verification only.

The tradeoff is lower visual cadence for inactive output. Active rates varied with scheduling and the normal quiet window. The active pane had no new cap. No physical iPad, actual Codex, battery or overall CPU savings claim.

### Checks

- Three new or updated scheduler cases failed on the old behavior and passed with the change. Deterministic 60 and 120 Hz tests verify active priority, 30 fps inactive paints and switching roles. Tests also cover final output, typing, disabling coalescing, full redraws and recovery.
- `node --test web/terminal-{render-scheduler,visibility,hidden-output}.test.mjs` passed 53 tests. `node --test web/*.test.mjs` passed 1,184 tests.
- `npm run build:web`, `go build -o <temporary binary> ./cmd/tessera` and scoped `git diff --check` passed.
