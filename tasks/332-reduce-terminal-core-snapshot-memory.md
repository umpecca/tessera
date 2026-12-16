# Task 332: Reduce terminal core snapshot memory

Status: complete (2026-12-16).

## Request

Reduce memory retained after exporting snapshots from terminals with extensive scrollback.

## Scope

- Pre-size the shared core snapshot writer and measure first and repeated exports. Keep snapshot bytes, scrollback limits and restoration behavior unchanged.
- Approval: user directed the proposed next improvement after Task 331.

## Acceptance criteria

- [x] Demonstrate lower retained memory across representative full-history widths.
- [x] Verify compatible snapshot output and correct restoration.
- [x] Rebuild the shared core and browser assets and add regression coverage.

## Verification

Compare against Task 330's isolated capacity test and Task 331's server profile. Run core, browser and Go tests and check generated artifacts.

## Implementation notes

Preserve prior changes and the transmission buffer optimization.

### Implementation

The same Zig writer counts the encoded bytes with a null destination, then fills a single allocation. Byte slices contribute only their lengths to the first pass. Checked arithmetic, destination bounds, cleanup on failure and a final length check protect the export. The two passes run during the existing exclusive access to the terminal. Neither the TSS6 encoding nor the 10,000-row history limit changed. Rebuilt the shared WASM and vendor bundle together, with a new compatibility hash. Updated docs/terminal-core.md and CHANGELOG.md.

### Measurements

Repeated Task 330's temporary Go overlay with 30 visible rows, 0/1,000/10,000 history lines and 20 subsequent exports per case. Results for 10,000 lines follow. Growth is the additional capacity after the first export, not the entire terminal size. Warm export time includes copying the snapshot into Go storage, median of three 200 ms benchmark runs.

| Columns | WASM growth MiB before → after | Live Go heap growth MiB before → after | Warm export µs before → after |
| --- | ---: | ---: | ---: |
| 44 | 15 → 8 | 15.19 → 8.98 | 316 → 247 |
| 80 | 31 → 16 | 32.66 → 15.18 | 606 → 413 |
| 160 | 63 → 32 | 63.74 → 31.87 | 1,186 → 754 |

No further measurable retained growth across the 20 subsequent exports at these widths. Allocator rounding still applies to the requested size.

Task 331's instrumented server and Chromium workload ran again using six PTYs, 720,000 synthetic lines and 40 returns. Post-GC live heap before returning to the full sessions was 157.8 → 158.5 MiB across builds. After 40 returns it was 224.6 → 187.9 MiB, saving 36.7 MiB. The increase over the filled baseline fell from 66.8 to 29.4 MiB. Closing the shells returned live heap to 5.1 MiB. Tradeoff observed in this run: cumulative allocations during initial filling rose from 544.8 to 654.8 MiB, mostly in wazero memory growth according to sampled profiles. By return 40 total allocations were lower overall (1,589.5 → 1,513.3 MiB). These figures are for one synthetic local comparison, not physical-device, RSS or end-to-end latency guarantees.

### Verification results

- `npm run build:terminal-core`, `npm run build:web` and `npm run verify:terminal-core` passed using Zig 0.15.2 and cached local Git checkouts of the pinned commits. Clean rebuild matched SHA-256 `63745b64fbcff40230c2b61c946e87f04b3b0d4b1baf522b01c24a15b0a4cb34`.
- A temporary Node comparison matched all 15 pre/post snapshots byte for byte across three widths, covering empty and full history, styled text with Sixel and alternate screen, and partial CSI, OSC and APC input.
- The new JS memory regression failed against the saved original WASM and passed against the rebuilt core, including release, re-export and restoration. `node --test internal/terminalcore/*.test.mjs web/*.test.mjs` passed 1,249 tests.
- `go test ./internal/terminalcore ./internal/terminal ./internal/httpapi` passed. Temporary `go test -overlay=<probe>` runs for TestProbe330 and BenchmarkSnapshot332 passed.
- `node scripts/benchmark-terminal-core.mjs --retained-images-only --compare=<saved core>` completed. Unicode throughput was 53.3 → 53.5 MB/s and full-history image writes were 0.101 → 0.099 µs in this run.
- Scoped `git diff --check` passed. `zig fmt --check` flags existing formatting in both source fragments, also present in HEAD. Left unrelated formatting intact.
