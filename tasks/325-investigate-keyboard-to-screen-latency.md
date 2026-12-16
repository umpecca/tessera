# Task 325: Investigate keyboard-to-screen latency

Status: complete (2026-12-15).

## Request

Measure typing latency in the shared terminal after the recent rendering changes, including conditions relevant to Magic Keyboard and cellular use.

## Scope

- Trace keyboard handling, send, remote echo, parsing, rendering and prediction. Identify the most useful next improvement.
- Approval: user directed the proposed latency investigation. Measure before proposing a change to typing behavior.

## Acceptance criteria

- [x] Identify which stages account for latency under local and delayed conditions.
- [x] Verify displayed echoes and report limitations and a concrete follow-up.

## Verification

Use real browser keyboard events, the current terminal bundle and controlled network timing. Check available host-side and prediction tests. Separate simulation from physical-device and network measurements.

## Implementation notes

Baseline includes Task 324. Preserve existing changes.

- Built the working tree with `go build -o "$tmp/tessera" ./cmd/tessera`. Temporary Playwright probes based on scripts/frontend-smoke.mjs ran the embedded app on loopback with an isolated home, database, single active pane, /bin/sh PTY and 2× pixel ratio. Each condition used a new page and 42 individual lowercase key presses, waiting for each confirmed draw before the next. Excluded the first six from percentiles.
- Timed DOM keydown, socket send, browser message receipt, delivery to Tessera, write completion, scheduled frame start and return. Delayed binary message delivery in the page after receipt. Checked the echoed code point behind the cursor and observed canvas fillText for the key. For previews, checked the drawn overlay and early glyph draw.
- `node --test web/terminal-{entry,prediction,input,keyboard,connections,render-scheduler,output-timing}.test.mjs` passed all 134 tests. `go test ./internal/terminal ./internal/httpapi` passed (terminal cached).

### Browser results

Milliseconds from keydown to canvas draw completion, median / p95. Each row covers 36 measured echoes. The hold is requested time, and browser timers sometimes ran late.

| Engine | Added hold | Mode | Confirmed draw | Preview draw | Previews |
| --- | ---: | --- | ---: | ---: | ---: |
| WebKit 27.2 | 0 | Auto | 12 / 20 | — | 0 |
| WebKit | 30 | Auto | 34 / 45 | 1 / 1 | 36 |
| WebKit | 90 | Auto | 94 / 95 | 1 / 1 | 36 |
| Chromium 159.0.8154.6 | 0 | Auto | 1.2 / 17.5 | — | 0 |
| Chromium | 30 | Auto | 42.2 / 48.9 | 0.2 / 0.3 | 36 |
| Chromium | 90 | Auto | 98.8 / 111.2 | 0.2 / 0.4 | 36 |
| WebKit | 12 | Auto | 16 / 28 | — | 0 |
| WebKit | 12 | Always | 24 / 32 | 1 / 1 | 36 |
| Chromium | 12 | Auto | 14.9 / 29.5 | — | 0 |
| Chromium | 12 | Always | 15 / 34.8 | 0.1 / 0.2 | 36 |

All 360 measured keys matched the terminal cell and had a confirmed glyph draw. Every preview condition first drew on key two. The first character established that the input echoed. All 216 measured previews had an early glyph draw.

At baseline, WebKit spent a median 1 ms from send to receipt and 10 ms waiting for the scheduled frame after applying output. Chromium's frame wait reached 16.2 ms at p95. Keydown to send, delivery to application of output, and frame execution each took at most 1 ms at p95 in both engines. Added delivery time dominated at 30 and 90 ms. Frame alignment varied between runs, so differences in confirmed timing between modes do not establish a causal effect.

These headless probes end at canvas commands. Hardware key latency, display presentation, actual iPad refresh behavior, Tailscale, cellular jitter, overlapping input and busy full-screen applications remain unmeasured. WebKit reported integer milliseconds. Probes were temporary and left product code and preferences unchanged.

### Recommendation

Test a lower Auto activation threshold around 12 ms against the current 20 ms in the shared client. Keep the 10 ms deactivation threshold and first-echo safeguard for the experiment. Compare preview coverage, incorrect guesses and mode switching under jitter and rapid typing, including Codex, before changing defaults. The current smoothed echo timing ends at application and misses the frame wait. A lower threshold could provide earlier feedback on moderate connections but may also show more incorrect guesses.
