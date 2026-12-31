# Task 350: Keyboard navigation across web modals

Status: complete with automated verification, physical iPad check pending (2026-12-31).

## Request

Make Tab and Shift+Tab reliably move focus among fields and buttons in every Tessera web modal, particularly Create Session and Destroy Session on iPad.

## Scope

- Audit web dialogs and use explicit keyboard focus movement in the topmost modal, including nested dialogs. Preserve existing specialized keyboard controls and non-modal terminal input.
- Add regression tests, documentation and changelog. Task 342 covered sign-in only.
- Approval: user selected all web modals in response to the scope question.

## Acceptance criteria

- [x] Tab cycles Session name → Cancel → Create/Rename → Session name. Destroy starts on Cancel and Tab moves to Destroy. Shift+Tab reverses the order.
- [x] Other web modals cycle visible enabled controls, skipping hidden, disabled and non-tabbable elements. Focus stays inside the active modal.
- [x] Tab alone never submits. Enter, Escape, modified shortcuts and terminal Tab outside modals retain their behavior.

## Verification

- `node --test web/modal-tab.test.mjs` passed all 4 tests. `node --test web/*.test.mjs` passed 1,230 tests. `git diff --check` passed.
- Built an isolated binary with `go build -o "$tmp/tessera350" ./cmd/tessera`. Ran `node scripts/foreground-focus-smoke.mjs --binary="$tmp/tessera350" --playwright="$tmp/node_modules/playwright/index.mjs" --output="$tmp/results350"`. All six Chromium and WebKit runs passed with browser, simulated standalone and simulated native modes. Checked Settings, palette, Create, Rename and Destroy with keyboard events and disposable sessions. Cancelled actions without destroying a session.
- The first run opened the second fixture session. The test now names the terminal session in the URL. A later WebKit run exposed a timing race when blurring Find before the palette's scheduled focus handoff. The smoke test now waits one animation frame before simulating the separate resume.
- Physical iPad and hardware keyboard verification pending. Other dialogs were audited by code and shared-handler tests, not individually exercised on device.

## Implementation notes

- The document capture listener in web/application-events.mjs checks the open HTML dialog or highest visible overlay, using document order for equal stacking levels. Covers settings-style dialogs (including session actions, sign-in, recovery, clipboard, update and help), lists, command palette, user and folder pickers, phone sheet and speed test. Pane-local RDP/VNC dialogs already cycle controls explicitly. Standalone login retains its own handler.
- Recompute enabled controls for each Tab and leave activation to the focused control. Documented navigation in docs/workspace.md and CHANGELOG.md. No deployment.
