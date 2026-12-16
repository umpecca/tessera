# Task 320: Profile browser terminal rendering under heavy output

Status: complete, profiling only (2026-12-15).

## Request

Find where the browser spends time rendering busy development sessions after the host optimizations.

## Scope

- Profile the shared browser terminal under sustained output and TUI-style updates. Compare parsing, painting and scheduling costs.
- Approval: user requested the proposed investigation. Keep product changes separate until the measurements justify a specific optimization.

## Acceptance criteria

- [x] Measure repeatable workloads with the current bundle and record environment and limitations.
- [x] Identify the most promising next change and a way to test it.

## Verification

Ran headless Playwright on an Apple M5 Max, macOS, WebKit 27.2 and Chromium 159.0.8154.6. Bundled JetBrains Mono 14px, device scale 2, default graphics. Browser bundle SHA-256 `3bf9364d2be61e6493c45945b5b01946a6b5de551b591591474d8960384220a3`. Times below are medians of three run means unless labeled otherwise. WebKit timers have millisecond granularity.

```sh
node scripts/benchmark-terminal-browser.mjs --playwright="$PLAYWRIGHT" --browser=webkit --repeats=3 --group=load --filter='{"panes":4,"cols":80}'
node scripts/benchmark-terminal-browser.mjs --playwright="$PLAYWRIGHT" --browser=webkit --repeats=3 --group=paint --filter='{"ratio":2,"cols":160,"scenario":"partial"}'
```

Four 80×24 panes, ratio cap 1.25, one active echo pane and three background builds sharing 2 MiB/s for four seconds. All six runs drained every byte, verified the final marker and painted every echo. With the default Experimental renderer, per-run p95 receive-to-paint was 14, 14 and 15 ms. Receive-to-parse p95 was at most 1 ms. Across all panes median cumulative paint time was 644 ms per run versus 269 ms processing build writes. Stable used 1,250 ms painting, with echo p95 of 12–14 ms. These are browser scheduling measurements and exclude network and display latency.

The stock 160×60 partial update painted two rows and decoded 320 cells on both renderers. Mean paint time was 0.56 ms on Experimental and 0.89 ms on Stable. All six final pixel comparisons matched full repaints.

### Synchronized TUI probe

A temporary copy of the paint harness measured three scenarios on both engines, default Experimental renderer, 160×60 at ratio 2. For reproduction, use the following frame generator in place of `progress` in `runPaint` with scenarios sparse, repeated and changing. Time the write separately after building the payload. Keep the 16 warmup and 80 measured frames per run. Run three repeats alternating order. No product code changes.

```js
  const progress = tick => {
    const all = tick === 0 || options.scenario !== "sparse";
    const change = options.scenario === "changing";
    const row = r => {
      const id = (r===58 || change ? tick : 0).toString().padStart(4,"0");
      return "\x1b["+r+";1H\x1b[2K\x1b[3"+(r%2?2:1)+"m"+(r%2?"+":"-")+" "+id+"\x1b[0m   "+("const result = await checkSession(pane, state, options);  ").repeat(2);
    };
    return "\x1b[?2026h"+(all ? Array.from({length:60},(_,i)=>row(i+1)).join("") : row(58))+"\x1b[60;1H\x1b[?2026l";
  };
```

| Synthetic update | Rows painted | WebKit paint | Chromium paint |
| --- | ---: | ---: | ---: |
| Write one changed row | 4 | 0.71 ms | 0.48 ms |
| Rewrite 60 rows, change one | 60 | 3.025 ms | 2.43 ms |
| Rewrite and change all 60 | 60 | 3.23 ms | 2.50 ms |

All 18 final pixel comparisons matched full repaints. For repeated frames, WebKit spent 2.48 ms in row painting, 0.11 ms in viewport reads and 0.13 ms in the separate write. Chromium measured 1.93, 0.18 and 0.15 ms respectively. These synthetic desktop measurements do not establish how often Codex rewrites identical rows, physical iPad performance or actual savings from a future optimization.

## Implementation notes

Baseline includes Task 319. No product changes.

Next, measure the proportion of unchanged painted rows during representative sessions using counts only. If common, prototype skipping identical simple rows on incremental frames. Require exact comparison of rendering inputs, bounded per-pane memory and invalidation for full redraws, geometry, fonts, colors, overlays, cursor and scrolling. Keep the existing path for complex content. Compare pixel output against forced repaints and check sparse, scrolling and all-changing costs before shipping. Task 258 already evaluated glyph caching.
