# Task 301: Make detected terminal links clickable in TUI layouts

Status: complete (2026-12-09); manual check in a real TUI pending.

## Request

Cmd/Ctrl-clicking a URL printed by some TUI applications doesn't open it.
Make the click work there too.

## Findings

Mouse tracking is not the cause: Cmd-click (and Ctrl-click off macOS) already
bypasses mouse reporting, and the link cache is cleared on every write. Probing
`WrappedHTTPLinkProvider` (`web/terminal-links.mjs`) with TUI-shaped rows found:

1. **Shifted click area.** Match offsets are UTF-16 indexes into the row text,
   but are used as cell indexes. Each astral character before the URL (emoji,
   most Nerd Font icons) and each wide character's spacer moves the clickable
   range one cell right. `🚀 http://localhost:3000/x` puts the link at cells
   4-26 instead of 3-25. Icon-heavy TUIs can move it off the URL entirely.
2. **Box borders join the URL.** `│http://localhost:3000/a│` detects
   `http://localhost:3000/a│`, which opens the wrong path (or nothing, when the
   border follows a port).
3. **Hard-wrapped URLs** (the TUI breaks the line itself, so the row is not
   marked as a soft wrap) are detected only up to the row end.

## Scope

- Map matches to cells by code point and skip wide-character spacer cells, so
  the range covers exactly the URL's cells.
- End a detected URL at box-drawing and block-element characters
  (U+2500-U+259F).
- Rejoin hard-wrapped URLs, conservatively: only when the URL runs to the
  right edge of the row or of a box (at most one blank cell before it), and the
  next row continues within the same box, starting no further right than the
  URL did. The continuation must look like part of a URL (digits or
  `/?&=%#._~+-`) or be the only text on its row, and must not start a new
  `http(s)://` address. At most 8 rows are joined.
- Out of scope: OSC 8 links (ranges come from link ids, unaffected).
- Approval: the user approved the scope above, choosing to also rejoin split
  URLs (2026-12-09).

## Acceptance criteria

- [x] A URL after emoji / astral icons / wide characters is clickable on
  exactly its own cells.
- [x] A URL touching a box border excludes the border.
- [x] A URL the program broke at the row or box edge opens whole from any of
  its rows; prose on the next row, a line that doesn't reach the edge, and the
  next pane's text in a side-by-side layout are not joined.
- [x] Existing detection (wrapped rows, trailing punctuation, brackets) is
  unchanged.

## Verification

- `node --test web/terminal-links.test.mjs`: 19/19 pass (5 new cases; the
  explicit-newline case now uses a row that doesn't reach the edge).
- `node --test web/*.test.mjs`: 1159/1159 pass.
- `npm run build:web`: succeeds; regenerated `web/vendor/terminal.js`, which
  also bundles the other uncommitted terminal source changes in the tree.
- All automated, with mocked terminal buffers. Not done: Cmd-clicking
  addresses in a live TUI (icons, boxes, split URLs) in a browser.

## Implementation notes

- `web/terminal-links.mjs`: `lineCells` skips width-0 spacer cells and keeps
  one entry per code point; matches map to cells through an offset table.
  The URL pattern stops at U+2500-U+259F. `provideLinks` scans from up to 8
  rows above the requested one so continuations of addresses that began
  higher are found; `endsAtEdge` and `continuation` implement the hard-wrap
  rules in Scope.
- A fourth cause turned up: ghostty-web's own URL detector was still reporting
  http(s) links (one row only, drifting ranges). Registered first, it took
  the click on its row, so a split URL opened truncated. `RoutedLinkProvider`
  now drops its http(s) links and keeps other schemes (mailto:, ssh:); its
  unused `openURL` argument was removed (`web/terminal-entry.js`).
- Known trade-off: a plain line that ends exactly at the right edge with an
  address, followed by a row that looks like more address, is joined.
- Docs: `docs/terminal.md`; `CHANGELOG.md`.
