# Task 349: Restore terminal keyboard focus in the installed Home Screen web app

Status: complete (automated checks passed, physical iPad verification tracked in Task 312) (2026-12-31).

## Request

Resume typing in the active terminal after switching apps without tapping it again.

## Scope

- Follow up on Task 261 for installed Home Screen terminals. Recheck focus briefly after resume, including when the input initially appears focused but loses it during foregrounding. Keep retries bounded and cancellable. Preserve ordinary tab and native behavior.
- Update tests, remote access documentation and changelog. No synthetic input or forced software keyboard.
- Approval: user explicitly approved the revised Home Screen scope.

## Acceptance criteria

- [x] Returning to the installed app with lost or transient focus targets the visible foreground terminal without selecting another pane or sending input.
- [x] Existing fields, overlays, selections, phone non-typing modes and intervening user input remain protected.
- [x] Ordinary tabs and native callers retain their existing behavior.

## Verification

- Both new regression tests failed before the fix. Afterward `node --test web/foreground-focus.test.mjs` passed 23 tests and `node --test web/*.test.mjs` passed all 1,226.
- Built an isolated test binary with `go build -o "$tmp/tessera" ./cmd/tessera`. Ran `node scripts/foreground-focus-smoke.mjs --binary="$tmp/tessera" --playwright="$tmp/node_modules/playwright/index.mjs" --output="$tmp/results"`. All six Chromium and WebKit scenarios passed against a temporary loopback server. Real terminal DOM, simulated lifecycle, delayed blur and platform flags. No synthetic terminal input or focus-only resize observed.
- Physical iPad app switching, external keyboard and software keyboard behavior remain unverified. No deployment or running server restart.

## Implementation notes

- User clarified the target is the installed Home Screen app. Existing retries stop immediately if the input initially appears focused or focus succeeds. This is a possible timing gap, unconfirmed on device. Physical Home Screen testing remains tracked under Task 312.
- Reused the existing ten 100 ms retries after either initial or restored terminal focus, without refocusing while the terminal owns focus. Pointer and keyboard events cancel pending work. Updated the smoke script to accept the current startup summary, and updated remote access docs and changelog.
