# Task 306: Apply safe layout changes in place

Status: complete (2026-12-15).

## Request

Pick up edits from another device while preserving live panes.

## Scope

Allow simple moves, resizes and appended terminals on a clean workspace. Check for new local edits before applying a fetched document.

The user approved this work under [Task 303](303-workspace-continuity-and-reconnection.md) and requested separate records afterward.

## Acceptance criteria

- [x] Existing pane instances survive supported changes.
- [x] A local edit made while fetching prevents automatic application.

## Verification

Workspace persistence tests passed for moves, additions and edits during fetch. Chromium and WebKit confirmed a remote move in place.

See [Task 303 verification](303-workspace-continuity-and-reconnection.md#verification) for the commands and shared test results.

## Implementation notes

Automatic merging excludes removals, changes of pane type and incompatible content.

Related files

- [`web/workspace-lifecycle.mjs`](../web/workspace-lifecycle.mjs)
- [`web/workspace-persistence.mjs`](../web/workspace-persistence.mjs)
- [`web/phone-workspace.mjs`](../web/phone-workspace.mjs)
- [`web/workspace-persistence.test.mjs`](../web/workspace-persistence.test.mjs)
