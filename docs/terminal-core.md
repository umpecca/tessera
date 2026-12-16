# Sixel and shared terminal state

Tessera keeps a Ghostty terminal core on the Go host for each running shell.
The browser runs the identical WebAssembly artifact and paints text and image
fragments on the existing canvas. Sixel is enabled by default. Try
`node scripts/sixel-demo.mjs` in a Terminal pane.

## Building the patched core

Ordinary `npm run build:web` and `go build ./cmd/tessera` consume the checked-in
`internal/terminalcore/ghostty-vt.wasm`. They do not need Zig, CGO, or a source
checkout of Ghostty. JavaScript and Go embed the same bytes; their SHA-256 is
the compatibility identifier. The npm dependency is exactly `ghostty-web@0.4.0`.

The web build applies `scripts/ghostty-web-mouse-cleanup.mjs` to the pinned
browser library. It removes document mouse listeners during terminal cleanup,
including failed opens. Selection tracks whether the press began inside its
canvas so other panes can be collected after closing or switching sessions.

Tessera's browser adapter measures full font ascent and descent, including
regular and bold accented letters and descenders. Older browsers without font
bounding-box metrics use measured glyph bounds. The same metrics position text
and cursors and determine selection, mouse coordinates, terminal fitting, and
Sixel cell geometry. These rows are taller than Ghostty Web's capital-M-only
measurements, which placed text too high and could clip accents.

For core development, install Git, Node 22 or newer, and **Zig 0.15.2**. Set
`ZIG` to the executable path if it is not on PATH, then run:

```sh
npm ci
npm run build:terminal-core
npm run build:web
node --test internal/terminalcore/core.test.mjs web/*.test.mjs scripts/*.test.mjs extensions/firefox-clipboard/bridge.test.mjs
go test ./...
npm run verify:terminal-core
```

The source manifest is `internal/terminalcore/source.json`. The builder checks
out Ghostty Web v0.4.0 at `9e4e126d89ac3537d2b2ebec075849851566de9f` and its
Ghostty submodule at `5714ed07a1012573261b7b7e3ed2add9c1504496`, applies the
upstream WASM patch, then applies `scripts/patch-terminal-core.mjs` and the
tracked Zig extensions in `internal/terminalcore/source/`. Each build gets a
fresh checkout under `.cache/terminal-core`; existing checkouts are untouched.
The verification command compares the rebuilt bytes with the bundled artifact.
On a release tag, CI builds the core and every other generated file (the
browser bundles and the clipboard extension package) from source, fails if
any committed copy differs, runs the tests, and builds each platform's
binary from the files it built.

On macOS 27 and later, Zig 0.15.2 cannot link the native build runner: the
SDKs' `libSystem.tbd` stubs list `arm64e-macos` but not `arm64-macos`, so every
libc symbol comes up undefined (`_abort`, `__availability_version_check`). Give
Zig a copy of the SDK whose stubs also list `arm64-macos`, through an `xcrun`
that reports it, and point `ZIG` at a wrapper that puts that `xcrun` first on
`PATH`. Only `usr/lib` needs copying; link the rest of the SDK. Hiding the SDK
altogether is not enough, because Ghostty's build asks for it.

The pinned-source patch clears newly allocated, non-pooled terminal pages
before initializing and copying their cells. On WASM, the page allocator can
reuse freed memory rather than returning zeroed OS pages. This prevents stale
cell/grapheme metadata from corrupting sustained Unicode output when the
grapheme capacity grows. Ordinary pooled pages retain their existing cleanup
path. Sixel raster capacity grows each exhausted axis independently and still
reserves the combined old/new raster bytes before allocating a growth copy.

OSC 8 hyperlinks: the upstream API reports every hyperlinked cell as id 1 and
cannot return a URI. Tessera's cell readers report a hash of the link's OSC 8
id and URI instead, the same on every row and page the link spans, and
`tessera_hyperlink_uri(handle, row, col, out, capacity)` copies the URI of the
link on a cell, rows counted from the oldest scrollback line.

OSC 133: Ghostty marks the cursor's row on each prompt mark. Upstream, OSC
133;B turns a prompt row into an input row, which on a one-line prompt erases
where the prompt began; Tessera keeps a row already marked as a prompt.
`tessera_semantic_rows(handle, row, count, out)` copies one byte per row,
counted from the oldest scrollback line: the row's mark (0 unknown, 1 prompt,
2 continuation, 3 input, 4 first output row) plus 8 when the row continues
the one above. Snapshots carry the marks with the pages.

OSC 4/104 and 10–19/110–119: the upstream API parses colour operations and
drops them. Tessera's handler applies them to the terminal's palette and
foreground, background and cursor colours (which snapshots carry and cells
are drawn with), keeps selection colours (17, 19) itself (snapshots carry
those too), and answers queries in the request's terminator. A reset
returns to the pane's light or dark default rather than pinning it, so the
mode can still change. Pointer and Tektronix colours (13–16, 18) are
ignored, as in Ghostty. A full reset also resets colours.
`tessera_color_revision(handle)` counts changes and
`tessera_dynamic_colors(handle, out)` writes the five colours a program set
(foreground, background, cursor, selection background and foreground;
0x1RRGGBB, or 0 where unset) for the browser to apply to its theme.

Focus, colour scheme and alerts: the upstream API drops focus state, the
colour scheme query, bells and desktop notifications. `tessera_focus(handle,
focused)` sets the terminal's focus flag and, with mode 1004 on, queues CSI I
or CSI O; enabling 1004 queues the current state, as Ghostty does. The host's
core starts unfocused and is focused while any browser showing the pane says
it is, with half a second's grace when a focused browser disconnects, so a
reconnect or a view rebuilt for a light/dark change does not report a blur.
`CSI ? 996 n` is answered `CSI ? 997 ; 1 n` (dark) or `; 2 n` (light) from
the mode `tessera_sixel_configure` last set, and with mode 2031 on, a change
of mode queues the same report. `tessera_bell_count(handle)` counts bells,
wrapping, and `tessera_notification_read(handle, out, capacity)` drains OSC
9 and OSC 777 notifications (length-prefixed title, zero byte, body; at most
8 KiB each and 64 KiB queued; Ghostty's parser already stops near 2 KiB).
The host turns these into `terminal-alert` messages, at most one bell a
second and notifications in bursts of five then one a second, sent to every
connection including paused ones, and keeps the latest one no browser has
shown for the next to connect (`alert-seen` clears it).

Queries, title stack and progress: the upstream API drops DECRQM, XTVERSION,
CSI 22/23 t and OSC 9;4. Tessera answers DECRQM from the mode table as
Ghostty does (1 set, 2 reset, 0 unknown), for every mode it tracks. The
mouse formats 1005, 1015 and 1016 are included: the browser sends SGR (in
pixels for 1016) and the host re-encodes it for 1005, 1015 and X10.
Upstream's parser read only DEC mode
queries; its ANSI branch (one `$` intermediate) was unreachable and is patched in. Device
attributes: the pinned handler answered only the primary request
(`CSI ? 62 ; 4 c`); secondary is answered `CSI > 1 ; 10 ; 0 c` as Ghostty's
app does, and tertiary `DCS ! | 00000000 ST` as xterm does (Ghostty's app
leaves it unanswered). The parser dropped `CSI ? 6 n` and `CSI 19 t`; they are
added to its tables and answered as xterm does, `CSI ? row ; col ; 1 R`
(relative to the margins in origin mode, like CPR) and `CSI 9 ; rows ; cols t`. XTVERSION
answers `DCS > | Tessera <version> ST`, the version set by the host with
`tessera_set_version` (at most 64 printable characters, no spaces; the Go
core passes `internal/version` without a leading `v`). CSI 22 and 23 with
target 0 or 2 push and pop the window title on a ten-entry stack (the
oldest dropped), which snapshots carry and a full reset empties; Ghostty's
parser ignores other targets and a missing one. `tessera_progress_revision`
and `tessera_progress` give the last OSC 9;4 report (state, and percentage
or 255 shifted left 8). The host sends each change as a `terminal-progress`
message to every connection, paused or not, keeping only the latest per
connection, and the current one, if under 15 seconds old, when a connection
starts.

Kitty keyboard protocol: the core already kept the protocol's flags per
screen (pushed, popped and set by the program, carried by snapshots, cleared
by a full reset) and ignored the query. Tessera answers `CSI ? u` with the
active screen's flags, as Ghostty does, and `tessera_kitty_keyboard_flags`
lets the browser read them. While they are non-zero, the browser encodes
every key with the core's key encoder (`ghostty_key_encoder_*`) instead of
ghostty-web's input handler, and reports releases (keyup) for keys whose
press it sent. Key numbers come from Ghostty's header; ghostty-web's own
table lacks `FN` and numbers the keys after it one lower.

XTGETTCAP, DECRQSS and in-band size reports: the upstream API sends every
DCS string to its hook, which Tessera gave to the Sixel decoder. DCS strings
that aren't Sixel now go to Ghostty's own DCS parser (`dcs.zig`, limited to
4 KiB), and its commands are answered as Ghostty's app answers them.
XTGETTCAP (`DCS + q names ST`) answers each name in order from Ghostty's
terminfo, built at compile time. `TN` is the TERM set by the host with
`tessera_set_term_name` (the Go host passes the configured TERM; same rules
as the version). Unlike Ghostty, which says nothing, an unknown name gets
xterm's `DCS 0 + r name ST`. DECRQSS (`DCS $ q setting ST`) reports SGR,
DECSCUSR, DECSTBM and DECSLRM, and `DCS 0 $ r ST` for anything else. Mode
2048 sends `CSI 48 ; rows ; cols ; height_px ; width_px t` when enabled and
from `tessera_sixel_geometry`, which the host calls after every resize, when
the size differs from the last report. The Go host writes the replies to the
PTY after resizing it.

Synchronized output (mode 2026): the core tracks the mode, snapshots carry
it, and DECRQM and XTGETTCAP (`Sync`) report it. The browser's render frame
paints nothing while its own core has the mode on, so a redraw split across
output messages and write chunks is shown once, whole; the write that turns
it off asks for the paint. As in Ghostty, a redraw left open for a second
is ended: `tessera_synchronized_output_starts` counts the program turning
the mode on, the host restarts a one-second timer at each new start, and
when it fires with the mode still on, `tessera_end_synchronized_output`
turns it off in the host's core and a `StateSynchronizedOutputEnd` event
(kind 8, no payload) does the same in each browser's core at that point in
the output, so snapshots and DECRQM agree. The frames only see the mode
between writes, and the host's timer restarts with every redraw, so redraws
arriving back to back could find it on at every frame: the browser also
limits a hold to a second, after which painting goes on as usual until a
frame finds the mode off. `ghostty_terminal_resize` turns the mode off when
the size changes, as Ghostty's resize does, in both cores at the same point
in the output.

Underline styles and colours: the core keeps each cell's underline style
(SGR 4:0-4:5 and 21) and colour (SGR 58/59), but the upstream cell reads
pass only an underline flag. Tessera's cell reads (the viewport, one row,
and a history line) put the style, Ghostty's SGR enum (1 single, 2 double,
3 curly, 4 dotted, 5 dashed), in bits 0-2 of the cell's spare last byte, and
set bit 3 when the underline has its own colour, and bit 4 for overline
(SGR 53), which the cell flags have no room for. That colour, palette
entries resolved, is written as `0xRRGGBB` at the cell's index in the read
to a buffer `tessera_underline_colors(handle)` points to, valid until the
next read. `scripts/ghostty-web-underlines.mjs` makes ghostty-web's two
cell decoders read the byte (`cell.underline`) and, only when bit 3 is set,
the colour (`cell.underline_color`); it fails the build if the pinned
decoders change. `web/terminal-underlines.mjs` draws the style in place of
ghostty-web's plain line, in the underline's colour or the text's, inside
the cell; a plain underline in the text colour is still ghostty-web's own.
XTGETTCAP reports `Su`, `Smulx` and `Setulc`.

Scrollback search: Ghostty's own searcher (`search/screen.zig`): ASCII
case-insensitive, matches across soft-wrapped rows, results tracked with
pins so they survive new output and history trimming. Tessera keeps one
search per terminal in the stream handler: `tessera_search_start(handle,
needle, len)` (1 to 1024 bytes; selects the newest match; returns the
count), `tessera_search_update` (re-searches the active area and any new
history; restarts on the shown screen if a program switched screens),
`tessera_search_select(handle, older)` (no wrapping),
`tessera_search_selected` (index, newest first, or -1),
`tessera_search_matches(handle, out, capacity)` (start row, start column,
end row, end column per match, rows from the top of the history, newest
first; `0xFFFFFFFF` for a match no longer on the screen) and
`tessera_search_end`. The search holds tracked pins on its screen, so a full
reset (which frees the alternate screen) ends it, and the handler ends it
before the terminal is freed; a snapshot import is a new terminal, so the
browser starts its search again. Ghostty's formatter, which the searcher
reads page text through, counts bytes in a `u64` used as a `usize`; the
patch casts it so it compiles for wasm32. Only the browser's core searches;
the find bar, the highlighting (a renderer patch drawing match cells, which
the plain renderer leaves to the per-cell path) and scrolling to the
selected match are in `web/terminal-find.mjs`,
`web/terminal-search-highlight.mjs` and `web/terminal-entry.js`.

Command events: Ghostty's parser reads the command line from OSC 133;C
(`cmdline=`, printf `%q` form, or `cmdline_url=`, percent-encoded) and the
exit status from OSC 133;D, but the stream dropped the command line and the
WASM handler both. The patch hands the command line to the handler
(`commandLine`, cut to 512 bytes on a UTF-8 boundary, used by the next C
only), and the handler queues events (at most 64 KiB):
`tessera_command_read(handle, out, capacity)` drains them, each a u32
length, a kind (1 started, with the command line; 2 finished with a status;
3 finished without one) and the status. The Go host times a command from
its start to its end at the times it read them; a second start before an
end (two sets of prompt hooks) is the same command, and an end with no start
(a prompt cancelled at the keyboard) is ignored. One that ran at least 5
seconds and ended while no browser had the pane focused becomes a `command`
alert (`title` the command line, `status`, `seconds`), sent and kept like
notifications. The shell scripts that send these marks are in
`internal/shellintegration`.

OSC 7 and OSC 22: the upstream API parses both. It drops the working
directory report and keeps the pointer shape with no way to read it.
Tessera's handler keeps the last non-empty report of at most 8 KiB (the
URL as sent, not decoded), read with `tessera_pwd_revision`,
`tessera_pwd_length` and `tessera_pwd_data` like the title. It is not part
of snapshots. `tessera_mouse_shape(handle)` returns the pointer shape as
Ghostty's `MouseShape` value, which snapshots carry; a full reset sets it
back to `text`.

DECSCUSR (`CSI Ps SP q`): Ghostty keeps the cursor's shape on the screen and
its blink in mode 12, but treats `CSI 0 SP q` (the terminal's default) as a
steady block. Tessera's handler also records whether the last DECSCUSR was 0
(or none since a full reset), which snapshots carry.
`tessera_cursor_style(handle)` returns 0 while the pane's own cursor applies;
otherwise 8, plus the shape (0 block, 1 bar, 2 underline), plus 4 when mode 12
says it blinks. Mode 12 alone does not count, because xterm's terminfo
`cnorm` sends `CSI ? 12 l` and every ncurses program that exits would stop
the pane's blink.

Key and mouse flags: `tessera_modify_other_keys(handle)` is 1 while the
program has xterm's modifyOtherKeys at level 2 (`CSI > 4 ; 2 m`); the browser
then encodes every key with Ghostty's encoder and its modifyOtherKeys option.
`tessera_mouse_shift_capture(handle)` is 1 when the program asked for Shift
with the mouse (XTSHIFTESCAPE, `CSI > 1 s`). Both are in the terminal's
flags, which snapshots carry and a full reset clears.

Soft reset: the pinned parser ignored DECSTR (`CSI ! p`). It now calls the
handler's `softReset` when the handler has one (the same `@hasDecl` hook as
the OSC 133 command line), which does what xterm does: cursor visible, insert
and origin off, autowrap, cursor keys, keypad and keyboard lock back to their
defaults, margins the whole screen, ASCII character sets, attributes and
protection off, saved cursor forgotten. The screen and cursor position stay.

Upstream licenses are beside the WASM. Windows additionally embeds Microsoft's
MIT-licensed ConPTY 1.24.260710001 for amd64, arm64, and 386. Older inbox ConPTY
versions consume DCS instead of forwarding it. The redistributable is extracted
to a content-addressed directory under the user's cache and loaded by absolute
path. `internal/winconpty` contains the adapted Go wrapper and licenses.
`scripts/vendor-conpty.ps1` verifies the pinned NuGet archive and refreshes these
assets. Windows release binaries include the assets; no separate installation
is required.

## Protocol and restoration

Protocol 2 attachment metadata includes the protocol, core hash, shell epoch,
event sequence, raw byte offset, canonical geometry, snapshot length, and the
host's retained event-window budget (`retainedOutputBytes`).
An incompatible client is explicitly closed and must reload the matching build.

Binary frames start with a 21-byte header: kind (u8), sequence (little-endian
u64), raw output end offset (u64), and payload length (u32). Kinds are output
(1), geometry (2), live clipboard effect (3), snapshot chunk (4), and color
configuration (5), image settings (6), and clear images (7). Image settings carry
a little-endian u32 budget in MiB and a one-byte placeholder flag; clear images
has no payload. Geometry carries four u32s: columns, rows, cell pixel width,
and cell pixel height. Configuration carries one byte: dark (0) or light (1).

Snapshot export runs the same encoder twice while the terminal is held
exclusively. The first pass counts bytes, including page and image lengths,
without copying their payloads. The second writes to one buffer of the
measured length. This avoids growing a series of temporary buffers that
would leave the WebAssembly instance with a larger memory footprint.
The snapshot format remains TSS6.

Each snapshot transfer uses one private frame buffer for chunks of up to
64 KiB. The server reuses the buffer only after the synchronous WebSocket
write returns. Live events and replay data keep their own storage.

Output, accepted resizes, and configuration events share the session mutex and
sequence. The last accepted browser resize remains canonical. The host parses
PTY output while detached and is the sole writer of parser-generated terminal
replies. Browser keyboard, paste, and mouse input still go to the PTY normally.

For each text fragment, `tessera_host_write` parses the bytes and returns a
bit mask of pending effects. It checks the reply, clipboard, audio, file,
notification and command queues, plus the host's last observed bell, progress
and synchronized redraw counters. The host reads only the indicated effects
in their usual order. A command split across PTY reads is detected when the
parser dispatches it. The browser continues to use `ghostty_terminal_write`.

Each host core lazily reuses its WASM input and response scratch buffers. Normal
PTY reads use an 8 KiB input region. The first drain allocates a shared 4 KiB
response region. Input capacity doubles as needed up to 64 KiB; larger direct
writes allocate temporary input space and free it after the write. Every access
uses current module memory, and drained results are copied into owned Go bytes.
Closing the core frees both retained regions before releasing the terminal and
module. This removes per-read allocation/free calls while retaining at most
68 KiB of scratch space per used host core.

Each terminal keeps up to 4 MiB of ordered event frames for replay. Live
subscribers share those frames. Ghostty owns the scrollable screen history,
so the host needs no separate raw PTY history. Browser resumes send `catchUpReplay=1`
with their **applied** cursor and replay at most 64 KiB and 128 events. Both
limits include all event kinds; byte counts include headers and the sanitized
empty clipboard events actually sent. A missing, mismatched, evicted, or larger
gap uses a current snapshot. Older clients retain their existing replay policy.
Snapshot capture or replay selection and live
subscription happen under one lock. Snapshot data travels in chunks of at most
64 KiB, is imported completely, and is followed by queued events. Disconnects
discard unapplied events; partially received parser input already in the core
survives in the snapshot. Clipboard effects are live-only; replay substitutes
empty effect events, and snapshot import emits no replies or clipboard writes.

The browser also bounds **unapplied output bytes** per terminal. Settings →
Advanced → Performance → Terminal output backlog offers Auto (the attachment's
retained-event budget, normally 4 MiB) and 8/16/32 MiB overrides. Older hosts
that omit the budget use a 4 MiB Auto fallback. The preference lives in browser
storage, applies to open replicas immediately, and does not change the host's
history or image budgets. Snapshots and configuration events do not consume
the output backlog budget.

All browser terminal write queues share one coordinator. The active visible
terminal receives three complete events per visit; other ready panes receive
one. Each turn yields after 64 KiB of output or approximately 5 ms of work,
whichever is reached first, checking the limits between every event. A visit's
remaining quota survives yields so costly active events cannot starve siblings.
Focus changes promote the new active pane immediately. Fresh active output can
move ahead of queued builds once, then a background pane must progress before
another promotion. Idle active panes reserve no capacity, and hidden or
unselected panes receive no priority. Live replica
tasks pass their output-byte count to the scheduler; resize, configuration,
clipboard, image controls, and snapshot imports consume time without charging
the output-byte budget. Each pane retains its own FIFO and applied cursor.

The coordinator posts `MessageChannel` tasks to avoid nested `setTimeout(0)`
throttling during sustained output, with a timer fallback when unavailable.
Canceling a queue removes only that pane, and canceled posted messages cannot
run a replacement stream. Hiding, disconnect, recovery, and disposal release
pending work without stopping sibling terminals. Limits are cooperative between
atomic events: a large event or snapshot import can exceed a turn's budget,
then yields before another event. Parser failures cannot strand sibling queues.

Terminal painting uses a separate shared budget of approximately 6 ms per
animation frame, checked between complete terminal paints. The active visible
pane paints first, and completed panes rotate behind other ready panes. If an
active paint consumes the frame without background progress, the next frame
starts with a waiting background pane. Idle panes reserve no capacity.

Deferred redraw requests remain queued and paint the latest core state; no
intermediate screen copies accumulate. FPS deadlines advance only when a pane
actually paints, and typing still bypasses FPS caps and output coalescing.
Pausing or disposing a pane removes its pending paint and priority. A single
large paint can exceed the cooperative budget before the scheduler yields.
The single-ready-pane path needs no extra budget clock reads, and painting
failures leave sibling redraws scheduled.

On overflow the replica discards unapplied events, stops accepting that socket's
remaining messages, and leaves its applied cursor unchanged. It reconnects to
the same running shell without a resume cursor to request a fresh authoritative
snapshot. This also prevents replaying the same oversized backlog after the
user lowers the limit. The snapshot request survives disconnects and is cleared
only after a complete snapshot import; later events apply in order. Pending
output is released as it is applied or discarded. Recovery uses a separate
exponential backoff from 500 ms to 10 seconds, reset after 30 seconds without
an overflow, so successful socket opens cannot cause rapid repeated retries.
OSC 52 remains write-only with the existing 1 MiB encoded payload limit.

After parsing, the browser checks `tessera_browser_has_responses` before
draining local copies of query replies, clipboard writes, audio, file requests
and notifications. The host owns these effects. A separate check,
`tessera_browser_metadata_changes`, compares the last observed title, working
directory, pointer shape, colors, reverse video and cursor style against the
core. The browser reads only changed fields in the usual callback order.
Initial synchronization and snapshot restoration still refresh state.

Clipboard draining reuses a lazily allocated 4 KiB
WASM scratch region per terminal. The module owns its pointer, which remains
valid through terminal resets, snapshot handle replacement, and memory growth.
Disposal releases the scratch region before native terminal cleanup; no typed
memory view is retained across writes.

Minimized panes, fully covered panes, and hidden documents suspend browser
parsing as well as painting. A visibility transition synchronously discards
pending events and partial snapshot buffers without advancing the applied
cursor, then ignores incoming attachment and output messages. The WebSocket
stays open for shell-exit and failure close frames; the host continues parsing
and retaining terminal state. A `pause-output` control message drops that
attachment's queued output and stops future enqueueing. Its acknowledgement,
`output-paused`, is serialized with socket writes; no output or timing frames
follow it. Frames already in flight are discarded by the hidden replica.
Other attached clients keep receiving output and live clipboard effects.
Initially hidden connections request `outputPaused=1`, skip snapshot/replay
construction and transfer, and retain only lifecycle delivery.

Revealing a pane replaces that socket and supplies its fully applied cursor.
The host resumes unchanged state without replacing the view, replays a small
missing suffix, or sends a fresh snapshot for larger gaps and invalid cursors.
Replay includes geometry, color, and image controls even when the output byte
offset is unchanged. Dropped queued or in-flight events remain eligible for
replay because they never advanced the applied cursor. The browser requests
bounded replay on every resume, including connection retries after a partially
applied replay. It also sends `snapshotIfChanged=1` on visibility resumes so
the preceding host build keeps its snapshot-on-change fallback.

Snapshot selection marks the replica as requiring a fresh snapshot until the
import completes. Hiding or disconnecting while chunks are incomplete, or
after receiving them but before the queued import, keeps that requirement.
Backlog recovery also omits the resume cursor to force a fresh snapshot. A
snapshot imports before subsequent live events; replays apply in order under
the shared parsing budget. Live-only clipboard effects from the hidden interval
are not replayed. Idle panes preserve selection and scroll position. Changed
terminals follow their normal output and scrolling behavior. Old socket callbacks
cannot change the replacement
replica or close its pane. Network retries and wake recovery skip hidden panes;
visibility resumes recoverable connections while permanent exit and core
compatibility failures remain settled.

Snapshots use the `TSS6` schema and require the exact matching core hash. They
include both screens, retained history, cells and image attachments, styles,
palettes, cursor/saved cursor, modes, tab stops, UTF-8/escape/Sixel continuation,
and incomplete OSC input, image settings, discarded-image markers, and the last
nonempty application window title. OSC 0/2 titles are validated as UTF-8 by the
shared parser and retained up to 4096 bytes; empty and oversized requests leave
the retained title unchanged. OSC 1 does not change the window title. The browser
reads title revisions after writes and snapshot imports and emits the existing
`onTitleChange` event for the pane UI, including repeated application requests
that can replace a manual rename. Title editing suppresses automatic pane
updates while the editor is open; repeated identical displayed titles do not
trigger saves. A full terminal reset clears the core's retained title.
Pointer-bearing structures are reconstructed; page
payloads use native relative offsets, not addresses. Snapshot buffers are
released after transfer/copy. Closing the managed shell releases its module.

A fresh browser can restore images even after their original bytes leave the
replay window. The guarantee covers the running shell's retained screen and
history. It does not cover server restarts, evicted images, or unlimited history.

## Kitty graphics

Ghostty's Kitty graphics implementation (`src/terminal/kitty`) is in the
pinned source but compiled only when `terminal_options.kitty_graphics` is set,
which Ghostty's build ties to Oniguruma, off for lib-vt; the graphics code
doesn't use it. `scripts/patch-terminal-core.mjs` turns it on and:

- gives the module wuffs for PNG, built from the pinned upstream
  `wuffs-v0.4.c` and Ghostty's `pkg/wuffs` wrapper without libc
  (`internal/terminalcore/source/wuffs_libc`: declarations for the mem*
  functions compiler-rt provides, and `strcmp` and an always-failing `calloc`,
  which Ghostty's wrapper never needs). The core still imports only
  `env.log`;
- passes APC strings to it as Ghostty's app does, writing its responses to
  the program, and keeps each screen's storage at the image memory setting;
- refuses the file, temporary-file and shared-memory media (`EINVAL`);
- orders images by a transmission counter where Ghostty reads the clock.

`tessera_kitty_placements(handle, viewport, out, capacity)` lists what the
browser draws for a viewport `viewport` rows back: every placement and each
Unicode placeholder placement (at z -1, as Ghostty's renderer does), 13
`i32` each (image id, generation, column, viewport row, z, width and height
in host-cell pixels, x and y offset, source rectangle). The browser draws
them in Ghostty's three layers: z < -1073741824 under cell backgrounds and
other z < 0 between backgrounds and text, both while each row is painted
(`renderLine` in `web/terminal-sixel-renderer.mjs` and the plain renderer),
and z >= 0 over text. `tessera_kitty_image(handle, id, out)` writes width,
height, bytes per pixel (1-4) and generation and returns the pixels.
**Clear terminal images** clears Kitty images too.

Snapshots (`TSS6`) carry each screen's images, placements (pins as screen
points) and an image still arriving in chunks (`storage.loading`). The
handler also keeps the raw bytes of the APC string being received, up to
4 MiB; a snapshot taken inside one restores the parser inside it, so the
bytes are replayed and the image finishes when the rest arrives. Upstream's
APC handler treats bytes arriving with no string started as `unreachable`.
A longer string is ignored to its end instead of printed.

## Compatibility and resource limits

Initial and growing terminal pages explicitly clear their backing memory before
initialization, including pooled pages. The WASM allocator can recycle memory
from closed terminals and other allocations; a fresh allocation does not imply
blank cells. The lifecycle regression reuses one WASM instance across terminals
before checking new blank cells, images, Unicode/graphemes, and snapshots.

The terminal context menu offers 16, 32, or 64 MiB image budgets (64 MiB by
default), a **Show discarded image markers** toggle (on by default), and
**Clear terminal images**. These controls apply to the running shell and all
attached browsers, survive reconnects and terminal resets, and do not persist
across server restarts. Lowering the budget immediately discards oldest decoded
images. Raising it does not recover discarded pixels. Markers retain cell
placement and obey normal erasure and scrolling; attachment limits can remove
them. Clearing images removes images and markers from both screens and history
without changing text or cursor position, and safely discards an image currently
being received. The next image can display normally.

The decoder supports RGB/HLS definitions, repetition, raster dimensions,
transparent backgrounds, cancellation, fragmented DCS, and DECSDM scrolling.
Placement follows VT340-style first-column/last-image-row cursor behavior, with
square logical pixels. Historical palette animation and non-square pixel aspect
emulation are intentionally excluded. The practical reference is the
[xterm image addon](https://github.com/xtermjs/xterm.js/tree/master/addons/addon-image).

Images attach to native cells, so overwrite, erase, insertion/deletion, scroll
regions, reflow, and alternate screens move or remove their fragments with the
text. Font metric changes scale existing cell attachments; device pixel ratio
affects canvas resolution. Browser bitmaps are created when their visible
fragments need painting, cached once, and released on eviction, replacement,
reset, and disposal. Offscreen retained images do not allocate browser bitmaps
until revealed. Cursor and scrollbar paint after
images; selection remains visible over selected fragments.

Browser canvas context loss leaves native terminal state intact. The adapter
keeps accepting output while drawing is unavailable and defers paint
acknowledgement. Restoration resets the drawing state and DPR transform,
invalidates derived image bitmaps, and requests a full repaint; later frames
return to dirty-row painting. Both renderers use this recovery. The browser's
normal canvas allocation policy is preserved. See the
[graphics investigation](terminal-graphics-reliability-2026-10-05.md) for real
GPU-process restart controls and the remaining Chrome graphics limitations.
Open limitations and recovery/reporting guidance are tracked in
[Known issues](known-issues.md); the
[follow-up isolation](terminal-graphics-isolation-2026-10-05.md) distinguishes
the original offscreen pixel damage from readback rounding and profiled stalls.

Writes beginning without retained images use the ordinary parser. Writes with
images specialize the handler to track attachment mutations, transferring the
same UTF-8 and escape-parser state back afterward, including on failure. This
keeps per-character image checks out of ordinary output without parsing VT twice.
New placement in an ordinary write always requests its final cleanup.

Image cleanup tracks row and page membership and whether terminal actions can
change attachments. ASCII status writes on image-free rows skip collection;
wrap, insertion, structural changes, and Unicode writes conservatively request
it. Rendering dirty flags do not govern cleanup. Placement and copies
mark destination pages; reflow conservatively marks its pages for one cleanup
pass. Membership is a derived cache rebuilt during snapshot import and does
not change the snapshot schema. Erasure and history eviction still reclaim
unreferenced image pixels and fragments at the end of the write.

Small live-viewport paints read only their needed native rows through
`tessera_sixel_viewport_row`, using the pinned Ghostty cell decoder. Each row
cache contains owned JavaScript cells, so history reads and native memory growth
cannot invalidate it. Forced paints, history/scrollbar paints, and eight or more
dirty rows retain a single bulk viewport read. The cache lasts one paint.

The web build marks the pinned canvas renderer's six read-only row reads
in `scripts/ghostty-web-paint-rows.mjs`. While painting the live screen,
the renderer can read cells directly from that paint's sparse row cache
or decoded viewport. It must neither change the cells nor retain them after
the paint. Other callers still receive independent copies. Scrolling also
keeps copies because the scroll cache can retain its bottom row across frames.

On consecutive incremental paints with at least eight dirty rows, the
Experimental renderer can leave identical plain-text rows on the canvas.
It compares each ASCII character and both RGB colors exactly. The previous
cursor row is always repainted when requested. Complex glyphs stop reuse for
the rest of that frame and invalidate the comparison for the next one.
Full repaints, scrolling, selection, hover, search highlights and graphics
use the normal painting path.

This comparison stores eight bytes per cell plus one validity byte per row,
up to 32,768 cells per pane. An 80×24 terminal uses about 15 KiB. Larger
grids beyond the limit bypass the comparison. Pausing, resizing or disposing
the terminal releases the stored comparison.

- At most 16,000,000 pixels per image and 32 MiB encoded DCS payload.
- At most 64 MiB of decoded image storage, including construction and growth
  copies. Oldest images are evicted deterministically before allocating.
- At most 262,142 cell fragments; oldest images are also evicted for attachment
  capacity. An image that cannot fit is discarded as a whole.
- Painting is bounded to 1,048,576 pixels per repeat/data command and 64 million
  painted pixels per sequence. Excessive repainting is rejected, and remaining
  bytes are consumed through termination without leaking text.
- The default history is 10,000 lines, additionally bounded by Ghostty's
  64 MiB page budget for unusually wide or heavily styled histories.
- Snapshots are capped at 192 MiB; host WASM address space is capped at 512 MiB
  including parser, pages, render state, allocator overhead, and snapshot copies.

`scripts/benchmark-terminal-core.mjs` compares ordinary text decoding against
the original npm artifact and measures tiny writes with one retained image at
different history sizes. Use `--retained-images-only` for just those cases and
`--compare=<wasm path>` to compare a saved core in the same process; each
Tessera core also reports Unicode text with colour changes, which follows the
size-optimised build's inlining of style lookups and SGR parsing. The patch
script forces those inline (`@call(.always_inline, ...)`) because Kitty
graphics' code otherwise moved them out of line, costing about 5% there.
`BenchmarkCoreTextOutput` and `BenchmarkCoreSmallWritesWithRetainedImage`
measure the Go runtime.
