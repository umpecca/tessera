# Task 318: Optimize terminal mouse-mode tracking

Status: complete (2026-12-15).

## Request

Reduce time spent scanning PTY output for mouse-mode changes.

## Scope

- Skip ordinary bytes in bulk while preserving partial escape sequences, resets and mouse reporting behavior. Leave input encoding, the web client and terminal core unchanged.
- Approval: user directed implementation of the proposed Task 318.

## Acceptance criteria

- [x] Reduce plain output scanning time and check ANSI-heavy, mixed and four-terminal performance.
- [x] Preserve parser state and modes across split, interrupted and oversized sequences.
- [x] Pass mouse handling regressions and randomized comparisons against the original.

## Verification

- Passed `go test -run Mouse ./internal/terminal`, `go test ./...`, `go test -race ./internal/terminal`, `go vet ./internal/terminal`, gofmt and `git diff --check`.
- A temporary Go overlay ran `go test -overlay=<overlay.json> -run '^TestDifferential318$' -count=1 ./internal/terminal`. All 20,000 seeded streams matched the previous parser after every randomized chunk, including state, pending parameters and mode flags.
- Host-only tests. No browser, physical iPad or trackpad testing performed.

### Benchmarks

Apple M5 Max, darwin/arm64. Baseline used a temporary Go overlay with the original parser. Reran both benchmarks with build cache access after a sandbox denial.

- `go test -run '^$' -bench '^BenchmarkMouseModeTracker$' -benchmem -benchtime=200ms -count=3 ./internal/terminal`. Median ns/op, zero allocations per operation throughout.

| Input | Before | After |
| --- | ---: | ---: |
| Single byte | 1.558 | 1.567 |
| Plain 8 KiB | 3,538 | 81.57 |
| ANSI color and cursor updates | 4,416 | 152.1 |
| Mixed text and mouse modes | 4,247 | 4,275 |
| Repeated mode changes | 19,942 | 19,158 |

- `go test -run '^$' -bench '^BenchmarkTerminalHistory$' -benchmem -benchtime=3x -count=5 ./internal/terminal`. Median four-terminal throughput rose from 61.05 to 63.13 MB/s (+3.4%) on synthetic plain output.

## Implementation notes

Baseline includes Tasks 316 and 317.

The initial approach of searching again after every escape slowed dense ANSI output and was discarded. In ground state, the final parser skips plain reads of at least 16 bytes and bypasses full parsing when neither a private mode nor a reset is possible. It retains trailing ESC or ESC [ for the next read. Short reads, potential commands and partial sequences use the original parser. The mixed benchmark includes real mode commands and saw no meaningful speedup.
