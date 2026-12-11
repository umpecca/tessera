# Task 297: Connection speed test

Status: proposed (2026-11-26).

## Request

Add a connection speed tester against the Tessera server to help diagnose slow
or unreliable connections (for example, from a phone or iPad over a remote
link or reverse proxy).

## Scope

- Server (`internal/httpapi`, new `speed_test.go`), behind the normal auth gate:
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
- Approval: pending.

## Acceptance criteria

- [ ] The palette command opens a dialog that runs latency, download and upload tests and shows the results.
- [ ] Download responses are not gzip-compressed or cached; the size cap is enforced.
- [ ] Upload is capped and reports the bytes received.
- [ ] WebSocket echo latency is measured; a WebSocket failure is reported without breaking the other results.
- [ ] The test can be cancelled; results can be copied as text.
- [ ] Endpoints require the same authentication as the rest of `/api`.
- [ ] Docs and CHANGELOG are updated.

## Verification

- `go test ./internal/httpapi/` with new tests for the endpoints (caps, headers, no gzip, echo, auth).
- `node --test web/speed-test.test.mjs web/command-palette.test.mjs`.
- `go vet ./...`, `npm run build:web`.
- Manual check in a real browser against a running server (pending unless performed).

## Implementation notes

-
