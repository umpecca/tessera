# Task 315: Verify recovery support by pane type

Status: complete (2026-12-15).

## Request

Establish which sessions can resume and what still needs explicit reconnect.

## Scope

Verify terminal replay and kept RDP viewer behavior. Review Browser, VNC and TN3270 lifetimes.

The user approved this work under [Task 303](303-workspace-continuity-and-reconnection.md) and requested separate records afterward.

## Acceptance criteria

- [x] Confirm small-gap terminal replay and RDP viewer attachment behavior in tests.
- [x] Document Browser continuity and the current VNC and TN3270 limits.

## Verification

Go HTTP, terminal and RDP session tests passed, including real local PTY replay and RDP viewer tests. Chromium exercised Browser navigation. No external RDP, VNC or mainframe session was tested.

See [Task 303 verification](303-workspace-continuity-and-reconnection.md#verification) for the commands and shared test results.

## Implementation notes

Safe desktop updates keep Browser panes mounted. RDP reattachment requires a retained session. VNC requires Connect after a drop and fresh trust or credential decisions where needed. TN3270 retention would need host-owned screen state, authorization and expiry. This task covers assessment only.

Related files

- [`internal/httpapi/terminal_transport_test.go`](../internal/httpapi/terminal_transport_test.go)
- [`internal/rdpsession/viewer_test.go`](../internal/rdpsession/viewer_test.go)
- [`web/vnc-view.mjs`](../web/vnc-view.mjs)
- [`web/tn3270-controller.mjs`](../web/tn3270-controller.mjs)
- [`ARCHITECTURE.md`](../ARCHITECTURE.md)
