# Task 297: Connection speed test

Status: complete (2026-12-26 follow-up).

## Request

Add a connection speed tester against the Tessera server to help diagnose slow
or unreliable connections (for example, from a phone or iPad over a remote
link or reverse proxy).

## Scope

- Server (`internal/httpapi`, `speed.go` and `speed_test.go`), behind the normal auth gate:
  - `GET /api/speed-test/ping`: tiny `no-store` response for HTTP round-trip time.
  - `GET /api/speed-test/download?bytes=N`: incompressible `application/octet-stream`
    payload, capped (64 MiB), `no-store`, never gzipped.
  - `POST /api/speed-test/upload`: reads and discards the body (capped), and
    returns the byte count and the time the server spent receiving it.
  - `GET /api/speed-test/ws`: a WebSocket echo, so latency is also measured over
    the transport that terminals, VNC and RDP use. This shows when a proxy is
    buffering or delaying WebSocket traffic.
- Web (`web/speed-test.mjs` plus a dialog), opened from the command palette as
  "Connection Speed Test...":
  - HTTP and WebSocket latency: min / median / max / jitter over about 10 samples.
  - Download and upload throughput in Mbit/s. Sizes ramp up until one transfer
    takes about 2 s or hits the cap, so slow links finish quickly and fast links
    still get a real measurement.
  - Connection details: page origin and scheme, negotiated HTTP protocol (h2 /
    http/1.1, from Resource Timing), and server version.
  - A Cancel button and a "Copy Results" button that copies a plain-text report.
- Pure measurement logic (statistics, ramp sizing, Mbit/s) goes in a testable module.
- Out of scope: continuous background monitoring, per-pane RDP/VNC stats (they
  already exist), and saving results history on the server.
- Approval recorded from the user’s direct request to implement Task 297.

## Acceptance criteria

- [x] The palette command opens a dialog that runs latency, download and upload tests and shows the results.
- [x] Download responses are not gzip-compressed or cached; the size cap is enforced.
- [x] Upload is capped and reports the bytes received.
- [x] WebSocket echo latency is measured; a WebSocket failure is reported without breaking the other results.
- [x] The test can be cancelled; results can be copied as text.
- [x] Endpoints require the same authentication as the rest of `/api`.
- [x] Docs and CHANGELOG are updated.

## Verification

- `go test ./internal/httpapi/ ./web` passed with local loopback permitted. Tests cover auth, origin checks, cache and encoding headers, limits, uploads with unknown length, text and binary echoes and embedded assets.
- `node --test web/speed-test.test.mjs web/command-palette.test.mjs` passed 11 tests. `node --test web/*.test.mjs` passed all 1,198 tests.
- `go vet ./...`, `npm run build:web`, `go build -o <temporary server> ./cmd/tessera` and `git diff --check` passed.
- Playwright ran headless Chromium and WebKit against an isolated local server with embedded assets. Opened the palette, ran all four measurements, observed copy success, cancelled a rerun and closed with Escape. Checked for horizontal overflow at 375 px. With the speed-test socket deliberately blocked, both browsers showed a WebSocket error and retained HTTP and both throughput measurements.
- No physical iPad, live cellular, Tailscale or external proxy testing. Browser localhost results include browser and server overhead and do not measure WAN capacity.

## Implementation notes

- Palette command ST opens a shared dialog with an explicit Start Test button and a warning about metered data. The maximum ramp is 64 KiB, 256 KiB, 1 MiB, 4 MiB, 16 MiB and 64 MiB per direction, about 171 MiB total plus overhead. Once the next transfer can target two seconds, estimate its size and use that final measurement.
- Jitter is the mean absolute difference between successive round trips. The report includes protocol when Resource Timing exposes it. Cancellation aborts fetch and closes the echo socket. The clipboard uses Tessera's existing bridge.
- Registered routes under the normal API gate. Production handlers live in speed.go because Go reserves files ending in _test.go for tests. Downloads stream random data. Uploads are discarded and return byte count and receive time. The echo connection enforces origin, message size and lifetime limits.
- Updated docs/remote-access.md and CHANGELOG.md. No server-side result storage or background measurements.
- Release preflight caught a mismatch in TestValidationAndBuiltInCodeParity. Added ST to the explicit server list. The S prefix already prevented a conflicting custom code.
- After the correction, `go test ./internal/shortcuts`, `go test ./...` and `git diff --check` passed. The release JavaScript suite passed all 1,286 tests and `npm run verify:terminal-core` matched the bundled WASM.

## Inactivity timeout follow-up (2026-12-26)

User approved a 15-second inactivity timeout for Connection Speed Test.

- [x] Stop stalled measurements and show “Connection timed out”.
- [x] Restart the deadline on progress, including active uploads.
- [x] Preserve completed results, allow immediate retry and keep cancellation distinct.
- [x] Run focused and full Node tests, a simulated browser check and git diff --check.

Scope is the browser test and related documentation. Keep ordinary stage errors independent.

Each stage gets an abort signal and a resettable inactivity timer. Echoes,
HTTP responses, downloaded chunks and upload progress renew the deadline.
The upload uses XMLHttpRequest for progress events. Ping and download keep
using fetch. On timeout the current stage records the error and the dialog
offers Copy Results and Run Again. Updated the remote access guide and changelog.

- node --test web/speed-test.test.mjs passed 11 tests, including simulated
  stalls in all four stages, timer resets, cleanup, cancellation and retry.
- node --test web/*.test.mjs passed 1,219 tests. git diff --check passed.
- Headless WebKit with mocked network routes, echo, measurement clock and
  clipboard showed the timeout after about 15.4 seconds of real elapsed time
  with a stalled upload. The copied report retained HTTP, WebSocket and download
  results and the retry completed. No live WAN or physical device measurement.
