# Task 317: Optimize the terminal stream filter

Status: complete (2026-12-15).

## Request

Reduce host CPU and temporary allocations for ordinary and escape-heavy PTY output.

## Scope

- Fast-path unchanged text and process contiguous runs without rebuilding each byte.
- Preserve split sequences, Unicode, graphics and audio ordering. Leave replay policy and rendering unchanged.
- Approval: user directed implementation of the proposed Task 317.

## Acceptance criteria

- [x] Reduce allocations on normal output and compare throughput against the baseline.
- [x] Preserve exact text and audio events across arbitrary PTY read boundaries.
- [x] Confirm retained and live output remain safe when the PTY reuses its buffer.

## Verification

- Before and after filter benchmarks for text, ANSI, Unicode, graphics and mixed audio, plus Task 316's multi-terminal benchmark.
- Passed `go test ./...`, including terminal replay and live output tests.
- Passed `go test -race ./internal/terminalaudio ./internal/terminal ./internal/httpapi` and `go vet ./internal/terminalaudio ./internal/terminal ./internal/httpapi`.
- Formatting and `git diff --check` passed. No live deployment or physical-device testing performed.

## Implementation notes

- Baseline includes Task 316. Preserve prior changes.
- The filter borrows capped text slices for synchronous consumption. It tracks split prefixes by length and owns partial command data. Appending across discarded commands cannot overwrite the input.
- Regression tests cover borrowed slices and clearing the read buffer after every chunk across all chunk sizes in a mixed stream.
- A temporary Go test overlay compared the original and optimized filters for 20,000 seeded cases with random splits, checking exact parts and input integrity. Passed with `go test -overlay=<temporary overlay.json> -run '^TestDifferential317$' -count=1 ./internal/terminalaudio`.

### Host benchmarks

Medians of three runs on Apple M5 Max, darwin/arm64. Run
`go test -run '^$' -bench '^BenchmarkStreamFilter$' -benchmem -benchtime=250ms -count=3 ./internal/terminalaudio`.

| Filter input | ns/op before → after | B/op before → after | Allocations before → after |
| --- | ---: | ---: | ---: |
| Echo | 17 → 12.20 | 40 → 32 | 2 → 1 |
| Plain 8 KiB | 11,355 → 92.36 | 34,328 → 32 | 16 → 1 |
| ANSI | 10,962 → 84.33 | 34,328 → 32 | 16 → 1 |
| Unicode | 11,416 → 93.40 | 34,328 → 32 | 16 → 1 |
| Sixel | 11,637 → 91.79 | 34,328 → 32 | 16 → 1 |
| Kitty | 11,480 → 89.96 | 34,328 → 32 | 16 → 1 |
| Title | 11,047 → 101.4 | 34,344 → 32 | 18 → 1 |
| Mixed audio | 10,416 → 362.6 | 25,704 → 568 | 38 → 10 |

`go test -run '^$' -bench '^BenchmarkTerminalHistory$' -benchmem -benchtime=1x -count=3 ./internal/terminal`
processed 16 MiB across four warmed terminals. Median throughput rose from
57.13 to 59.66 MB/s. Allocations fell from 90,671,376 to 20,433,152 bytes
and from 79,908 to 49,188 allocations per operation. Median live bytes per
terminal stayed at 4,836,866. These synthetic host results do not measure
browser rendering, network latency or physical iPad performance.
