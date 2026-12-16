# Task 311: Record terminal recovery diagnostics

Status: complete (2026-12-15).

## Request

Make delays and unnecessary replacements observable without collecting terminal content.

## Scope

Expose the latest recovery measurements through Copy diagnostics in Settings.

The user approved this work under [Task 303](303-workspace-continuity-and-reconnection.md) and requested separate records afterward.

## Acceptance criteria

- [x] Record trigger, reachability, active readiness, first subsequent paint and completion for participating terminals.
- [x] Include replay byte counts, replacements, resets and the navigation reload flag.

## Verification

Connectivity timing tests, Go replay checks and the web build passed. The single loopback sample and baseline limitations are in Task 303.

See [Task 303 verification](303-workspace-continuity-and-reconnection.md#verification) for the commands and shared test results.

## Implementation notes

First paint measures the first render following attachment or a pong. It does not establish that all replayed output has appeared. The reload flag describes the current page navigation.

Related files

- [`web/compatibility.mjs`](../web/compatibility.mjs)
- [`web/settings-view.mjs`](../web/settings-view.mjs)
- [`web/server-connectivity.mjs`](../web/server-connectivity.mjs)
- [`web/terminal-entry.js`](../web/terminal-entry.js)
- [`web/vendor/terminal.js`](../web/vendor/terminal.js)
- [`web/terminal-connections.mjs`](../web/terminal-connections.mjs)
- [`internal/httpapi/terminal.go`](../internal/httpapi/terminal.go)
- [`internal/httpapi/terminal_transport_test.go`](../internal/httpapi/terminal_transport_test.go)
