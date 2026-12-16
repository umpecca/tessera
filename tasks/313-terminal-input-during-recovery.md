# Task 313: Handle interrupted typing and paste safely

Status: complete (2026-12-15).

## Request

Avoid sending uncertain keystrokes or pending paste commands into a replacement shell.

## Scope

Evaluate buffering and guard terminal typing, control keys and image paste during recovery.

The user approved this work under [Task 303](303-workspace-continuity-and-reconnection.md) and requested separate records afterward.

## Acceptance criteria

- [x] Blocked input gives immediate feedback.
- [x] Text, Enter, control keys and paste attempted during a failed or pending probe are never queued for replay.

## Verification

Terminal connection tests passed for refused input during a probe and disconnect, followed by fresh input on recovery.

See [Task 303 verification](303-workspace-continuity-and-reconnection.md#verification) for the commands and shared test results.

## Implementation notes

Individual keystrokes lack delivery acknowledgements. Task 303 therefore uses visible refusal and no replay.

Related files

- [`web/terminal-view.mjs`](../web/terminal-view.mjs)
- [`web/terminal-input-bridge.mjs`](../web/terminal-input-bridge.mjs)
- [`web/terminal-connections.test.mjs`](../web/terminal-connections.test.mjs)
