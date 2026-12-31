# Task 352: Fix the five keyboard audit findings

Status: complete (2026-12-31).

## Request and scope

The user explicitly approved all five findings ("ok fix all 5"). Follow up on Task 350's modal Tab handling. Limit changes to keyboard behavior and regression coverage, documentation and changelog.

## Acceptance criteria

- [x] Closing Help, Sessions, Create/Destroy Session and Set Window Title restores typing in the active pane when no other UI owns focus.
- [x] Space types a space in session search without switching sessions.
- [x] Escape closes only the nested session action and returns focus to its opener. Cancel does the same.
- [x] Arrow navigation on a session action keeps focus on the corresponding action.
- [x] Tab and Shift+Tab cycle through enabled terminal Find controls and Escape closes from each control.

## Verification

- `node --test web/modal-tab.test.mjs web/terminal-find.test.mjs` passed all 10 tests. `node --test web/*.test.mjs` passed all 1,238 tests.
- `go build -o /private/tmp/tessera349.HiN25k/tessera352 ./cmd/tessera` and `go test ./web` passed.
- `node scripts/foreground-focus-smoke.mjs --binary=/private/tmp/tessera349.HiN25k/tessera352 --playwright=/private/tmp/tessera349.HiN25k/node_modules/playwright/index.mjs --output=/private/tmp/tessera349.HiN25k/results352` passed in Chromium 159 and WebKit 27.2, each in browser, simulated standalone and simulated native modes. The disposable server test checked outgoing terminal input after dismissal and canceled all session actions. Physical iPad hardware remains untested.

## Implementation notes

- Audit reproduced all five failures with simulated Home Screen mode on Chromium and WebKit before changes.
- Reused the guarded pane focus helper and Tab handler. Sessions keeps row controls mounted during keyboard navigation and restores the opener or falls back to search when the list changes. Find returns to the input when navigation disables the focused button.
- Updated workspace and terminal guides and the changelog. No native client changes.
