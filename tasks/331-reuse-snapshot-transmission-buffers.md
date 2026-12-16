# Task 331: Reuse snapshot transmission buffers

Status: complete (2026-12-16).

## Request

Reduce temporary server allocations while sending terminal snapshots during session restoration.

## Scope

- Reuse a single framing buffer within each synchronous transfer. Keep replay and live events independent and leave the core snapshot writer unchanged.
- Approval: user explicitly confirmed creation, implementation and benchmarking of Task 331.

## Acceptance criteria

- [x] Preserve wire bytes, ordering, pause checks, compression and error handling.
- [x] Verify partial final chunks, independent transfers and interruption.
- [x] Compare allocations and throughput against the original loop.

## Verification

Run a framing benchmark, affected package and race tests, and repeat the Task 330 isolated restore profile. Document results and limitations.

## Implementation notes

Baseline includes Task 330. Preserve existing changes.

### Implementation

- Added Attachment.WriteSnapshotFrames in internal/terminal/state.go. The first chunk allocates a private buffer, and later chunks resize the slice to the exact header and payload length. Ordinary StateFrame callers still get independent storage.
- The WebSocket attach path in internal/httpapi/terminal.go checks for a pause before framing and again under the connection write lock. The callback returns only after the existing synchronous write and compression path finishes. Empty and already paused transfers allocate no frame. A write error stops the transfer.
- Added parallel frame tests for wire equivalence, ordering, exact and partial chunks, buffer reuse and input preservation, plus pause and error tests. Updated docs/terminal-core.md and CHANGELOG.md.

### Measurements

Ran `go test ./internal/terminal -run '^$' -bench '^BenchmarkSnapshotFrames$' -benchmem -benchtime=300ms -count=5` with the extracted original loop, then the same loop with buffer reuse. Medians for a 5,904,361-byte snapshot from Task 330, using a counting writer without compression or network I/O.

| Framing per snapshot | Original | Reused |
| --- | ---: | ---: |
| Allocations | 91 | 1 |
| Allocated bytes | 6,641,675 | 73,728 |
| Time | 287.3 µs | 91.8 µs |
| Payload throughput | 20,548 MB/s | 64,301 MB/s |

Repeated Task 330's temporary instrumented server build and Chromium loopback probe with six shell PTYs, 720,000 synthetic lines and 40 returns. Over the last 38 three-pane switches, cumulative Go allocations rose 667.0 MiB versus 1,347.4 MiB in Task 330. This averages 17.6 versus 35.5 MiB per switch, about 50% less. Sampled `go tool pprof -top -alloc_space` framing allocations fell from 695.7 to 6.4 MiB over that interval. Post-GC live heap at return 40 was 224.6 MiB versus 224.5 MiB before. Core snapshot export and retained WASM capacity are unchanged. These measurements do not establish a device latency or resident memory improvement.

### Checks

- `go test ./internal/terminal ./internal/httpapi` passed, including real WebSocket attachment and replay tests. Reran outside the sandbox for loopback listener access.
- Scoped `git diff --check` and gofmt checks passed. No physical iPad or cellular tests.
- `go test -race ./internal/terminal ./internal/httpapi` passed both packages with Go cache and loopback access.
