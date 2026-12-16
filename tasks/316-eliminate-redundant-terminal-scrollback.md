# Task 316: Eliminate redundant terminal scrollback

Status: complete (2026-12-15).

## Request

Remove the redundant raw PTY history and verify memory use and behavior.

## Scope

- Keep Ghostty scrollback, protocol 2 state replay, snapshots and slow client limits.
- Remove legacy byte replay and delivery. Migrate tests to framed output.
- Leave audio filter optimization and replay policy changes for separate work.
- Approval: user requested this task, implementation and tests after the investigation.

## Acceptance criteria

- [x] Production terminals retain only the framed replay log alongside the terminal core.
- [x] Replay, snapshot fallback, slow readers, ordering and filtered audio remain covered.
- [x] Compare retained Go heap and allocations on the same multi-terminal workload.

## Verification

- Before and after benchmark passed. See measurements below.
- `go test ./...` passed.
- `go test -race ./internal/terminal ./internal/httpapi ./internal/server` passed.
- `go vet ./internal/terminal ./internal/httpapi ./internal/server` passed.
- `node --test web/terminal-replica.test.mjs web/terminal-hidden-output.test.mjs web/terminal-connections.test.mjs` passed all 53 tests.
- `go build -o <temporary-binary> ./cmd/tessera` and
  `node scripts/frontend-smoke.mjs --binary=<temporary-binary> --playwright=<local-playwright> --output=<temporary-directory>`
  passed in Chromium with an isolated host, including reconnect, phone scroll
  and selection, and simulated iPad suspend/resume. No physical device run.
- `gofmt -l` on affected Go files and `git diff --check` were clean.

## Implementation notes

- Preserve existing Task 303 changes in shared files.
- Removed the raw history implementation, raw cursor path and separate
  subscriber delivery branch. Protocol 2 and core compatibility checks remain
  at the WebSocket endpoint. The ordered event log and each subscriber's
  pending queue retain their 4 MiB limits.
- The synchronous read path can borrow the PTY input and reuse filtered text.
  The state frame owns its payload for both live delivery and replay. Text
  split by audio is joined in order. No audio parser or replay policy changes.
- Migrated lifecycle and delivery tests to the terminal core. Covered frame
  ownership after input reuse, eviction boundaries, bad cursors, queued
  delivery at shutdown, mixed audio and text, and protocol 2 on the wire.
- Updated docs/terminal-core.md and CHANGELOG.md.

## Measurements

Ran `go test -run '^$' -bench '^BenchmarkTerminalHistory$' -benchmem -benchtime=1x -count=3 ./internal/terminal`
before and after on an Apple M5 Max, darwin/arm64. Medians of three runs
with four warmed 80x24 terminal cores, each receiving 4 MiB in 8 KiB chunks.
Carriage returns rewrite a line to isolate replay history from growing
screen history. Live heap is the change in Go HeapAlloc across forced GCs.
The benchmark calls publish directly and excludes PTY reads and networking.

| Metric | Before | After |
| --- | ---: | ---: |
| Additional live bytes per terminal | 9,039,338 | 4,836,866 |
| Cumulative allocated bytes for 16 MiB of output | 107,576,912 | 90,671,376 |
| Allocations for 16 MiB of output | 81,992 | 79,908 |
| Throughput (MB/s) | 55.78 | 55.84 |

The workload saved 4.01 MiB of live heap per terminal and allocated 15.7%
fewer bytes. Throughput was effectively unchanged. These figures describe
the benchmark's heap growth. Total process memory and physical-device
performance were not measured.
