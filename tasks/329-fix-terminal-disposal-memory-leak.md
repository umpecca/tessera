# Task 329: Release retired browser terminals

Status: complete (2026-12-16).

## Request

Fix the two document mouse listeners retaining retired terminals found in Task 328.

## Scope

- Pair listener setup and teardown in the pinned ghostty-web build integration. Rebuild the shared client and verify disposal without changing live selection or server history.
- Approval: user directed this fix after the Task 328 findings.

## Acceptance criteria

- [x] Remove both stale handlers on disposal and handle terminal open failure.
- [x] Verify collection across repeated switches and pane closure.
- [x] Preserve live selection and mouse release outside the terminal.

## Verification

Run regression tests, rebuild web assets, rerun the Task 328 memory probe and exercise mouse selection and pane closure in isolated browsers.

## Implementation notes

Preserve prior work. Server memory profiling is separate.

### Implementation and results

- Added a guarded build transform in `scripts/ghostty-web-mouse-cleanup.mjs` for ghostty-web 0.4.0. The selection manager saves and removes its document mousedown handler and records only whether a drag started inside its canvas. Surviving panes no longer hold the last press target. Terminal cleanup removes mouseup even when disposal or failed open already cleared isOpen.
- Integrated the transform in scripts/build-web.mjs, regenerated web/vendor/terminal.js and updated docs/terminal-core.md and CHANGELOG.md. No server or scrollback changes.
- `npm run build:web`, `go build -o <temporary binary> ./cmd/tessera` and scoped `git diff --check` passed. `node --test scripts/ghostty-web-*.test.mjs web/*.test.mjs` passed 1,192 tests. New regression tests exercise the patched dependency against a simulated document with two terminals, including cleanup with isOpen false and changed or duplicate upstream sites. No live open failure was injected.
- Repeated Task 328's temporary Playwright workload against the rebuilt binary, with 720,000 lines across six PTYs and 41 session switches per engine. Both Chromium and WebKit went from 123 retained old terminal objects and canvases each to zero at the final sample. Chromium forced collections and WebKit used natural collection. Scrollback still reached 10,000 rows per populated pane.
- With three live panes, Chromium ended at 460 DOM nodes and 580 listeners, matching startup, compared with 5,995 and 8,083 before. Final used JS heap fell from 23.41 to 4.27 MiB in these runs. This excludes native canvas storage and is not total browser memory.
- In both engines, Playwright dragged across live output and released outside the canvas, verified selected text and ended drag state, closed a temporary shell via the Operator theme's title-bar close button and repeated selection in another pane. The closed terminal, canvas, state, socket and pane all became collectible. WebKit required further output before collection was observed.
- No physical iPad or overnight test. Server RSS growth during restoration remains separate.
