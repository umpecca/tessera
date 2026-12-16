# Task 312: Verify visual continuity across sleep and roaming

Status: pending physical device acceptance (2026-12-15).

## Request

Check that work resumes in place with a Magic Keyboard and across phone visits.

## Scope

Exercise existing shared rendering, focus and privacy behavior on real devices.

The user approved this work under [Task 303](303-workspace-continuity-and-reconnection.md) and requested separate records afterward.

## Acceptance criteria

- [x] Browser checks cover selection, scrolling, keyboard geometry and resume without focus theft.
- [ ] Verify lock, prolonged sleep, WebKit termination and privacy cover on a physical iPad.
- [ ] Use a phone during a running Codex session and roam between Wi-Fi and cellular over Tailscale. Check input, output, layout and focus.

## Verification

Chromium smoke tests passed with simulated viewport changes and an iPad bridge. Playwright WebKit passed the two-client checks. The remaining scenarios require physical devices.

See [Task 303 verification](303-workspace-continuity-and-reconnection.md#verification) for the commands and shared test results.

## Implementation notes

Keep the device results separate from browser simulation. Record observations against the timing targets in Task 303.

Related files

- [`scripts/frontend-smoke.mjs`](../scripts/frontend-smoke.mjs)
- [`web/native-app.mjs`](../web/native-app.mjs)
- [`web/terminal-view.mjs`](../web/terminal-view.mjs)
- [`web/terminal-hidden-output.test.mjs`](../web/terminal-hidden-output.test.mjs)
