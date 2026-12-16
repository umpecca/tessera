# Task 303: Keep work uninterrupted across devices and reconnects

Status: implemented, pending physical device acceptance (2026-12-15).

## Request

Consolidate the workspace continuity plan and the earlier invisible reconnection
proposal without duplicating work. One host serves multiple sessions and windows.
Checking Codex from a phone should leave the iPad workspace ready to use.

## Scope

Keep the shared web experience consistent across browsers and the iPad app.
No new settings or native-only interface. Build on tasks 041, 106, 109, 134,
146, 238 and 277. Preserve stream replay, workspace revision protection and
existing wake grace. Approval: user approved implementation ("lets do it!!").

## Individual tasks

These records break down the approved work. Shared verification and product documentation updates are tracked here, including the [changelog](../CHANGELOG.md).

- [304 — Skip saves on read-only workspace visits](304-read-only-workspace-visits.md)
- [305 — Reconcile equivalent workspace revisions](305-workspace-revision-reconciliation.md)
- [306 — Apply safe layout changes in place](306-live-workspace-layout-updates.md)
- [307 — Keep terminals usable during workspace conflicts](307-continue-during-workspace-conflicts.md)
- [308 — Keep reconnect feedback nonblocking](308-quiet-reconnection-feedback.md)
- [309 — Check terminal socket health after wake](309-terminal-wake-heartbeat.md)
- [310 — Recover the active terminal first](310-active-terminal-recovery.md)
- [311 — Record terminal recovery diagnostics](311-terminal-recovery-diagnostics.md)
- [312 — Verify visual continuity across sleep and roaming](312-visual-continuity-device-acceptance.md) (device checks pending)
- [313 — Handle interrupted typing and paste safely](313-terminal-input-during-recovery.md)
- [314 — Preserve phone drafts and guard delayed Enter](314-phone-drafts-and-delayed-enter.md)
- [315 — Verify recovery support by pane type](315-pane-recovery-assessment.md)

## Acceptance criteria

- [x] **Workspace continuity.** Reproduce the two-client dialog first. Viewing,
  temporary phone sizing and backgrounding a clean workspace create no revision.
  Flush real pending edits. Adopt equivalent revisions silently and reconcile
  safe changes in place without disturbing live panes. Prompt when local work
  could be lost. A save conflict should leave unaffected terminals usable.
- [x] **Silent recovery.** No success announcement. For ordinary outages, try
  silence under 1 s, a subtle indicator at 1 s, compact text at 5 s, retry at
  15 s and persistent help at 30 s. Keep feedback nonblocking. Signal blocked
  input immediately on attempted use. Surface sign-in, trust and required
  update decisions promptly.
- [x] **Connection recovery.** Coordinate overlapping wake, visibility and
  network signals. Compare a bounded heartbeat on apparently open sockets
  against immediate replacement. Skip probing known failures. Prioritize the
  focused terminal, then visible panes, then hidden work. Background recovery
  must not delay active input.
- [x] **Diagnostics.** Baseline before changing retries. Record trigger, server
  reachability, active input readiness, first updated frame, all-pane recovery,
  replay bytes, replacements, resets and reloads without terminal content.
- [ ] **Visual continuity.** Preserve the last frame, selection, scroll, focus
  and stable geometry across keyboard transitions. Test full page recovery
  after WebKit termination separately. Respect privacy covers and locks.
- [x] **Typing during interruptions.** Evaluate short-lived, in-memory buffering
  of ordinary unsent text only. Require the same authenticated session, pane,
  terminal generation and focus. Invalidate on timeout or context change.
  Never replay uncertain delivery, Enter, control keys or paste. If delivery
  cannot be guaranteed, keep input visibly paused. Document the decision.
- [x] **Pane recovery.** Verify terminal offset replay and kept RDP reattachment.
  Preserve Browser page state where possible. Assess VNC reconnect under
  existing credential and trust rules and host-side TN3270 retention separately.
  Document unsupported cases and any larger follow-up before expanding scope.

## Verification

- Before changes, a disposable Go host and two Chromium clients reproduced a
  phone background PUT (200), a conflicting desktop PUT (409) and the dialog
  despite no edits. A simulated clock gap replaced one responsive socket
  and announced success. No baseline latency series was collected.
- After changes, local Playwright checks in Chromium and WebKit passed with
  a phone terminal open, clean background, simulated wake (pong, zero
  replacements), one new stream after output pause, remote move in place,
  simultaneous conflicting drags, dismissal and opening a second session.
  One development Chromium sample measured 2 ms to active readiness and
  8 ms to first paint on loopback. These are not device or roaming benchmarks.
- `node --test web/*.test.mjs` passed 1,169 tests, including simulated stale
  sockets, conflicting edits, lost acknowledgement, delayed Enter and input
  refusal. `go test ./internal/httpapi ./internal/terminal ./internal/rdpsession`
  passed, including real local PTY replay and heartbeat and RDP viewer
  attach/detach tests. No live external remote desktop or mainframe tested.
- `npm run build:web`, `go build -o <temporary-binary> ./cmd/tessera` and
  `git diff --check` passed. Go cache and loopback checks needed sandbox
  approval. `node scripts/frontend-smoke.mjs --binary=<temporary-binary>
  --playwright=<local-playwright> --output=<temporary-directory>` passed in
  Chromium, including the new phone regression, focus, terminal and Browser
  panes, phone keyboard, selection, scrolling and simulated iPad bridge.
  Updated the harness to recognize the current startup banner and explicitly
  seed its expected 12px initial interface size after a font-step timeout.
- Pending physical iPad and Magic Keyboard, real phone and continuing Codex
  output, lock and prolonged sleep, WebKit process termination and privacy
  cover, Wi-Fi to cellular via Tailscale and back. Verify no duplicate input
  or output, no unexpected prompts, keyboard focus and preserved layout.
  Targets remain unverified on these networks.

## Implementation notes

- Shared web client and Go transport only. No native UI or preference change.
  Pending-only saves protect read-only visits. Compare against the last loaded
  or acknowledged panes. Apply simple geometry and appended terminals on a
  clean workspace. Never replace live panes during a desktop recovery. A
  rejected edit may retry once on equivalent persisted panes or a lost ACK.
  Incompatible changes keep revision protection and offer continued terminal
  use with workspace saving paused.
- Prioritize active terminals, leave hidden streams paused, probe open
  sockets with a generation-specific pong deadline of 300–1200 ms and let
  an opening socket finish for up to 1500 ms. Keep existing fit, selection,
  snapshot and privacy handling. Use the shared status strip for longer
  outages. Timings in copied diagnostics measure attachment and first
  subsequent terminal paint, not when all replayed output has been painted.
- No input buffering. WebSocket sends lack end-to-end key acknowledgement.
  Reject input visibly when disconnected or probing. Keep refused compose
  drafts and bind delayed Enter and asynchronous pastes to the socket.
- Browser panes stay mounted on safe updates. RDP can reattach to kept host
  sessions within their idle limit. VNC still needs explicit Connect after
  a drop. Automatic retry would require handling fresh credential and trust
  decisions without persisting secrets. TN3270 transport is tied to the
  socket. Durable resumption would require a host session owner, retained
  screen and field state, attach authorization and idle expiry. Neither new
  remote protocol behavior nor automatic credential replay was added.
