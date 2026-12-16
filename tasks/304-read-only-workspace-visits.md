# Task 304: Skip saves on read-only workspace visits

Status: complete (2026-12-15).

## Request

Checking a terminal on a phone should leave the desktop revision alone.

## Scope

Flush pending work on backgrounding and session navigation. Share an in-flight save.

The user approved this work under [Task 303](303-workspace-continuity-and-reconnection.md) and requested separate records afterward.

## Acceptance criteria

- [x] A read-only visit and clean navigation issue no workspace PUT.
- [x] Pending edits still save once.

## Verification

Two Chromium clients reproduced the phone PUT and desktop 409 before the fix. The Chromium smoke suite and separate Chromium and WebKit checks passed after the fix. Workspace persistence tests covered clean navigation and in-flight saves.

See [Task 303 verification](303-workspace-continuity-and-reconnection.md#verification) for the commands and shared test results.

## Implementation notes

The smoke fixture recognizes the current startup banner and sets the 12px starting size its font test assumes. The application default remains 14px.

Related files

- [`web/workspace-lifecycle.mjs`](../web/workspace-lifecycle.mjs)
- [`web/workspace-persistence.mjs`](../web/workspace-persistence.mjs)
- [`web/workspace-persistence.test.mjs`](../web/workspace-persistence.test.mjs)
- [`scripts/frontend-smoke.mjs`](../scripts/frontend-smoke.mjs)
