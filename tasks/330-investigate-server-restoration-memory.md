# Task 330: Investigate server memory during session restoration

Status: complete (2026-12-16).

## Request

Explain the server memory increase observed in Tasks 328 and 329 when returning to sessions with full scrollback.

## Scope

- Compare live Go heap, process resident memory, terminal core allocations and temporary restore work. Isolate the largest contributor and recommend the next step.
- Approval: user directed the proposed Task 330 investigation. No production changes.

## Acceptance criteria

- [x] Reproduce the increase and measure repeated restoration.
- [x] Distinguish retained capacity, transient allocations and potential leaks.
- [x] Document evidence, limitations and a concrete follow-up.

## Verification

Use isolated local server measurements and targeted tests or benchmarks. Keep profiling tools outside the product.

## Implementation notes

Preserve prior work. Baseline includes Task 329.

### Server experiment

Used a temporary Go overlay outside the repository to log per-core linear memory sizes before export and after snapshot release. A file-triggered sampler captured runtime.MemStats and heap profiles after two GCs. Built with `go build -overlay=<temporary overlay> -o <probe> ./cmd/tessera`. A temporary Playwright Chromium probe repeated Task 328's loopback workload with two sessions of three PTYs, 720,000 synthetic lines and 40 alternating returns after filling both sessions. Used ps for RSS. All six temporary shells were closed through the shared client's destroy path at the end.

| Stage | Live Go heap MiB | Server RSS MiB |
| --- | ---: | ---: |
| Three idle terminals | 29.9 | 142.2 |
| First three full | 82.7 | 206.3 |
| All six full before returns | 157.7 | 281.3 |
| First return to A | 190.9 | 393.3 |
| First return to B | 224.4 | 455.5 |
| Return 40 | 224.5 | 503.6 |
| After forced memory release | 224.5 | 503.7 |
| After closing all shells and GC | 5.0 | 503.7 |

Forced GCs alter peak and timing, so RSS is not directly comparable to Task 329's uninstrumented run. The retained object sizes and process RSS answer different questions. Even after closing shells, the OS still reported a large resident footprint. The experiment does not establish when those pages leave RSS or attribute every resident page.

### Findings

- **One-time growth on full restore.** `go tool pprof -top -base B4.pprof <probe> switch2.pprof` attributed about 67 MiB to wazero MemoryInstance.Grow, consistent with the measured 66.7 MiB live heap increase. Each of six cores grew from 15.94 to 29.94 MiB of logical WASM memory while exporting a 5.07–5.63 MiB snapshot. All 117 subsequent full exports (including the final return for shutdown) stayed at that size. Go backing allocations have their own capacity, so logical sizes need not equal live heap deltas. The Zig writer grows an ArrayList while serializing pages. Freeing the snapshot makes space reusable inside that instance but does not shrink its linear memory.
- **Repeated temporary allocations.** After both sessions had been restored, cumulative Go allocation increased by 1,347.4 MiB over 38 switches, about 35.5 MiB per three-pane switch. Live heap changed by only 0.1 MiB and goroutines stayed at 42. `go tool pprof -top -alloc_space -base switch2.pprof <probe> quiet.pprof` attributed approximately 51% to terminal.StateFrame and 45% to terminalcore.Core.Snapshot. The first copy moves bytes out of WASM to owned Go storage. The HTTP attach loop then allocates and copies each 64 KiB chunk into a new frame. Allocation profiles are sampled estimates.
- **Width matters.** A temporary core-only test used 30 rows, 44/80/160 columns and 0/1,000/10,000 history lines. It measured the first snapshot and 20 further exports with a new line before each. At 10,000 lines, first-export live heap deltas were 15.2, 32.7 and 63.7 MiB respectively for snapshot payloads of 5.6, 10.1 and 19.1 MiB. None showed further live heap growth to two decimal places. This short synthetic test does not rule out growth with changing geometry, images or longer workloads.

### Recommendation

First, reuse one frame buffer per snapshot transfer after each synchronous WebSocket write completes. Scope its lifetime to the transfer. Preserve independent ownership of replay and live events, pause checks, framing, compression and ordering. Measure allocations and throughput and verify multi-chunk contents, partial final frames, interruption and concurrent clients. This targets repeated allocation pressure. Separately investigate pre-sizing the Zig snapshot writer to reduce retained per-core memory without reducing scrollback or changing the snapshot format.

### Verification results

- `go test -overlay=<temporary test overlay> ./internal/terminalcore -run '^TestProbe330$' -count=1 -v` passed all nine configurations.
- `go test ./internal/terminal ./internal/terminalcore ./internal/httpapi` passed (first two cached).
- Local macOS server only. No product, configuration or generated asset changes.
