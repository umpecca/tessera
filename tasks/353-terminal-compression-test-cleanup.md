# Task 353: Wait for the terminal compression test handler

Status: complete (2026-12-31).

## Request

Fix the intermittent temporary directory cleanup failure in the v1.18.5 Linux AMD64 release job.

## Scope

- The user explicitly approved the proposed test-only fix with "please fix it". Close the client and wait for handler completion with a timeout before tearing down the test fixtures.

## Acceptance criteria

- [x] The test still verifies permessage-deflate and waits for the upgraded handler to return after disconnect, including on assertion failure.
- [x] A stuck handler reports a bounded timeout. Production code stays unchanged.

## Verification

- `go test ./internal/httpapi -run ^TestTerminalSocketNegotiatesCompression$ -count=100` passed all 100 runs locally (2.722s).
- `go test ./internal/httpapi -count=1` passed (7.815s). Both commands ran with build cache access after the sandbox denied the initial run.
- `gofmt -d internal/httpapi/terminal_compression_test.go` and `git diff --check` were clean. Linux CI has not run this change.

## Implementation notes

- Go's HTTP test server stops tracking upgraded connections before the handler finishes accessing the store.
- The test registers client cleanup last so it runs first. Closing the client triggers handler shutdown and a completion channel signals when the handler returns. A five-second timeout reports a test failure.
