# Task 314: Preserve phone drafts and guard delayed Enter

Status: complete (2026-12-15).

## Request

Keep a refused draft available and stop delayed input from crossing connections.

## Scope

Guard phone compose, delayed Enter and asynchronous clipboard actions against terminal and socket changes.

The user approved this work under [Task 303](303-workspace-continuity-and-reconnection.md) and requested separate records afterward.

## Acceptance criteria

- [x] A refused send leaves the compose text intact.
- [x] Replacing the socket before the delayed Enter prevents submission on the new connection.

## Verification

Phone input and scroll mode tests passed for draft retention, replacement sockets and stale paste targets.

See [Task 303 verification](303-workspace-continuity-and-reconnection.md#verification) for the commands and shared test results.

## Implementation notes

The draft remains available for the user to send manually.

Related files

- [`web/phone-input.mjs`](../web/phone-input.mjs)
- [`web/phone-input.test.mjs`](../web/phone-input.test.mjs)
- [`web/phone-workspace.mjs`](../web/phone-workspace.mjs)
- [`web/phone-scroll-mode.test.mjs`](../web/phone-scroll-mode.test.mjs)
