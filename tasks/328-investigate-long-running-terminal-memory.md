# Task 328: Investigate long-running terminal memory

Status: complete (2026-12-16).

## Request

Investigate memory use over time with several busy terminals and repeated session switches.

## Scope

- Profile shared client and server memory, scrollback retention and pane disposal. Use synthetic workloads and isolate likely contributors before recommending changes.
- Approval: user directed the proposed Task 328 investigation. No product changes.

## Acceptance criteria

- [x] Measure sustained output and repeated switches against an idle baseline.
- [x] Distinguish expected capacity from evidence of retained resources.
- [x] Record limitations and a prioritized follow-up.

## Verification

Use temporary browser probes with isolated local sessions and run relevant automated tests.

## Implementation notes

Baseline includes Task 327. Preserve prior changes.

### Findings

**Priority 1 — retired browser terminals remain reachable.** Chromium heap paths led from the document through mouse event handlers to the terminal and selection manager, retaining the detached pane and canvas. In the pinned ghostty-web 0.4.0 bundle, terminal disposal clears isOpen before cleanup checks it to remove the document mouseup handler. Selection registration adds an anonymous document mousedown callback that stores mouseDownTarget and has no matching removal.

A separate Chromium idle control switched six times without synthetic output. Across two fresh runs, 18 retired terminals, canvases and pane records remained after garbage collection. Removing only the retired mouseup callbacks or only the retired mousedown callbacks left all 18 alive. Removing both sets in either order reduced all three counts to zero. DOM nodes returned from 1,270 to 460 and listeners from 1,678 to 580. Used JS heap fell from 6.84 to 4.05 MiB. This intervention was confined to temporary test pages.

Recommended fix in a separate task: pair both registrations with cleanup on disposal and failed open using the pinned dependency build integration. Test repeated switches and individual pane closure, including mouse selection and release outside the canvas. Verify retired objects are collectible without diagnostic listener removal. Keep scrollback limits unchanged.

### Workload and measurements

Used the Task 327 binary and temporary Playwright scripts based on scripts/frontend-smoke.mjs. Ran headless Chromium and WebKit separately against isolated local servers. At 2× pixel ratio, three terminal panes per session printed 20,000 numbered lines per batch using awk in a real PTY. Waited for a unique final marker in each terminal core. Ran eight batches per pane in A, switched to B for four per pane, then alternated 40 more times. In total 720,000 lines across six PTYs. Sampled browser WeakRefs, distinct WebAssembly memory buffer sizes, scrollback length and server RSS via ps. Chromium also reported DOM and heap counters after two forced collections per sample.

| Point | Chromium JS heap MiB | Chromium WASM MiB | WebKit WASM MiB | Server RSS MiB, Chromium / WebKit runs |
| --- | ---: | ---: | ---: | ---: |
| Idle A | 3.51 | 23.38 | 23.38 | 130 / 136 |
| First A batch | 3.66 | 47.44 | 47.38 | 171 / 177 |
| Eighth A batch | 3.71 | 47.44 | 47.38 | 214 / 201 |
| Fourth B batch | 4.35 | 47.44 | 47.38 | 325 / 314 |
| After 41 total switches and 2.5 s idle | 23.41 | 55.44 | 55.38 | 563 / 569 |

- Scrollback reached 10,000 rows per pane in the first batch and stayed there during output. WASM buffer capacity plateaued during A and again after switching back to A. Chromium added 135 nodes and 183 listeners per switch while the attached canvas count stayed at five. Both engines retained all 123 retired terminal, pane and canvas objects at the last sample. No old socket or terminal-state wrappers remained. WebKit collection was natural. Chromium heap excludes native canvas surfaces and does not represent total browser memory.
- **Priority 2 — profile server snapshot memory separately.** RSS jumped most during the first two returns to full sessions and grew more slowly thereafter. RSS alone does not distinguish heap capacity, native allocations or live data. Switching keeps server PTYs alive by design. The four-terminal Go history benchmark measured about 4.61 MiB additional live Go heap per terminal for a 4 MiB replay fill without scrolling. This does not account for the whole server footprint.
- Accelerated synthetic investigation only. No physical iPad, actual Codex output, overnight run, individual window close or process-wide browser memory measurement. No product code or settings changed.

### Automated checks

- `node --test web/terminal-{entry,hidden-output,render-scheduler,replica,connections}.test.mjs` passed 108 tests.
- `go test ./internal/terminal ./internal/terminalcore` passed (terminalcore cached).
- `go test ./internal/terminal -run '^$' -bench '^BenchmarkTerminalHistory$' -benchtime=1x -count=3` passed, 4,836,866–4,837,596 live bytes per terminal.
