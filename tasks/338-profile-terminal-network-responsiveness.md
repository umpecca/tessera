# Task 338: Profile terminal responsiveness under variable network conditions

Status: complete (2026-12-16).

## Request

Find the most useful improvement for an active terminal sharing a variable connection with other busy panes.

## Scope

- Compare simulated local, moderate and cellular-like delays, transitions, shared bandwidth pressure, brief interruptions and predictive feedback in the shared web client.
- Keep only a measured improvement with regression coverage. Preserve input and output order, settings and web/iPad parity.
- Approval recorded from the user's explicit request to create, investigate and implement this task.

## Acceptance criteria

- [x] Record typing, prediction, competing traffic and recovery observations with simulation limits.
- [x] Identify a bottleneck and compare a candidate against baseline, checking correctness.
- [x] Record the decision and test results, including pending device checks.

## Verification

- Isolated browser and deterministic simulations, focused automated checks and full web tests and build for client changes. Test affected Go packages if changed.

## Implementation notes

- Start from Task 337. No physical network or iPad performance claims.

### Discovery

In both browsers, Auto initially left most moderate-delay keys without a preview and continued drawing previews for 16–17 keys after returning to local delivery. Test a faster adjustment after four consistent confirmations. Keep the existing smoothed latency for diagnostics, expiry and underlining.

### Decision and measurements

Kept the change to web/terminal-prediction.mjs. Auto uses a separate estimate with the original one-eighth smoothing and 12/10 ms thresholds. Four successive confirmations on the far side of the active threshold move the estimate to that boundary before applying the newest sample. Only the most recent confirmed edit in a batch contributes. Expiry and underlining still use the full smoothed history. Updated the diagnostic in web/terminal-entry.js and web/settings-view.mjs, the web bundle, terminal guide and changelog. No transport, retry or preference changes.

Temporary Playwright probe ran an isolated local Tessera server with three real shell PTYs. Delayed incoming terminal WebSocket messages in the page. Typed one letter at a time, waiting for a scheduled paint with the matching terminal cell before the next key. First feedback is the overlay draw or that confirmed paint, whichever comes first. This excludes hardware, compositor and physical display latency.

| Browser | Added inbound delay | Previewed keys before → after | Median first feedback before → after |
| --- | --- | --- | --- |
| Chromium | Local | 0/10 → 0/10 | 1 → 1.4 ms |
| Chromium | 15 ms | 4/14 → 10/14 | 16.9 → 0.3 ms |
| Chromium | 70/110/60/90 ms repeating | 12/12 → 12/12 | 0.2 → 0.3 ms |
| Chromium | Return to local | 17/24 → 6/24 | 0.2 → 1 ms |
| WebKit | Local | 0/10 → 0/10 | 3 → 5 ms |
| WebKit | 15 ms | 4/14 → 10/14 | 17 → 1 ms |
| WebKit | 70/110/60/90 ms repeating | 12/12 → 12/12 | 1 → 1 ms |
| WebKit | Return to local | 16/24 → 4/24 | 1 → 4 ms |

Confirmed moderate-delay paint medians were 17.8 → 18.5 ms in Chromium and 19 → 18 ms in WebKit. Earlier previews can briefly display an incorrect guess if a program transforms input. Returning to a fast link intentionally replaces speculative draws with confirmed feedback sooner. Four consecutive qualifying echoes can take more than four keys under jitter.

- Deterministic 2 → 15 ms transition improved from 3 to 10 previews in 14 keys. After 90 → 2 ms the preview count fell from 18 to 4 in 25 keys. Across six 240-key local, moderate, jitter, rapid, boundary and mismatch simulations from Task 326, preview counts and switches were unchanged. Both versions briefly displayed the same six deliberately transformed characters and cleared all pending predictions.
- Shared inbound simulation used two 3-second producers, about 167 kB/s combined, a 190 kB/s shared delivery budget and 30 ms added delay. Chromium previewed 22/24 keys in both versions. Confirmed paint median was 52 → 48.5 ms. Both background end markers arrived with empty queues. Closing the active terminal socket gave a new open socket in 513 ms in both runs and the same epoch on subsequent echo. Reopen time excludes confirmation of readiness. Echo tested separately after a 150 ms wait.
- Two early shared-stage probes timed out waiting for a matching echo, first in updated Chromium and then in baseline WebKit. Cause unconfirmed. Cleared the input line before the shared stage and repeated WebKit with an explicit FIFO per socket and a longer timeout. Both WebKit runs reached both end markers with empty queues. Shared previews were 22/24 → 21/24 and confirmed median 52 → 47 ms. Socket reopen was 516 → 512 ms with the epoch preserved and the subsequent key confirmed. These short runs do not establish a bandwidth or recovery gain.
- This is a delivery simulation with a forced socket close. Actual Wi-Fi, Tailscale, cellular handoffs, transport backpressure, physical iPad, Magic Keyboard and live Codex remain unverified.

### Checks

- Two new transition tests failed against the previous implementation and passed after the change. Updated diagnostics coverage.
- `go build -o <temporary binary> ./cmd/tessera` built the baseline. The browser comparison served the rebuilt web/vendor/terminal.js for the updated case.
- `npm run build:web` passed. `node --test web/terminal-{prediction,entry,connections,reconnect}.test.mjs` passed 93 tests. `node --test web/*.test.mjs` passed all 1,191 tests. `git diff --check` passed.
