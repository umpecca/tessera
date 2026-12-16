# Task 309: Check terminal socket health after wake

Status: complete (2026-12-15).

## Request

Keep responsive sockets and replace stale ones promptly.

## Scope

Add a JSON ping and matching pong on the existing terminal transport. Bound the wait for open sockets and ongoing handshakes.

The user approved this work under [Task 303](303-workspace-continuity-and-reconnection.md) and requested separate records afterward.

## Acceptance criteria

- [x] Only the matching response completes the probe.
- [x] An unresponsive socket is replaced once. Late responses cannot revive a retired pane.

## Verification

Terminal connection tests and Go WebSocket transport tests passed. A simulated Chromium wake initially replaced one responsive socket. Post-change Chromium and WebKit checks kept the socket.

See [Task 303 verification](303-workspace-continuity-and-reconnection.md#verification) for the commands and shared test results.

## Implementation notes

The deadline ranges from 300 to 1200 ms based on earlier responses. Connecting sockets get 1500 ms. Cellular timing remains unmeasured.

Related files

- [`internal/httpapi/terminal.go`](../internal/httpapi/terminal.go)
- [`internal/httpapi/terminal_transport_test.go`](../internal/httpapi/terminal_transport_test.go)
- [`web/terminal-connections.mjs`](../web/terminal-connections.mjs)
- [`web/terminal-connections.test.mjs`](../web/terminal-connections.test.mjs)
