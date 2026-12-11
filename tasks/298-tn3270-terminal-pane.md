# Task 298: TN3270 terminal pane

Status: implemented, awaiting real-browser and real-host acceptance (2026-11-26).

## Request

Add an IBM 3270 terminal emulator to Tessera so the user can experiment with
3270 (mainframe) servers, such as public TN3270 hosts and Hercules/MVS, and
connect to them through Tessera.

## Scope

- New "New 3270" pane kind, following the VNC/RDP pattern: a connect dialog
  (host, port, TLS on/off, terminal model) and the workspace persisting the target.
- Server (`internal/httpapi/tn3270_proxy.go`): a short-lived capability plus a
  WebSocket-to-TCP relay, modelled on `vnc_proxy.go`. The server does the TLS
  for TN3270-over-TLS (port 992 style), because browsers cannot open raw TLS.
  The option to skip certificate verification is per connection and off by default.
- Browser (new `web/tn3270-*.mjs` modules):
  - Telnet negotiation: TN3270E, with a fallback to classic TN3270
    (TERMINAL-TYPE IBM-3278-n-E, BINARY, EOR).
  - Inbound 3270 data stream: Write, Erase/Write, Erase/Write Alternate, Read
    Buffer, Read Modified (All), and WSF Read Partition Query, answered with a
    Query Reply. Orders: SF, SFE, SBA, SA, IC, PT, RA, EUA, MF and GE (GE is
    accepted and ignored).
  - Field model: protected, numeric, intensified and hidden fields, MDT,
    extended colour and highlighting, and EBCDIC CP037 translation.
  - Keyboard: Enter, PF1–24, PA1–3, Clear, Tab/Backtab, Home, Erase EOF,
    Erase Input, Reset, insert/overtype, and the arrow keys. Typing into a
    protected or numeric field is blocked, as a real terminal does.
  - Screen grid rendering with an OIA status line (keyboard lock, insert mode,
    cursor position, connection state), models 2–5 (24×80 to 27×132).
    Copy is supported; paste stops at field boundaries.
  - Fit-to-pane scaling: the host's screen size is fixed, so the pane never
    resizes it. The font size is computed from the pane's size so the whole
    grid (plus the OIA) fits, with the aspect ratio kept and the grid centred.
    It is recomputed on window resize, maximize and a mid-session switch to
    the alternate (larger) screen size. Ctrl/Cmd +/−/0 overrides the fit,
    zooming in with scrolling or back to fit.
- Docs (new section in `docs/vnc-and-rdp.md`, or a new `docs/tn3270.md`) and
  CHANGELOG.
- Out of scope: printer sessions (3287), IND$FILE file transfer, DBCS and
  graphics, host-kept sessions that survive browser disconnects, phone-view
  keyboard tuning beyond basic usability, and scripting or macros.
- Approval: user approved this scope and directed implementation on 2026-11-26 ("go ahead with 298"), including fit-to-pane scaling.

## Acceptance criteria

- [x] A 3270 pane can connect to a TN3270 host (plain and TLS) through the Tessera server and show the logon screen.
  Verified against a fake TN3270E host through a live scratch server (plain); TLS
  covered by Go tests with a real TLS listener. Not yet seen in a browser.
- [x] Fields, cursor, colours and the OIA render correctly; protected fields refuse input.
  Model and run output unit-tested; the visual rendering has not been looked at in a browser.
- [ ] The full screen grid fits the pane at any pane size and rescales on resize and on screen-size changes (24×80 ↔ 27×132), with no clipped columns.
  Fit maths unit-tested; DOM measurement/ResizeObserver path needs a browser check.
- [x] Enter/PF/PA/Clear send correct Read Modified responses, and the host's replies update the screen.
- [x] The pane survives a workspace reload, and a reconnect re-opens the session to the saved target.
  Persistence unit-tested (store round trip, workspace document); reload not tried in a browser.
- [x] The proxy needs authentication and a valid, unexpired capability; the target is validated.
- [x] Docs and CHANGELOG are updated.

## Verification

- `go test ./...` — all packages pass, including new `internal/httpapi/tn3270_proxy_test.go`
  (target normalization, single-use capability, unclaimed connection closed,
  unreachable host 502, untrusted TLS 502 "not trusted", plain and skip-verify TLS relay)
  and the store round trip of the new pane fields and migration 060.
- `go vet ./...` — clean.
- `node --test web/*.test.mjs` — 1151 pass, 0 fail; new `tn3270-telnet`, `tn3270-screen`
  and `tn3270-session` tests (byte fixtures for negotiation, orders, reads, query reply,
  keyboard rules, fit, key map, controller with fake fetch/WebSocket).
- `npm run build:web` — succeeds; no vendor bundle changes.
- Live server (mocked host): scratch build on 127.0.0.1:7399 with a temporary database
  and a Node fake TN3270E host on 127.0.0.1:3270. A Node client using the shipped
  `tn3270-session.mjs` over a real WebSocket negotiated TN3270E (LU LIVE01), received the
  logon screen, sent `IBMUSER` + Enter and got the host's reply with the keyboard unlocked.
  The unreachable-host POST returned 502 "could not connect to TN3270 target". The
  server served the new modules at the build hash. Processes stopped afterwards.
- Not performed: real-browser use (no Chrome/Chromium on this Mac), any real 3270 host
  (no Hercules installed; no public host tried), iPad/phone use.

## Implementation notes

- Server: `internal/httpapi/tn3270_proxy.go`. The host is dialled (and TLS completed)
  when the pane POSTs `/api/tn3270-proxy`, so connection and certificate errors come back
  as readable text; the open connection waits 30 s for its WebSocket
  (`/api/tn3270-proxy/connect`), then closes. The VNC relay loop was extracted into
  `relayBinaryWebSocket` (vnc_proxy.go) and is shared. The connect path is audited like VNC.
- Store: migration `060_pane_tn3270_settings.sql` adds `panes.tn3270_settings` (JSON:
  target, tls, insecureTls, model). Legacy-schema fixture tests add/drop the column as they
  already did for `rdp_settings`. The migration has no comment line because legacy adoption
  only accepts a bare single `ALTER TABLE`.
- Web modules: `tn3270-ebcdic` (CP037 generated from Python's codec), `tn3270-telnet`,
  `tn3270-screen` (buffer, orders, reads, query reply, operator editing, `screenRuns`),
  `tn3270-session`, `tn3270-pane` (target, key map, fit, OIA), `tn3270-controller`,
  `tn3270-view` (DOM, input, fit, zoom). Wired into desktop panes, workspace
  save/load, menus, command palette (`New 3270`, code N3), pane focus, page-hide cleanup,
  `app.js`, `web/embed.go` and the scenario test support.
- Zoom reuses Tessera's global Ctrl/Cmd +/-/0 handler: on a 3270 pane it zooms
  instead of changing a terminal font size.
- The grid uses `--tessera-mono-font` (the selected terminal font), per the CSS font policy tests.
- Decisions: numeric fields accept digits, period, minus and DUP; input errors don't lock
  the keyboard (next good key clears them); host close without a reason is reported
  neutrally ("The host closed the connection."), since hosts drop at logoff.
- Remaining: real-browser check of rendering, fit/resize, focus, selection/copy and paste;
  a real host (e.g. Hercules TK4- on localhost:3270, or a public TN3270 server); iPad use.
