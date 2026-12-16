# Task 319: Reduce unnecessary terminal core calls

Status: complete (2026-12-15).

## Request

Reduce repeated polling after each PTY read, especially for frequent small updates.

## Scope

- Use the terminal core's actual state to avoid empty host polls. Preserve split commands, all queued effects, synchronized output, ordering and replay behavior.
- Approval: user directed implementation of the proposed Task 319. No UI or wire protocol changes.

## Acceptance criteria

- [x] Fewer core calls on ordinary output, with before/after measurements for small and large output and effects.
- [x] Preserve all terminal replies, clipboard, audio, files, alerts, command events, progress and synchronized redraws.
- [x] Verify host tests and any changed core assets.

## Verification

- Passed `go test -run HostWrite ./internal/terminalcore`, `go test ./...`, `go test -race ./internal/terminalcore ./internal/terminal ./internal/httpapi` and `go vet ./internal/terminalcore ./internal/terminal ./internal/httpapi`.
- Passed `npm run build:terminal-core`, `npm run build:web` and `npm run verify:terminal-core`. Used local Git mirrors of both pinned revisions and Zig 0.15.2. Retried with cache access after an initial Zig cache denial. All six Zig tests passed. Confirmed matching WASM and SHA-256 in the generated browser bundle.
- `node --test internal/terminalcore/core.test.mjs web/*.test.mjs scripts/*.test.mjs extensions/firefox-clipboard/bridge.test.mjs` passed all 1,250 tests.
- No live deployment, browser interaction or physical-device measurements.

### Synthetic host benchmarks

Apple M5 Max, darwin/arm64. Median of five runs of
`go test -run '^$' -bench '^BenchmarkSessionOutput$' -benchmem -benchtime=250ms -count=5 ./internal/terminal`.

| Published output | ns/op before → after | B/op before → after | Allocations before → after |
| --- | ---: | ---: | ---: |
| Single-byte echo | 470.4 → 180.6 | 649 → 322 | 24 → 4 |
| Short ANSI redraw | 1,335 → 1,044 | 657 → 356 | 24 → 4 |
| 8 KiB plain | 131,963 → 130,436 | 9,991 → 9,686 | 24 → 4 |
| OSC progress | 772.7 → 544.8 | 626 → 353 | 24 → 8 |

`go test -run '^$' -bench '^BenchmarkTerminalHistory$' -benchmem -benchtime=3x -count=3 ./internal/terminal`
showed essentially unchanged median throughput (62.87 to 62.88 MB/s). Allocations per 16 MiB across four terminals fell from 49,168 to 8,208.

## Implementation notes

Baseline includes Tasks 316–318.

- A warmed ordinary write now crosses the host/WASM boundary once instead of eleven times. The first prototype used one pending flag and slowed progress-heavy output. The final bit mask selects specific drains and counter checks, preserving order and a single synchronized-output watchdog check per PTY read.
- Added byte-at-a-time tests for every effect group, unread queues, combined effects, acknowledged counters and repeat reports. The existing parser dispatches OSC on the ESC of ST.
- Rebuilt the shared artifact and vendor bundle together. The core compatibility hash changes. The wire protocol and browser write path stay unchanged.
