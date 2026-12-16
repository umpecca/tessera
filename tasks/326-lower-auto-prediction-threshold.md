# Task 326: Try earlier automatic typing prediction

Status: complete (2026-12-16).

## Request

Improve typing feedback on moderate connections using Task 325's proposed 12 ms activation threshold.

## Scope

- Compare Auto above 12 ms with 20 ms. Keep deactivation below 10 ms, confirmation rules, Always and Off unchanged. Update settings text, documentation and browser assets if the experiment supports the change.
- Approval: user explicitly directed this experiment after the Task 325 recommendation.

## Acceptance criteria

- [x] Verify activation, deactivation and first-echo protection.
- [x] Compare preview coverage, incorrect guesses and switching under steady delay, jitter and rapid input.
- [x] Keep settings and documentation consistent with the tested behavior.

## Verification

Run prediction and browser tests, build web assets and compare the two thresholds with controlled echo timing and local browser probes.

## Implementation notes

Preserve prior tasks. Physical iPad, cellular and live Codex checks require separate verification.

- Kept the 12 ms threshold in the shared client. The settings diagnostic imports the engine constant. Rebuilt web/vendor/terminal.js and updated docs/terminal.md and the existing Unreleased changelog entry. No changes to saved modes, timing smoothing, confirmation, underlining or withdrawal.
- Regression tests failed against the original threshold as expected. Added exact boundary checks and tested rapid typing, confirmation after Enter and withdrawal after a contradictory echo. `node --test web/terminal-prediction.test.mjs` passed 32 tests, `node --test web/*.test.mjs` passed 1,180 tests, and `npm run build:web`, `go build -o "$tmp/new" ./cmd/tessera` and scoped `git diff --check` passed.
- Repeated Task 325's temporary Playwright probe against the previous and rebuilt binaries. Each condition used 36 measured keys after six warmups. Both browsers confirmed all 288 measured keys. With no added delay neither build previewed keys. With 12 ms added to inbound delivery both browsers went from zero to 36 previews, starting on the second key including warmup.

| Engine with 12 ms hold | Previous confirmed median | New preview median | New confirmed median |
| --- | ---: | ---: | ---: |
| WebKit 27.2 | 15 ms | 1 ms | 23 ms |
| Chromium 159 | 20.2 ms | 0.1 ms | 17.6 ms |

These measure keydown to canvas calls. Confirmed timing varied with frame scheduling. The gain is earlier feedback. No claim of faster server responses or physical display timing.

- Temporary deterministic engine comparison used 240 lowercase keys per case at 50 ms intervals. At 15 ms echo, previews rose from 0 to 239. Repeating 8/18/12/16/9/21 ms delays produced 230 previews, or 231 at 10 ms key intervals with ordered echoes. Auto switched on once per run with no incorrect guesses. Neither threshold activated for repeating 2/3/1 or 8/14/9/13 ms delays.
- When the fake server deliberately replaced six characters at 15 ms latency, all six appeared briefly as incorrect previews with the new threshold versus zero before. All pending predictions cleared. This is a real tradeoff for programs that transform input. Live Codex, hardware keyboards, cellular and physical iPad behavior remain unverified.
