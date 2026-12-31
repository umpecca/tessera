# Task 351: Web Push for Home Screen terminals

Status: implemented and tested locally (2026-12-31). Live Apple delivery and physical iPad verification pending.

## Request

Notify users when long commands finish or terminal programs request attention while the Home Screen app is suspended. Tapping a notification should return to its terminal.

## Scope

- Approval: user explicitly approved the proposed HTTPS Web Push, service worker, per-device preferences and server delivery with “yes! thats exciting lets build it”.
- Use existing host command and OSC 9/777 events, including apps that emit them. No inference from terminal text. Use generic private previews and a badge where supported.
- Preserve existing in-page notices and browser fallback. Add documentation, changelog and automated tests.

## Acceptance criteria

- [x] Opt in and out per device on trusted HTTPS. Respect user and workspace boundaries and remove stale subscriptions.
- [x] Send encrypted Web Push without a connected browser, never blocking terminal output. Keep commands and terminal contents off the lock screen.
- [x] Service worker displays notifications, supports badges and routes taps to the correct session and pane.
- [x] Cover security boundaries, subscriptions, event routing and notification handling. Document setup and pending device checks.

## Verification

- `go test -run 'WebPush|PushAlerts' ./internal/httpapi ./internal/terminal`, `go test ./...`, `go vet ./...`, `go build -o "$tmp/tessera351" ./cmd/tessera` and `git diff --check` passed. Tests used a mock push transport with real VAPID signing and payload encryption. They checked user boundaries, revocation, endpoint rejection and removal, preferences, opt-out and a full queue without an attached browser.
- `node --test web/web-push.test.mjs` passed 4 tests. `node --test web/*.test.mjs` passed 1,234. Worker notifications, badges and taps were simulated.
- Ran a temporary Playwright script with a separate signed-in loopback server, SQLite database and Local HTTPS. Chromium and WebKit registered the real worker, enabled the mock subscription, disabled command alerts and turned notifications off. Verified database state after each change. The first Chromium attempt rejected the temporary certificate for the worker. Retested with that test certificate's key trusted for the isolated browser and permission and PushManager simulated. No device or provider was contacted for delivery.
- [ ] On a signed-in physical iPad, verify permission, Lock Screen delivery, badge and tap through the app switcher and a cold start. Try a long command and an OSC 9 alert, then opt out. No running installation was changed.

## Implementation notes

- Task 215 provided terminal events and page notifications. This task adds server delivery.
- Migration 061 stores the host VAPID keys and device subscriptions. One selected user per sign-in. Check account validity, expiry, revocation and workspace ownership at delivery. Use only known browser push endpoints with redirects disabled. Stop the bounded queue with the server.
- The push-only worker has no fetch handler. The payload includes routing IDs and generic status, never terminal output. Local system notices remain available as a fallback. Web Push requires a signed-in HTTPS device and explicit subscription. No Codex-specific parsing. Updated docs/terminal.md, docs/remote-access.md and CHANGELOG.md.

## Finish notification controls (2026-12-31)

Status: implemented and verified with simulated delivery. Physical iPad acceptance remains pending. User explicitly approved finishing the proposed notification experience.

- [x] Group notification controls under Settings → Terminal. Support device-specific command, terminal application and badge preferences.
- [x] Show subscription status, recent device notifications and a test button. Only send the fixed test payload to the current registered sign-in on an explicit click. Distinguish push provider acceptance from actual device receipt.
- [x] Investigate supported Codex CLI notification signals and document setup without editing personal configuration or reading terminal text.
- [x] Exercise subscription isolation, controls, errors and worker behavior with Go and Node tests and local browser simulation. Keep Apple delivery and physical device checks separate.

### Implementation and verification

- Migrations 062–064 add application and badge flags and a ten-second test cooldown. The HTTPS API uses the registered device keys and current sign-in only. Provider acceptance is separate from the browser receipt.
- Grouped controls under Settings → Terminal → Notifications. The worker stores up to ten generic receipts with routing identifiers in local browser storage. History is scoped to the user and sign-in. Badging is optional. The test has a dedicated generic preview.
- Verified Codex CLI OSC 9 configuration against the official configuration reference and advanced guide. Added the example to docs/terminal.md. No personal Codex configuration was changed.
- `go test -run WebPush ./internal/httpapi`, `go test ./...`, `go vet ./...`, `go build -o "$tmp/tessera351" ./cmd/tessera`, `node --test web/web-push.test.mjs` (6), `node --test web/*.test.mjs` (1,236) and `git diff --check` passed.
- Temporary Playwright HTTPS smoke in Chromium and WebKit passed with isolated data. Simulated push permission, subscription, provider acceptance, receipt and badge support. Verified UI state, history, stored preferences, opt-in and opt-out. Go tests exercised real encryption with a fake transport. No real push was sent. Live Codex CLI event emission, Apple delivery and physical iPad interaction remain unverified. No deployment.
