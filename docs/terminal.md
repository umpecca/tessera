# Terminal panes

Terminal panes run a persistent shell on the Tessera host: ConPTY on Windows, a Unix PTY on macOS and Linux. Sessions keep bounded scrollback while the server runs, and restore their text and images when a browser reconnects.

## Phone interaction modes

Phone terminals start in **Interaction** mode, with the existing keyboard and
compose controls. Tap **Interact** to switch to **Scroll** mode: the entire
input bar disappears, and Back, the mode toggle, View and terminal actions move
to the top header.

In Scroll mode, drag with **one finger** to scroll local terminal history (or
the text-reading view), without sending input to the running program. Drag with
**two fingers** to send application mouse-wheel events. Two-finger scrolling
only acts when the program enables mouse tracking; it never falls back to arrow
keys or local history. Lifting one finger after a two-finger gesture does not
start local scrolling until both fingers have lifted.

Tap **Scroll** to return to Interaction mode. Switching preserves the compose
draft and scroll position, dismisses the keyboard without reopening it on
return, and does not resize the shared shell. The browser remembers its mode
choice. Desktop and Interaction-mode touch behavior are unchanged.

## Features

Terminal panes support Sixel images and the Kitty graphics protocol, and
restore retained text and images from the running host when a browser
reconnects. Kitty images work with tools such as `kitten icat`, yazi and
Neovim image plugins: raw, zlib-compressed and PNG data, sent in chunks or
whole, placed and deleted by id, scaled to cells, and in Unicode placeholder
cells. Images go in front of the text or behind it, as the program asks
(a negative z-index puts one behind the text, and below -1073741824 behind
the cells' background colours too), and a selection shows over them.
Animations aren't shown yet. Programs can't send images by file name or
shared memory. Right-click a terminal to choose an
image-memory budget, toggle discarded-image markers, or clear images while
keeping text. See [terminal core documentation](terminal-core.md)
for the pinned source build, protocol, resource limits, and restoration guarantees.

Right-click a terminal or its window menu and choose **Terminal colors** to use
**Dark**, **Light**, or **Use default** for that pane. The choice is saved with
the session. **Use default** follows the user's Terminal colors setting;
explicit choices remain independent when that default changes. Changing colors
keeps the running shell and restores its retained output.

Terminal wheel and trackpad scrolling moves smoothly at every Terminal wheel
speed in Settings. Rapid gestures retain their distance and direction changes
respond promptly. Scrolling into history keeps that view while output arrives;
typing resumes following live output. System reduced-motion preferences disable
the scroll animation.

Smooth text-only history scrolling reuses a bounded backing viewport when cell
edges align to physical pixels. Ordinary row crossings repaint boundary bands;
multi-codepoint graphemes keep same-row reuse but repaint at crossings. The
bottom clip-edge row is painted directly to preserve font rasterization. Images,
selection, search/hover decorations and unsupported grids use the existing full
renderer. Each backing is at most 32 MiB and is released when hidden, disposed,
or leaving the eligible path. Output and display changes invalidate cached pixels.
See the [combined terminal/RDP acceptance checklist](performance-acceptance.md)
for hands-on validation.

Terminal windows follow application titles sent with OSC 0 or OSC 2. The title
appears in the window tab and window lists and recovers when a terminal view
reconnects. Apps that do not send titles keep the current name. Manual renaming
remains available; the next application title can replace it. Title updates
pause while that window's title editor is open. Empty titles are ignored.
Programs can save the title and restore it later (`CSI 22 ; 0 t` and
`CSI 23 ; 0 t`, as Vim does with `set title`); when that restores no title,
or `reset` clears it, the window gets back the name it had before programs
titled it, if this page saw that name.

A progress report (OSC 9;4, `ESC ] 9 ; 4 ; state ; percent BEL`) shows as a
thin bar along the window's title bar: state 1 with a percentage, 2 error
(red), 3 busy without a percentage (a moving segment), 4 paused (amber), 0 to
remove it. It updates while the window is minimized or covered, and goes 15
seconds after the last report, as in Ghostty.

A terminal's working directory follows its shell when the shell reports it
with OSC 7 (`file://host/path`). The pane's directory field shows it, new
terminals opened from that pane start there, and a shell restarted after the
host restarts starts there; a directory that no longer exists falls back to
the host default. Only reports naming the Tessera host (or `localhost`) count,
so a shell inside `ssh` does not move the pane to a path on another machine.
Tessera's shell integration (below) has zsh and bash report it; other shells
need to send it themselves.

**Find in a terminal's scrollback** with `Cmd+F` (`Ctrl+Shift+F` off an Apple
keyboard, so `Ctrl+F` still reaches the shell), **Find…** in the terminal's
context menu, or **Find in Terminal** in the command palette. A bar opens in
the window's top-right corner and searches as you type, ignoring case for
ASCII letters and finding text that wraps across rows; a one-line selection
becomes the text to find. Matches are highlighted yellow and the selected one
orange. The newest is selected first; `Enter` (or `Cmd+G`, `F3`) moves to the
next older one and `Shift+Enter` (`Cmd+Shift+G`, `Shift+F3`) to the next
newer, scrolling it into view, and the count reads "3 of 12" from the oldest.
Output that arrives while the bar is open is searched too, and the selected
match stays put. A full-screen program's screen (Vim, less) is searched while
it shows. `Tab` and `Shift+Tab` cycle through the search field and enabled
buttons. Press `Escape` from any of them to resume typing in the terminal.

Shells that mark their prompts with OSC 133 get two more things. At the shell,
`Cmd+Up` and `Cmd+Down` (`Ctrl+Shift+Page Up`/`Page Down` off an Apple
keyboard) scroll the previous or next prompt to the top of the pane; in a
full-screen program they are its Page Up and Page Down. **Copy Command Output** in the
terminal's context menu selects and copies what the command under the pointer
printed, and **Copy Last Command Output** in the command palette does the same
for the latest command.

**Shell integration.** Tessera starts zsh, and bash 4.4 or later, set up to
send these prompt marks and the OSC 7 directory reports, so the features above
and command finished notices (below) work without editing any startup file.
zsh starts with `ZDOTDIR` pointing at a Tessera `.zshenv`, which puts
`ZDOTDIR` back, reads yours, and adds the hooks, so the rest of startup and
any zsh you start later use your own files as usual; bash starts with
`--rcfile` pointing at a file that reads `~/.bashrc` first. The scripts are
written to Tessera's folder in your user cache folder. A command started with
a space, when the shell keeps such commands out of history, isn't named in
notices. Turn it off with **Settings → Terminal → Shell integration**
(new terminals), or set `TESSERA_SHELL_INTEGRATION=0` in your shell's
startup file. If you added the hooks from earlier Tessera versions to
`~/.zshrc`, they are no longer needed, though leaving them does no harm.
Other shells (fish, the macOS `/bin/bash` 3.2) start as before, and can send
the marks themselves.

Underlines can be double (`ESC [ 21 m` or `ESC [ 4:2 m`), curly (`4:3`),
dotted (`4:4`) or dashed (`4:5`), and have their own colour (`ESC [ 58 m`,
as `58:2::r:g:b` or `58:5:n`; `59` goes back to the text colour). Neovim uses
red curly underlines for errors and spelling, and some prompts and editors
use the others. Overlined text (`ESC [ 53 m`, `55` to stop) has a line along
the top of each cell, as in Ghostty. Blinking text (`ESC [ 5 m`) blinks, as in
xterm (Ghostty's app keeps it steady); it stays steady with **Settings →
Terminal → Blinking cursor** off, in Older Mac mode, or when the system asks
for reduced motion. The text blink timer pauses when the terminal is
minimized, fully covered, or in a hidden tab. It restarts after the terminal
is visible again if the screen still contains blinking text.

Programs can recolour a terminal while it runs, as base16-shell, vim and fzf
themes do: OSC 4 sets entries of the 256-colour palette and OSC 104 resets
them; OSC 10, 11 and 12 set the default foreground, background and cursor,
and OSC 17 and 19 the selection's background and text; OSC 110–119 reset
those. A `?` in place of a colour asks for the current one, answered in
xterm's `rgb:rrrr/gggg/bbbb` form. Colours a program sets stay through
reconnects and switching the pane between light and dark; a reset, OSC 110
and the like, or `reset` give back the pane's own.

Reverse video (`CSI ? 5 h`) swaps the screen's text and background colours,
with the cursor and selection following, until `CSI ? 5 l`. Visual bells use
it to flash the screen, such as vim's `visualbell` and readline's
`bell-style visible`.

With ordinary key encoding, Shift keys send what Ghostty sends: Shift+Tab is
backtab (`CSI Z`), and Shift with Home, End, Insert, Delete, Page Up, Page
Down or F1–F12 sends xterm's Shift sequences (such as `CSI 1 ; 2 H` and
`CSI 5 ; 2 ~`), so shell completion can step back and editors can select with
Shift+Home and Shift+End. Shift+F3 is `CSI 13 ; 2 ~`, as in Ghostty and kitty,
because xterm's form reads as a cursor position report. Shift+Enter and
Shift+Escape are `CSI 27 ; 2 ; 13 ~` and `CSI 27 ; 2 ; 27 ~`, so programs can
tell them from Enter and Escape; Shift+Backspace stays Backspace.

Programs that turn on xterm's modifyOtherKeys (`CSI > 4 ; 2 m`), as vim 9,
Emacs and tmux can, get keys encoded the way Ghostty encodes them in that mode,
so combinations such as Alt+Enter or Ctrl+Shift with a letter arrive as
`CSI 27 ; modifiers ; key ~` instead of their plain forms, until the program
turns it off (`CSI > 4 m`).

Soft reset (`CSI ! p`, sent by `tput init` and `tset`) turns insert and origin
mode off, shows the cursor, puts autowrap, cursor keys and the keypad back to
their defaults, makes the margins the whole screen, and resets the character
sets, text attributes and saved cursor, leaving the screen and the cursor
where they are.

Programs that turn on the Kitty keyboard protocol (`CSI > flags u`), such as
Neovim, Helix and fish, get keys that ordinary encoding can't
tell apart: Escape from Alt+key, Tab from Ctrl+I, Enter and Backspace with
Shift or Ctrl, and, if they ask, key releases and repeats. Tessera answers
the protocol's query (`CSI ? u`) and encodes keys with Ghostty's encoder while
it is on, and as before once the program turns it off. On an Apple keyboard,
Command still never reaches the program, except that Command+Left and
Command+Right are Home and End (and, in a full-screen program, Command+Up and
Command+Down are Page Up and Page Down), and Option is Alt, as without the
protocol.
Tessera's own shortcuts (window switching, the palette, copy and paste, prompt
jumps) keep their keys.

Programs can ask which modes are on (DECRQM, `CSI ? mode $ p`) and which
terminal this is (XTVERSION, `CSI > q`, answered `Tessera` and the version).
Device attributes are answered too: primary (`CSI c`), secondary (`CSI > c`,
answered `CSI > 1 ; 10 ; 0 c` as Ghostty does) and tertiary (`CSI = c`), as
are the cursor position (`CSI 6 n`, and `CSI ? 6 n` with xterm's page) and the
size reports `CSI 14 t`, `16 t`, `18 t` and `19 t`. The window title report
(`CSI 21 t`) is not answered, as a program could otherwise type a title back
into the shell.
Mouse reports come in the format the program turned on: SGR (mode 1006),
SGR-Pixels (1016), urxvt (1015), UTF-8 (1005), or the original X10 bytes when
it turned on none, as ncurses programs with `TERM=xterm-256color` often do.
X10 cannot describe cells past column or row 223, so clicks there are not
sent. A program that turns on only the oldest tracking mode (9) gets button
presses alone, without releases, drags, the wheel or modifier keys. In a
full-screen program that isn't tracking the mouse, the wheel and two-finger
scrolling send Up and Down arrows, unless the program turns that off
(`CSI ? 1007 l`). The arrows take the form the real arrow keys send, so a
program in application cursor-key mode (`CSI ? 1 h`) gets `ESC O A` and
`ESC O B`.
Programs can also ask for terminfo capabilities directly (XTGETTCAP,
`DCS + q`), as Neovim does to find true colour and OSC 52 copying; the
answers are Ghostty's, with the name (`TN`) being the configured `TERM`. Settings queries (DECRQSS,
`DCS $ q`) report the current colours and attributes, cursor style and
margins. Programs that enable in-band size reports (mode 2048) are told the
pane's size in cells and pixels (`CSI 48 ; rows ; cols ; height ; width t`)
when they turn it on and after each resize. A program that also sets SGR-Pixels
(mode 1016), as Textual does, gets mouse reports in those pixels instead of
cells, still one report per cell while dragging or hovering.

Programs that bracket a redraw with synchronized output (mode 2026), as
Neovim and tmux can, have it shown whole: the browser doesn't paint
while the mode is on, however the redraw is split on its way over the
network, and paints once the program ends it. As in Ghostty, a redraw the
program never ends (if it crashes mid-redraw, say) is ended after a second,
and a resize ends it.

Programs that follow light and dark themes can ask which the pane uses
(`CSI ? 996 n`) and, with mode 2031 on, are told when it changes, which
recent Neovim uses to set its background. Programs that enable focus reports
(mode 1004), as Vim, Neovim and tmux can (for example to reload changed
files), are told when the pane gains and loses focus: it is focused while it is the
active window and the page has the keyboard, in any browser showing it.

A terminal's bell (BEL), and notifications programs send with OSC 9 (`ESC ]
9 ; text BEL`) or OSC 777 (`ESC ] 777 ; notify ; title ; text BEL`), mark a
window you aren't looking at with a dot on its icon and `[bell]` or
`[notification]` in window lists until you show it; this works whether or
not the window's output is paused. Notifications also appear in the page's
corner, and clicking one opens the window. **Settings → Terminal → System
notifications** can show alerts while the page is still running, where the
browser allows it. To receive alerts with the page suspended or closed, use
[Background notifications](#background-notifications). A notification sent
while no browser was connected is shown on the next one to connect. Bells in
the window you are using do nothing.

A command that runs for 5 seconds or more and finishes in a window you aren't
looking at gets a notice too, as in Ghostty: "`make all` · Failed with exit
status 2 after 4 min 12 s", with `[finished]` or `[failed]` in window lists.
It needs the shell's prompt marks, which shell integration provides; turn it
off with **Settings → Terminal → Command finished notices**. System
notifications include these.

Programs can set the mouse pointer's shape over the terminal with OSC 22, by
CSS cursor name (`pointer`, `crosshair`, `grab`, ...) or X cursor name
(`hand`, `xterm`, ...). A link under the pointer still shows the hand; a full
reset (`reset`) puts back the text pointer.

Programs can set the text cursor's shape and blink with `CSI Ps SP q`, as
Neovim does for its bar cursor in insert mode: 1 and 2 are a block, 3 and 4 an
underline, 5 and 6 a bar, odd numbers blinking. `CSI 0 SP q` and `reset` give
back the pane's own block, blinking unless **Settings → Terminal → Blinking
cursor** is off (saved in this browser, on by default, as Ghostty's
`cursor-style-blink`) or Older Mac mode is on. A program can stop the cursor
blinking but not start it when blinking is off for the pane. Turning blink off with
`CSI ? 12 l` alone, as ncurses programs do when they exit, leaves the pane's
cursor as it is.

Terminal apps can also send short WAV/MP3 clips directly to enabled browsers,
or stream files/stdin incrementally as Opus using FFmpeg, with selectable
bitrate and buffering. Both mix with local per-terminal mute. See [terminal audio](terminal-audio.md)
for the private escape-sequence protocol. The audio and file CLI programs are
maintained and released in an independent repository.

## Background notifications

1. Open Tessera over [trusted HTTPS](remote-access.md#local-https-for-ipados)
   and sign in. On [iPadOS 16.4 or later](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/),
   launch the app from the Home Screen. A certificate warning can prevent the
   notification worker from registering.
2. In **Settings → Terminal**, find **Background notifications**, tap
   **Turn on** and allow notifications. This replaces page-only system alerts
   on this device. If permission is blocked, change it in system settings.
3. Under **Device status**, tap **Send Test Notification**. The first
   confirmation means the push service accepted the request. **Test received
   on this device** means the browser reported showing it. Check your Lock
   Screen or Notification Center to see how the alert appeared. Wait ten
   seconds between tests.
4. To check an actual command, leave **Shell integration** and **Command
   finished notices** on, open a new bash or zsh terminal, run `sleep 15`,
   and switch to another app before it finishes. Leave that terminal
   unfocused on other devices too.

**Command finished notices** covers commands lasting at least five seconds.
**Terminal application alerts** controls background alerts from programs
using OSC 9 or OSC 777. **Home Screen badges** marks the app icon on supported
devices and clears it when you return. Test alerts bypass the two event
filters and respect the badge setting.

Tap a notification to return to the terminal. Expand **Last notification**
to review up to ten recent alerts and open a terminal from the list. The
browser keeps generic messages, timestamps and routing identifiers in local
site storage for the current sign-in. Clearing site data removes this history.
If storage is unavailable, notifications can still appear.

**Turn off** under **Background notifications** disables delivery to this
device. Subscriptions are tied to the current sign-in and selected user.
After signing out or an expired sign-in, turn alerts on again if desired.

The server sends an encrypted event with user, session and pane identifiers
and a generic status. It omits command lines, terminal output and program
messages. Delivery uses outbound HTTPS to the browser's push service
(`web.push.apple.com`, `fcm.googleapis.com` or
`updates.push.services.mozilla.com`). No inbound public port is needed.
Keep the server running and reconnect to your private network to open a pane.
Delivery is best effort. The server can drop queued alerts under load, and
undelivered messages expire at the push service after five minutes.

### Codex CLI alerts

Enable **Terminal application alerts** in Tessera. To have Codex CLI send
OSC 9 for completed turns and approval requests, merge these settings into
the existing `[tui]` section in `~/.codex/config.toml` on the host. Add the
section if it does not exist. Restart Codex CLI after editing.

```toml
[tui]
notifications = ["agent-turn-complete", "approval-requested"]
notification_method = "osc9"
```

Keep the terminal unfocused when testing. Both events use the same private
“A terminal needs your attention” preview. Tessera does not inspect the
prompt or response to identify Codex. See the
[Codex notification events](https://learn.chatgpt.com/docs/config-file/config-advanced)
and [TUI settings](https://learn.chatgpt.com/docs/config-file/config-reference).

## Copy, paste and links

Copy selected terminal text with `Cmd+C` on macOS or `Ctrl+Shift+C` elsewhere.
Paste with the platform's own paste key — `Cmd+V` on macOS, `Ctrl+V` elsewhere —
or with `Ctrl+Shift+V` or `Shift+Insert`. Unmodified `Ctrl+C` continues to send
an interrupt to the terminal process.

These are the terminal's own clipboard, not the running program's. A full-screen
program keeps its own selection and its own copy and paste keys — `^C` and `^V`
in Fresh, for instance — and those keys reach it: on macOS `Ctrl+V` arrives as
`^V` rather than being taken for a paste, since `Command` is the paste key
there. `Command` with a letter is a menu accelerator and is not sent to the
terminal at all, so `Cmd+S` in a full-screen editor does nothing instead of
typing an `s`.

On macOS and iPadOS, `Cmd+Left` and `Cmd+Right` send Home and End, for
keyboards without those keys such as the iPad Magic Keyboard, where
`Globe+Left` and `Globe+Right` do the same. In a full-screen program (vim,
less, htop), `Cmd+Up` and `Cmd+Down` send Page Up and Page Down; at the shell
they jump between prompts. bash handles
them as it is. zsh only does if they are bound; add this to `~/.zshrc` if
Home and End do nothing at the prompt:

```zsh
bindkey '^[[H' beginning-of-line '^[[F' end-of-line
```

A mouse-aware program owns unmodified dragging, so dragging inside one moves
that program's cursor rather than selecting terminal text. Hold `Shift` while
dragging to select on the terminal's own layer, then copy as usual. `Cmd`-drag
also works on macOS; `Ctrl`-drag works on other platforms. A program that asks
for Shift with the mouse (`CSI > 1 s`) gets Shift-clicks instead; `Cmd`-drag
and `Ctrl`-drag still select there. A copy that finds
nothing selected reports "Nothing to copy" in the workspace status rather than
doing nothing silently.

While text is selected, `Shift` with an arrow, Page Up, Page Down, Home or End
extends the selection from the end you dragged to, as in Ghostty: Left and
Right go to the previous or next character, skipping blanks; Up and Down a
line (Down skips blank lines); Page Up and Page Down a screen; Home to the
start of the scrollback; End to the end of the last line of text. The view
follows. Without a selection these keys go to the program as usual. Typing
into the terminal clears the selection, so a forgotten one doesn't keep those
keys from the program; turn that off with **Settings → Terminal → Clear
selection when typing**.

Open terminal hyperlinks with `Cmd`-click on macOS or `Ctrl`-click elsewhere.
This covers both addresses in the text and OSC 8 hyperlinks (`ls --hyperlink`,
for example), but only `http` and `https` ones open. A link to `localhost`,
`127.0.0.1` or `0.0.0.0`, printed or OSC 8, opens in a Browser window, which
reaches the host's ports, rather than a new tab. `0.0.0.0`, which servers
listening on all interfaces print, opens as `127.0.0.1`. An address wrapped onto the next row opens
whole from either row. That includes a full-screen program breaking a long
address at the edge of the window or of a box it drew: when the next row
carries on inside the same box, looks like the rest of an address (or is a
word on its own), and does not start a new one, the two are opened as one.
A box border touching an address is not part of it. Hover over an OSC 8 link to see its address along the
bottom of the pane, since its text can say anything.
On macOS, `Ctrl`-click opens the terminal context menu and preserves selected
text for Copy. Interrupted selection drags stop when focus is lost or the
mouse is released, and selection changes redraw even while output is idle.

The platform paste key is handled by the browser's paste event, so it works
without clipboard permission and on insecure origins. Tessera takes that event
itself and pastes through the terminal, so an application that asked for
bracketed paste receives the text as one paste rather than as typing — which is
what lets a TUI editor undo a paste in a single step. `Ctrl+Shift+V` and
`Shift+Insert` read the clipboard directly instead, which some browsers refuse;
when that happens Tessera pastes its own last copy and says so in the workspace
status rather than pasting silently.

Pasting an image — a screenshot copied on an iPad, say — works too, with the
same paste key. A terminal can only carry text, and programs such as opencode
paste images by reading the host's clipboard when they receive `Ctrl+V`. So
Tessera sends the image to the server, which puts it on the clipboard of the
desktop session it runs in, then sends the program `Ctrl+V` (encoded with the
Kitty keyboard protocol when the program asked for it). The image never
touches the disk. A paste that has text as well pastes the text. The server
writes the macOS pasteboard or the Windows clipboard directly, and on Linux
uses `wl-copy` (Wayland) or `xclip` (X11). It needs Tessera running in your
logged-in desktop session, such as from the menu bar or tray app: a background
service, a process started over SSH, or a host with no display has no
clipboard for programs to read. Settings → Diagnostics → Enhanced copy/paste
says whether it is working, and why not when it isn't.

**Save Clipboard to File...** in the command palette saves what is on the
clipboard to a folder on the host: text as `clipboard.txt`, an image as
`clipboard.png`, each name editable. The browser's clipboard API offers only
text and images, so files copied in Finder or the Files app are added by
pressing the paste key inside the dialog, or by dropping them on it. Buttons
jump to Home, Temp (the host account's temporary folder), Current (the active
terminal's folder, as shell integration reports it) and the usual Desktop,
Documents and Downloads; the list below moves through folders. A name that
exists already is replaced only after you agree. **Delete Last Clipboard
Save...** then removes the files that save wrote, after asking. It deletes
only files Tessera saved this way and that are unchanged since, and the
server forgets them when it restarts.

A full-screen terminal program has no browser selection to copy, so it reaches
the clipboard with OSC 52 (`ESC ] 52 ; c ; <base64> BEL`). Tessera takes those
sequences out of the terminal stream and writes the text to the system
clipboard, which is what makes a copy inside an editor such as Fresh, Vim, or
Helix available to other applications on the machine running the browser. A
browser that refuses the write leaves the text on Tessera's own Paste and
reports "Clipboard blocked". Browsers allow the write only over HTTPS. The
iPad app writes the iPad clipboard over HTTP as well, but only for the
terminal you are looking at; a copy from a window that isn't in view goes to
Tessera's own Paste. OSC 52 clipboard *reads* are ignored and never
answered: replying would let any program running in a Terminal pane read the
operator's clipboard.

## Typing prediction

### Typing prediction

Over a slow connection, such as a VPN to a distant host, each typed character
normally appears only after a round trip to the server. **Settings → Terminal
→ Typing prediction** draws printable characters as soon as you type them,
in the manner of mosh. They look like ordinary text, since a quick echo
replaces them within a frame or two; they are lightly underlined only while
the echo time is above 80 ms, or after a wrong or slow guess until enough
later echoes come back quickly. **Auto** (the default) turns on when its
smoothed estimate rises above 12 ms and turns off below 10 ms. Between
those thresholds, Auto keeps its current state. If four consecutive
echoes cross the threshold in the same direction, Auto adjusts by the
fourth confirmation. A group of edits confirmed together counts once.
You can also choose **Always** or **Off**. The choice is saved in this browser.

Predictions never change the terminal's contents. After Enter, arrow keys, a
paste, or any wrong guess, nothing is predicted again until the server echoes
a character, so programs that do not echo, such as password prompts, never
show typed text. Backspace removes a character that is still only predicted,
and erases already-echoed text when the cursor is at the end of the line (not
mid-line, where the shell shifts the rest of the line). Only single-width
ASCII characters are predicted, and never past the end of the line. Settings
→ Diagnostics shows whether prediction is drawing, the smoothed echo
time and Auto's estimate when it differs after rounding.

## Appearance

### Terminal appearance

Use `Ctrl+Plus`/`Cmd+Plus` and `Ctrl+Minus`/`Cmd+Minus` to adjust the active
pane's text size. A brief indicator shows the size as a percentage of the
configured default; `Ctrl+0`/`Cmd+0` restores that default and shows 100%.

Tessera uses the locally bundled Departure Mono font by default. Choose
JetBrains Mono, Fira Code, IBM Plex Mono, Commit Mono, Hack, Cascadia Code,
Iosevka, Victor Mono, Inconsolata, Departure Mono, Spleen, IBM VGA 8x16,
DotMatrix Mono, Pixel Operator Mono, scientifica or Cozette under
**Settings → Fonts**; the per-user choice is persisted separately for phones
and desktops/iPads, and applies immediately throughout Tessera, including
terminals, window titles, menus, settings and phone controls in every theme.
Existing text sizes stay unchanged. Embedded websites and remote desktops keep
their own fonts. Tessera waits for
the regular and bold faces before creating a terminal so the canvas starts
with stable character-cell measurements. A bundled Noto Sans Symbols 2 face is
used only when the selected monospace font lacks a symbol, avoiding platform
fallback metrics that can overlap terminal cells in legacy Firefox/macOS.
DotMatrix Mono includes regular and bold faces and uses the standard width
without programming ligatures. Iosevka
uses its standard narrow design, not the Extended or Term variant. These additions
do not enable ligature shaping in the terminal's cell-by-cell canvas renderer.

Pixel fonts are sharpest at their native sizes and integer multiples.
For **IBM VGA 8x16**, start at 16px for an 8×16 cell. Tessera bundles
VileR’s [WebPlus edition](https://int10h.org/oldschool-pc-fonts/) for
extended Unicode coverage and uses browser-synthesized bold. Spleen
uses the 8×16 design (start at 16px); Pixel Operator Mono also targets 16px.
Departure Mono targets 11px. Cozette uses the browser-compatible vector face
of its 6×13 design; its appearance, like scientifica's, depends on size, browser
zoom and display density. Pixel Operator Mono and scientifica include real bold
faces; Spleen, Departure Mono and Cozette use synthesized bold. Cozette's upstream
bold face is wider than its regular face, so Tessera does not use it. Changing
the font does not change the pane's text size.

Under **Settings → Fonts**, **Interface** independently scales menus, window
titles, settings and phone controls (10–18px, default 14px). **Terminal default**
sets text size for new terminal panes (default 14px); **Current terminal**
changes only the selected terminal. Interface sizing does not change terminal text, the shared
shell's grid, embedded websites or remote desktops. Interface size is saved
per user, separately for phones and desktops/iPads.

Choose **Tight** (the default) or **Comfortable** under **Settings → Terminal →
Row spacing**. Tight fits the font's full height without extra padding;
Comfortable adds a pixel above and below each row. The choice saves per user
and immediately refits open terminals.

Choose **Dark** or **Light** under **Settings → Terminal → Colors**. Both modes
use the conventional xterm RGB values for indexed colors 0–15 and leave
256-color and 24-bit application output unmodified; only the neutral default
foreground, background, cursor, and selection colors change. Terminal colors
are independent of Tessera's workspace theme. ANSI defines the indexed color
roles but does not assign exact RGB values to them.

Solid Unicode block elements are drawn as pixel-aligned cell geometry instead
of font glyphs. This keeps fractional blocks and quadrant art joined without
the seams that browser font rasterization can introduce. Shade characters
remain font-rendered.

## Output backlog and painting

Under **Settings → Advanced → Performance**, **Terminal output backlog** limits
output waiting to be processed in each terminal. **Auto** follows the server's
retained-output window (normally 4 MiB); **8**, **16**, and **32 MiB** allow larger
bursts. The choice is saved in this browser and applies to open terminals
immediately. Exceeding the limit catches up from a fresh server snapshot while
the shell keeps running. This budget is separate from scrollback and images.

Minimized terminals, terminals fully covered by another window, and background
browser tabs stop processing output in the browser. Their shells keep running
on the server. Partially overlapping windows continue processing and painting
their terminal output; only complete coverage pauses a pane. Revealing a
terminal catches up through a small ordered replay,
or restores its latest screen and retained scrollback from a snapshot for a
larger gap, then resumes live output. Replay is capped at 64 KiB and 128 events.
Idle terminals keep their existing view. Hidden terminals pause server delivery
and retain their connections for shell-exit notices without keeping an output
backlog. Initially hidden panes start without transferring a snapshot. Frames
already in flight when a pane hides are discarded by the browser.

Visible terminals share a parsing turn of 64 KiB of output or roughly 5 ms
of work. The active terminal gets three complete events per visit and other
busy panes get one, keeping background builds moving while prioritizing the
terminal you are using. This leaves time for typing, scrolling, and window
controls during parallel builds. Complete stream events stay in order; an
individual event or snapshot import can exceed the time budget.

Painting also shares roughly 6 ms per animation frame. The active terminal
normally paints first, while other ready panes rotate across frames. If one
active paint uses the whole budget, a waiting background pane gets the first
slot next frame. Deferred panes keep their redraw requests and paint the latest
state. An individual terminal paint can exceed the budget.

Small paints read and decode only the native rows they need. Full paints read
and decode the live terminal viewport once, sharing it across the rows being
drawn. Later frames read fresh output; history rows
retain their separate reads. Idle and history-only paints skip the live read.

Each browser terminal also reuses a lazy WASM input buffer across output events,
reset, and snapshot restore. It grows up to 64 KiB; larger events use temporary
space. Closing the terminal releases the retained allocation.

Sixel and Kitty images allow ordinary text updates and cursor blinking to
repaint only changed rows, including while images remain visible; a Kitty
image that appears, moves or goes repaints the pane once. Image fragments are
composited only where text was repainted, preserving transparency, selection,
and cursor layering. When the last visible image disappears, one full redraw
clears its old pixels. Scrolling, resizing, image changes, visible scrollbar
updates retain full redraws. At fractional display scaling, cell backgrounds,
images, selection, cursors, and damage clips share rounded physical pixel edges,
and decoration strokes use whole-pixel thickness. This keeps partial paints
consistent with full redraws at 125%/150% and other fractional scales. Canvas
dimensions use the same rounding, including odd-sized terminal grids.

If the browser reports a canvas context loss, both terminal renderers keep
accepting output and repaint retained text and images when graphics recover.
This recovery preserves the running shell and works even if no fresh output
arrives after restoration. Intermittent graphics stalls and silent canvas
corruption remain [known issues](known-issues.md).

## Performance settings

Choose **Older Mac** under **Settings → Performance → Profile** to cap terminal
canvases at 1× device resolution, use a steady active cursor, disable terminal
smooth scrolling, and stop decorative status animations. On a 2× Retina
display, the terminal paints one quarter as many canvas pixels while preserving
the same rows, columns, font size, and terminal contents. The setting is stored
in that browser, applies immediately to its open terminals, and does not cap a
newer computer signed in as the same Tessera user. Choose **Standard** to
restore native display resolution and animation.

Open **Settings → Diagnostics** to see the clipboard APIs
available to the current page, Firefox extension connection, effective
terminal rendering scale, and Tessera server status. **Copy diagnostics**
creates a troubleshooting summary without workspace, session, host, or
clipboard contents.

Settings has a category sidebar on desktops/iPads and a **Category** picker on
narrow screens. **Fonts** holds the application family and text sizes;
**Appearance** holds themes and backgrounds. **Advanced** holds TERM, renderer
experiments and output/paint coalescing. Live diagnostic checks and rendering
measurements run only on the **Diagnostics** page and stop when you leave it.
The selected category is remembered until the page reloads; edits preserve the
current control and each category's scroll position. Tab and Shift+Tab stay within
visible Settings controls, Escape closes the dialog, and closing returns focus to
its invoking control or pane. Arrow keys and Home/End navigate sidebar categories.

New browsers use the **Standard** performance profile, **Experimental** terminal
renderer, **Paint coalescing On**, and **Server output coalescing Off**. These
preferences are saved in the current browser; existing selections take priority
over the defaults. The renderer and coalescing controls are under **Advanced**.

With **Paint coalescing On**, visible inactive terminals refresh streaming
output at up to 30 fps, even when windows are side by side. They continue
processing all output in order. When only these panes need a refresh,
the scheduler waits until the next paint is near before requesting a frame.
A shared timer ensures the last update appears even when output stops.
Selecting a terminal restores its usual
refresh rate. Typing, recovery and full redraws bypass this extra limit.
Fully covered panes still pause as described above.

**Experimental** accelerates ordinary text rows while retaining the established
drawing paths for complex characters, styling, selection, and links. **Stable**
uses the classic renderer. Both support Sixel images and canvas recovery;
changing renderers is not a confirmed workaround for Windows graphics stalls.

## Launch shortcuts

Open **Shortcuts...** from the workspace menu, **Manage shortcuts...** in Settings,
or `CS` in the command palette. Add, edit, duplicate, delete, or test a launcher.
Shortcuts save for the selected user across sessions; concurrent saves report a
conflict and retain your edits until you choose to reload.

For an Editor launcher, set **Name** to `Editor`, **Palette code** to `CE`, and
**Base command** to your installed terminal editor, such as `fresh` or `sati`.
Add a text input named File with an empty CLI switch to pass the filename as a
positional argument. Use `--file` or another switch only if your program supports
it. Text inputs can have defaults or be required; optional empty values omit both
the value and its switch. Boolean inputs append their switch when checked.
Inputs are appended in their configured order, with values quoted for the host's
terminal shell. The base command itself is shell syntax. Quote executable paths
with spaces, and prefix quoted executable paths with `&` in PowerShell.

Invoke `CE` then Enter in the palette. Launchers
with inputs show a compact invocation form; launchers without inputs run directly.
Each opens a new terminal titled Editor. A blank working directory uses the current
pane's directory, falling back to the host default; an explicit directory must be
an absolute host path. Restoring a workspace never reruns a shortcut. **Test
shortcut** runs your draft without saving it.

Up to 64 shortcuts and 32 inputs per shortcut are supported. Codes use two uppercase
letters and cannot conflict with built-in commands or other shortcuts. Arguments
support the host's PowerShell or sh/bash/zsh/ksh/fish shell; unsupported custom
shells can run shortcuts without text inputs. Shortcut definitions are local to
this Tessera database and are not included in workspace exports.

## File transfers

Terminal applications can use the [file transfer protocol](terminal-files.md)
on the Tessera host to upload files from an attached browser or download host
files. Batch downloads stream as ZIP; file bytes never enter terminal history.
The file CLI is maintained and released in an independent repository.
Browser selection/approval is required; remote SSH transfers and
directories are outside v1. Saved File Browser panes become terminals in their
existing directories. Text Editor and Worksheet panes are also retired: saved
text, tabs, file paths, and modes remain archived in workspace data, while their
panes become terminals. Moving or saving the workspace preserves these archives;
no saved text is executed. Edit files and keep notes using terminal applications.
The terminal working-directory picker remains available.
