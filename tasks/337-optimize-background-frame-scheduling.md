# Task 337: Optimize background frame scheduling

Status: complete (2026-12-16).

## Request

Reduce empty animation frame callbacks while inactive panes stream output.

## Scope

- Compare deadline-based scheduling against the current scheduler in the shared web client. Keep the change only if measurements support it.
- Approval recorded from the user's explicit request to create and implement Task 337.

## Acceptance criteria

- [x] Measure empty callbacks and typing latency with busy background panes.
- [x] Preserve the 30 fps target, first and final output, prompt activation, input and recovery.
- [x] Verify cancellation and idle behavior and record the decision.

## Verification

- Run scheduler and entry tests, web build and isolated Chromium and WebKit comparisons. Distinguish browser results from physical device testing.

## Implementation notes

- Task 336 found that lowering the cap alone did not improve typing latency.
- Kept the scheduler change in web/terminal-render-scheduler.mjs and the input wakeup in web/terminal-entry.js. Rebuilt web/vendor/terminal.js and updated the changelog and terminal guide. No new settings.
- When all pending panes are capped, incoming output can request a frame within 14 ms of the earliest deadline. One shared timer requests a frame 3 ms before that deadline if output stops. The existing frame timestamp check still enforces the cap. Active work, interaction and redraws interrupt the wait.
- An earlier timer-only version fired 103 timer callbacks during the Chromium typing interval. The final design let arriving writes cancel most timers.

### Measurements and checks

Used the Task 336 isolated local server and synthetic two-pane burst with 48 keys in a third pane. Playwright served the rebuilt bundle for the changed case. Counted scheduler callbacks without a terminal draw during typing, with timer callbacks counted separately. Elapsed typing intervals vary with echo latency.

| Desktop engine | Version | Typing interval | Empty / total animation callbacks | Timers fired | Keydown to confirmed paint p95 | Draws per busy pane over full burst |
| --- | --- | --- | --- | --- | --- | --- |
| Chromium | Previous | 3881 ms | 73 / 234 | 0 | 33 ms | 122, 121 |
| Chromium | Updated | 3332 ms | 48 / 197 | 9 | 21.4 ms | 122, 122 |
| WebKit | Previous | 3187 ms | 79 / 192 | 0 | 17 ms | 106, 106 |
| WebKit | Updated | 3223 ms | 55 / 172 | 6 | 18 ms | 107, 107 |

An earlier reverse-order run with the same timing parameters measured Chromium p95 of 32.1 to 21.3 ms and WebKit 17 to 17 ms. Both final markers arrived with empty queues and unchanged epochs. Idle controls had zero empty callbacks and no timer callbacks. This measures synthetic desktop behavior only. No physical iPad, cellular link, battery or CPU measurements.

- `npm run build:web` passed.
- `node --test web/terminal-{render-scheduler,entry}.test.mjs` passed 61 tests. Mock clocks cover 30 fps at 60 and 120 Hz, first and final output, activation, interaction, recovery, cancellation and preemption.
- `node --test web/*.test.mjs` passed all 1,189 tests. `git diff --check` passed.
