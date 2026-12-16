# Task 339: Investigate terminal stalls under network pressure

Status: complete (2026-12-16).

## Request

Determine why two Task 338 browser probes timed out waiting for an active character echo during competing background output.

## Scope

- Trace input, prediction, WebSocket delivery, queues and confirmed paint. Compare the original simulation with ordered delivery under bandwidth pressure and jitter.
- Reproduce and correct a demonstrated issue in the application or test harness. Avoid speculative changes to product behavior.
- Approval recorded from the user's explicit request to create, investigate and work on this task.

## Acceptance criteria

- [x] Repeat the stress scenario and distinguish measured delays from missed confirmations.
- [x] Check whether previews can conceal a stall, verify output and document remaining uncertainty.
- [x] Address any reproducible issue with regression coverage and report results.

## Verification

- Isolated Chromium and WebKit tests with local PTYs and synthetic traffic, targeted automated checks and broader checks where relevant.

## Implementation notes

- Task 338 saw timeouts in updated Chromium and baseline WebKit. Ordered WebKit reruns passed.

### Reproduction

The temporary Task 338 simulator scheduled an independent timer for each message. Nondecreasing target times did not guarantee callback order. In the first failing Chromium jitter trial, the raw active echo arrived 6.2 ms after keydown. The simulator scheduled delivery about 62 seconds after keydown. Seven reversals and a 5,904,361-byte background snapshot were observed. WebKit also reproduced the problem at fixed 30 ms delay, with three reversals and a 5,314,244-byte snapshot. The echo was already in the browser in 1 ms but scheduled about 28 seconds out. Subsequent trials sharing that saturated simulator were discarded.

A separate high-jitter Chromium control logged background socket closures with code 4500 and “Terminal event sequence has a gap” alongside reversed callbacks. Recovery traffic consumed the shared synthetic byte budget. This reproduces the symptom and explains how the original harness could cause it. The two original Task 338 failures lack raw traces, so their exact causes remain unverified.

### Implementation and decision

Added scripts/terminal-benchmark/network-pressure.mjs with a per-stream FIFO in ordered-link.mjs and fake-clock regression tests in ordered-link.test.mjs. A shared transmission budget models incoming traffic. Only the head of each stream schedules a timer, with deadline rechecks for early firing. The browser probe fails on missed confirmed cells, disconnects, missing background end markers, undrained output or page errors. No application, server, configuration or generated bundle changes.

### Verification results

- Built the current embedded app with `go build -o <temporary binary> ./cmd/tessera`. Ran `node scripts/terminal-benchmark/network-pressure.mjs --binary=<temporary binary> --playwright=<module path> --output=<temporary directory>` using real local PTYs. Each browser ran three fixed-delay and three jitter trials with 24 sequential keys per trial. Two panes generated about 167 kB/s for three seconds on a simulated 190 kB/s inbound link. Fixed delay was 30 ms. Jitter cycled through 70, 110, 60 and 90 ms per stream.
- All 288 keys confirmed and 24 background end markers arrived. No socket replacements, stalls or residual output queues. Per-trial p95 keydown to confirmed render was 69–70 ms fixed and 138–141 ms jitter in Chromium, 57–69 ms fixed and 136–141 ms jitter in WebKit. Delivery to application took at most 1 ms and the subsequent scheduled paint took up to 17 ms. No evidence of active input starvation under these loads.
- In a separate temporary control with one 1,050 ms delay, both engines showed a preview at about 150 ms, withdrew it by about 805 ms while still unconfirmed and drew the matching cell after delivery. A preview can briefly hide a delay. The probe checks the real terminal cell independently.
- `node --test web/*.test.mjs scripts/terminal-benchmark/ordered-link.test.mjs` passed all 1,193 tests. The two new tests cover falling latency, equal deadlines, early timer firing and shared transmission across independent streams.
- Headless simulation delays inbound callbacks. It does not reproduce TCP congestion, physical display timing, real cellular or Tailscale behavior, or iPad suspension.
- Final rerun with `--repeats=1` after keeping shaping enabled between stages passed all 96 additional keys and eight background markers. `git diff --check` and script syntax checks passed.
