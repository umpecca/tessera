# Task 300: Open terminal links to 0.0.0.0 in a Browser window

Status: complete (2026-12-09); not yet checked in a live browser.

## Request

Tasks 207 and 208 open terminal links to `localhost`, `127.x.x.x` and `::1`
in a Tessera Browser window. Development servers often print
`http://0.0.0.0:PORT` when they listen on all interfaces; treat that as local
too.

## Scope

- `normalizeBrowserAddress` maps host `0.0.0.0` to `127.0.0.1`, which reaches a
  server listening on all interfaces. The server's browser proxy keeps accepting
  only true loopback addresses; it is not loosened.
- Because the Browser address bar uses the same function, typing `0.0.0.0:3000`
  there also works.
- `isLoopbackBrowserHost` is unchanged (`0.0.0.0` is not loopback). `[::]` is
  out of scope.
- Approval: the user asked directly to "add 0.0.0.0 as local too" after the
  behaviour above was described (2026-12-09).

## Acceptance criteria

- [x] A terminal link `http://0.0.0.0:3000/x` opens a Browser window at
  `http://127.0.0.1:3000/x`.
- [x] A Browser window already showing that address comes forward instead.
- [x] Other addresses behave as before.
- [x] Docs and changelog mention `0.0.0.0`.

## Verification

- `node --test web/browser-*.test.mjs`: all pass (automated, with mocked panes).
- Not done: clicking a printed `0.0.0.0` link against a live server.

## Implementation notes

- Changed `web/browser-pane.mjs`, `web/browser-pane.test.mjs`,
  `docs/terminal.md`, `CHANGELOG.md`.
