# Task 327: Profile and optimize session and window switching

Status: complete (2026-12-16).

## Request

Keep switching between sessions and terminal windows responsive during concurrent output.

## Scope

- Measure selection to first complete frame, redraws, resizing, setup and background activity. Retain improvements supported by evidence in the shared client.
- Approval: user directed the proposed Task 327 after reviewing this scope.

## Acceptance criteria

- [x] Profile session and window switches with busy terminals.
- [x] Compare before and after in WebKit and Chromium.
- [x] Preserve focus, scroll position and terminal contents during window switches and existing session restore behavior.

## Verification

Run isolated browser trials and affected automated tests. Document limitations, results and any remaining checks.

## Implementation notes

Baseline includes Task 326. Preserve existing changes.

### Results

The serialized workspace GET and activation POST added a round trip. With the new optional `POST /api/users/{user}/sessions/{id}/activate?workspace=1`, the server verifies ownership, loads the existing workspace, updates recency and returns the loaded snapshot. Activation without the option still returns 204. The client handles older servers returning 204 with a GET. It validates the snapshot and retains both save barriers, history handling and the existing terminal restoration path. Startup is unchanged.

Temporary Playwright probes used Task 326 and Task 327 binaries built with `go build -o <temporary binary> ./cmd/tessera`. Each run used an isolated home and database, two sessions, three visible panes per session and six shell loops printing pane-specific lines about every 45 ms. Probes called the same navigation and activation functions as the UI. A 40 ms hold delayed delivery of each workspace GET and activation POST to the client. Other traffic ran on loopback.

Median milliseconds from switch invocation to the first animation frame check after all three new terminals had rendered with their own output marker, eight switches per condition per build.

| Browser | Local before | Local after | 40 ms hold before | 40 ms hold after |
| --- | ---: | ---: | ---: | ---: |
| WebKit 27.2 | 47 | 47 | 130 | 79.5 |
| Chromium 159 | 63.0 | 62.9 | 146.1 | 111.7 |

The delayed layout appeared about 44 ms earlier in both browsers. Frame scheduling and replay vary. The change removes one request. All 64 session switches restored focus and the expected output markers with one open and resize per pane. The check samples terminal state after rendering, not physical display presentation or a pixel comparison.

Across 48 window switches, focus stayed in the selected pane, there were no opens or resizes, and the scrolled terminal retained its history position while output continued. Median activation work was 1 ms in WebKit and 0.4 ms in Chromium on both builds. Other panes kept painting during the switch. No evidence justified changing the window or background rendering paths.

- `node --test web/persistence-navigation.test.mjs` passed 7 tests, including single-request activation, legacy fallback and invalid snapshot rejection.
- `node --test web/*.test.mjs` passed 1,183 tests. `go test ./internal/httpapi ./internal/store` passed (store cached), including activation response, ownership and legacy API tests.
- Updated docs/workspace.md and CHANGELOG.md. No physical iPad, real cellular/Tailscale, live Codex or long-running session measurements.
