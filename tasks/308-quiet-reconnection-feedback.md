# Task 308: Keep reconnect feedback nonblocking

Status: complete (2026-12-15).

## Request

Let short interruptions pass quietly and offer help during longer outages.

## Scope

Extend Task 277 with staged feedback in the shared web client and silent recovery.

The user approved this work under [Task 303](303-workspace-continuity-and-reconnection.md) and requested separate records afterward.

## Acceptance criteria

- [x] Ordinary outages stay quiet for one second, then show a small indicator and more detail at five seconds.
- [x] Retry appears at 15 seconds and help at 30 seconds. Success clears the notice silently.
- [x] The required server update reload action remains available.

## Verification

Simulated time and health checks passed in the connectivity suite. A simulated Chromium wake no longer showed a success message.

See [Task 303 verification](303-workspace-continuity-and-reconnection.md#verification) for the commands and shared test results.

## Implementation notes

Authentication, trust and server update decisions retain their dedicated prompts.

Related files

- [`web/server-connection.mjs`](../web/server-connection.mjs)
- [`web/server-connectivity.mjs`](../web/server-connectivity.mjs)
- [`web/server-connectivity.test.mjs`](../web/server-connectivity.test.mjs)
- [`web/styles.css`](../web/styles.css)
- [`web/terminal-view.mjs`](../web/terminal-view.mjs)
