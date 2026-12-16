# Task 307: Keep terminals usable during workspace conflicts

Status: complete (2026-12-15).

## Request

Let someone finish terminal work after another client changes the same workspace.

## Scope

Provide a way to dismiss the conflict while keeping autosave paused and the latest workspace available by reload.

The user approved this work under [Task 303](303-workspace-continuity-and-reconnection.md) and requested separate records afterward.

## Acceptance criteria

- [x] Conflicting drags on two clients still trigger revision protection.
- [x] Keep Working Without Saving dismisses the prompt without overwriting the other client.

## Verification

Two-client Chromium and WebKit checks passed for conflicting drags and dismissal. The Chromium smoke test also confirmed conflict detection.

See [Task 303 verification](303-workspace-continuity-and-reconnection.md#verification) for the commands and shared test results.

## Implementation notes

Reloading discards unsaved layout changes. Dismissal does not resume autosave.

Related files

- [`web/workspace-lifecycle.mjs`](../web/workspace-lifecycle.mjs)
- [`web/workspace-persistence.test.mjs`](../web/workspace-persistence.test.mjs)
- [`docs/workspace.md`](../docs/workspace.md)
