# Task 310: Recover the active terminal first

Status: complete (2026-12-15).

## Request

Let typing resume while other visible terminals are still reconnecting.

## Scope

Coordinate browser wake, foreground and native network notifications. Keep hidden output paused.

The user approved this work under [Task 303](303-workspace-continuity-and-reconnection.md) and requested separate records afterward.

## Acceptance criteria

- [x] Overlapping signals share a recovery attempt.
- [x] The focused terminal is handled first and can become ready independently of background panes.

## Verification

Connectivity, native bridge and hidden output tests passed. Chromium also exercised the simulated iPad bridge.

See [Task 303 verification](303-workspace-continuity-and-reconnection.md#verification) for the commands and shared test results.

## Implementation notes

The shared client combines signals within 250 ms. Explicit retry remains available.

Related files

- [`web/server-connectivity.mjs`](../web/server-connectivity.mjs)
- [`web/server-connectivity.test.mjs`](../web/server-connectivity.test.mjs)
- [`web/terminal-view.mjs`](../web/terminal-view.mjs)
- [`web/terminal-hidden-output.test.mjs`](../web/terminal-hidden-output.test.mjs)
- [`web/native-app.mjs`](../web/native-app.mjs)
- [`web/native-app.test.mjs`](../web/native-app.test.mjs)
