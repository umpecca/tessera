# Task 340: Cycle session and window lists

Status: complete (2026-12-17).

## Request

Keep Ctrl held after opening Session List or Window List and tap semicolon or L repeatedly to step through available entries.

## Scope

- Approval recorded from the user's explicit request for both shortcuts. Use the existing shared Ctrl/Cmd handling.
- Keep single presses and ordinary list navigation intact. After a repeated press, activate on modifier release. Preserve Escape cancellation and ignore key auto-repeat.

## Acceptance criteria

- [x] Both lists advance in displayed order from the current entry and wrap. A two-entry list can switch on the second tap.
- [x] A single shortcut still opens the list. Escape, dismissal and blur cannot cause a later unintended switch.
- [x] Regression checks and documentation cover both shortcuts.

## Verification

- Run focused and full web tests and exercise the shared keyboard paths in local browsers.
- `node --test web/session-list.test.mjs` passed 12 tests. `node --test web/*.test.mjs` passed 1,203 tests. The full release JavaScript test command passed 1,291 tests.
- `go test ./...`, `go build -o <temporary server> ./cmd/tessera` and `git diff --check` passed.
- Headless Chromium and WebKit against an isolated local server with three sessions and three PTYs per session verified single presses, fresh shortcut dismissal, wraparound, Escape and switching only on Control release. Cmd, two-item lists, blur and auto-repeat covered by unit tests. No physical Magic Keyboard or iPad test.

## Implementation notes

- Shared desktop interactions track the original modifier and highlighted entry. While held, start on the current item. A single tap and release leaves Session List highlighting the previous session as before. Repeated taps advance the selection and release activates it once, avoiding intermediate workspace loads.
- Ignore stale selections and cancel on focus loss. Browser panes relay repeat and composition flags and forward modifier release. Updated Help, workspace documentation and changelog.

## Follow-up (2026-12-17)

User confirmed both shortcuts should keep the current entry highlighted after a single tap and activate only after cycling. This supersedes the previous session shortcut default. Preserve other list entry points.

- [x] Check both lists for stable single-tap highlights and activation after additional taps.
- [x] Update workspace guide and changelog. Run focused and full web tests and git diff --check.

Removed the release-time selection change in desktop interactions. The regression test reproduced the jump before the fix and now passes for Ctrl and Cmd on both lists. Updated the view comment and documentation.

`node --test web/session-list.test.mjs` passed 12 tests. `node --test web/*.test.mjs` passed 1,203 tests. `git diff --check` passed. No live browser or physical MacBook check for this follow-up.
