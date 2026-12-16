# Task 305: Reconcile equivalent workspace revisions

Status: complete (2026-12-15).

## Request

Recover from a redundant revision or a lost save acknowledgement without discarding an edit.

## Scope

Compare saved pane data and recognize the client's own outstanding revision token.

The user approved this work under [Task 303](303-workspace-continuity-and-reconnection.md) and requested separate records afterward.

## Acceptance criteria

- [x] An equivalent remote revision permits one retry with current local content.
- [x] A second rejection pauses saves. Incompatible archived content stays protected.
- [x] A reconnect can recognize a previously committed save whose response was lost.

## Verification

Workspace persistence tests passed for a lost acknowledgement, bounded retry, stale sessions and conflicting archive content.

See [Task 303 verification](303-workspace-continuity-and-reconnection.md#verification) for the commands and shared test results.

## Implementation notes

Retains the conditional whole-workspace writes introduced by Task 050.

Related files

- [`web/workspace-persistence.mjs`](../web/workspace-persistence.mjs)
- [`web/workspace-persistence.test.mjs`](../web/workspace-persistence.test.mjs)
