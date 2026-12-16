# Task 336: Investigate terminal output bursts and backpressure

Status: complete (2026-12-16).

## Request

Measure active typing responsiveness during concurrent output bursts and slow client delivery.

## Scope

- Approval: user directed the proposed investigation. Profile active echo, queue growth, slow-reader isolation and recovery. Keep product behavior unchanged pending measurements.

## Acceptance criteria

- [x] Compare idle typing with competing terminal output.
- [x] Exercise a client that cannot keep up, check bounded buffering and verify recovery.
- [x] Document results, limitations and recommended next step.

## Verification

Use isolated test sessions, controlled browser and transport workloads, and targeted automated tests.

## Implementation notes

Preserve prior work through Task 335.

### Browser workload

Temporary Playwright probes ran the Task 334 binary on loopback. Two inactive, visible PTYs each printed 500 lines per batch at 80 batches/second for four seconds (160,000 lines per pane). The active shell received 48 sequential lowercase keys per condition, never submitted as a command. Timed DOM keydown through the scheduled canvas call after write, checking the corresponding terminal cell. A first probe assumed the preceding cell was always on the same row. Widened the typing pane to avoid a wrap and excluded the incomplete run.

Milliseconds to confirmed draw, median / p95. Each Chromium column is a separate run.

| Condition | WebKit | Chromium 1 | Chromium 2 |
| --- | ---: | ---: | ---: |
| Idle | 11 / 19 | 1.2 / 11.9 | 1.2 / 9.0 |
| Both panes streaming | 10 / 16 | 24.5 / 32.8 | 20.0 / 30.5 |
| One replica deliberately stalled | 11 / 17 | 22.3 / 31.9 | 24.1 / 33.0 |

- During normal bursts the highest observed per-pane queued output was 19,000 bytes in WebKit and 36,976 bytes in Chromium. Neither recovered or dropped its session. The first Chromium run observed eight trailing queued bytes on each background pane when the final markers appeared. The subsequent probes waited for empty queues too.
- For the stall, withheld one inactive pane's scheduler requests until the actual replica backlog recovery fired. Its peak was 4,193,549 bytes against the 4,194,304-byte automatic limit. Each run triggered one recovery around 2.79 seconds, imported a 5,904,361-byte snapshot in 1.2–2 ms and reached both final markers with empty queues. All three shell epochs were unchanged. This simulates a stalled consumer independently of bandwidth.
- During normal bursts Chromium p95 for send to browser message handling was 14.3–17.9 ms. Message handling to applied echo was 0.1 ms p95. Applied echo to scheduled draw was 17.1–17.2 ms p95. These separate percentiles are not additive. The measurements exclude physical keyboard, display presentation and any earlier predictive overlay.

### Server isolation

Ran a temporary Go overlay with a real ManagedSession and two subscribers using a test PTY. Published 1,024 frames of 8,192 bytes each (8 MiB). Read every frame from one subscriber and only one per four publications from the other until it fell behind. All three trials delivered every fast frame in order. The slow queue peaked at 4,188,630 framed bytes, was released on publication 681 and reset to zero. Resuming from the slow cursor returned a snapshot at offset 8,388,608 with the same epoch and delivered the next live bytes. This tests queue behavior without simulating TCP buffering.

### Drawing controls and recommendation

Two additional Chromium comparisons alternated normal rendering with temporarily pausing only the two background renderers while leaving their connections and parsing live. Confirmed echo p95 went from 31.5 and 30.6 ms to 10.2 and 11.4 ms. This implicates the rendering or scheduling path but does not isolate canvas cost. A temporary 15 fps cap halved draws from 122 to 61 per busy pane without helping echo p95 (31.8 and 32.3 ms at normal settings versus 32.2 and 33.7 ms at 15 fps). All trials reached both final markers.

Keep current backlog limits and the 30 fps policy. Next, trace pending animation frame requests under continuous output. The scheduler can request frames to check whether a capped pane is due even when it will skip the draw. Compare deadline-based wakeups with current scheduling and verify first/last output, activation and input latency before considering a product change. Validate on a real device before drawing conclusions about mobile performance.

### Checks

- `node --test web/terminal-{backlog,write-scheduler,connections,replica,hidden-output,reconnect}.test.mjs` passed 105 tests.
- `go test ./internal/terminal ./internal/httpapi` passed (cached). `go test -overlay=<temporary overlay> -run '^TestBackpressure336$' -count=3 -v -timeout 30s ./internal/terminal` passed. The probe and two existing slow-reader tests also passed with `-race`.
- Isolated Chromium and WebKit runs used synthetic data on macOS. No physical iPad, live Codex, actual cellular link or network traffic shaping. All browser controls were temporary. No product code or setting changes.
