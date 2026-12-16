# Task 333: Pause hidden terminal text blinking

Status: complete (2026-12-16).

## Request

Stop unnecessary timer callbacks for blinking text in hidden terminal panes and background tabs.

## Scope

- Approval: user selected item 1 after the background CPU investigation. Limit changes to SGR 5 text blink scheduling. Preserve visible blink behavior, cursor handling and existing output policies.

## Acceptance criteria

- [x] No text blink callbacks while the pane or document is hidden.
- [x] On reveal restore text and restart blinking only when appropriate.
- [x] Cover repeated visibility changes and disposal, and verify in WebKit and Chromium.

## Verification

Run focused and full browser module tests, rebuild the browser bundle and repeat the isolated browser probe.

## Implementation notes

The prior read-only investigation observed 24 callbacks per four seconds for three hidden panes containing blinking text in each engine. No hidden terminal frames were painted. Browser visibility was simulated. Physical iPad battery impact is unknown.

- Shared pane and document visibility handling in web/terminal-entry.js stops the text timer and resets its phase when hidden. A pending full redraw lets the existing renderer decide whether blinking is still needed on reveal. Rebuilt web/vendor/terminal.js and updated docs/terminal.md and CHANGELOG.md.
- The new web/terminal-entry.test.mjs regression reproduced the remaining timer before the fix. It covers overlapping visibility changes, both blink phases, removal of blinking content and disposal.
- `node --test web/terminal-{entry,text-blink,cursor-blink,render-scheduler,visibility,hidden-output}.test.mjs` passed 89 tests. `node --test web/*.test.mjs` passed all 1,184 tests. `npm run build:web`, `go build -o <temporary binary> ./cmd/tessera` and scoped `git diff --check` passed.
- In headless Chromium and WebKit with three local PTYs displaying SGR 5 text, counted 500 ms callbacks over four seconds per stage. Each engine recorded 24 with all visible, 8 after minimizing two, 0 when simulating a hidden page, 8 when returning to that page and 24 after restoring both windows. Before the fix both hidden stages recorded 24. No hidden pane painted. No live iPad suspension or battery measurements.
