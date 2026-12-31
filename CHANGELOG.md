# Changelog

## Unreleased

- Renamed **Create Session** to **New Session** in the web app. Both names still work in command palette searches.

- Closing Help, Sessions, Create or Destroy Session, or Set Window Title
  restores keyboard focus to the active pane. [Sessions](docs/workspace.md#keyboard-navigation-in-dialogs)
  accepts spaces in searches, keeps focus on row actions during arrow navigation
  and returns to the opening button on Escape or Cancel. Terminal Find now cycles
  through enabled controls with Tab and Shift+Tab and closes with Escape from any control.

- Signed-in HTTPS users can enable [Background notifications](docs/terminal.md#background-notifications)
  in **Settings → Terminal**. Get private alerts when long commands finish or
  programs request attention, even with the Home Screen app closed. Tap an
  alert to reopen its terminal. Use **Send Test Notification** to check
  delivery, choose which alerts and badges appear on each device, and review
  the ten most recent notifications. See [Codex CLI alerts](docs/terminal.md#codex-cli-alerts)
  for completion and approval notifications.

- Tab and Shift+Tab now move between fields and buttons in the active web
  dialog, including Create, Rename, and Destroy Session on iPad.

- The sign-in page and workspace now use a fresh icon URL so Safari can
  fetch the blue-purple Tessera icon when adding a Home Screen shortcut.

- The installed Home Screen web app now restores terminal focus if it drops
  shortly after switching back from another app.

- Apple Silicon Mac users can run `scripts/start-tessera-macos.sh` to enter
  their DNS hostname and password interactively.

- Self-updates now preserve CLI sign-in with `-password-stdin` without trying
  to read the password a second time.

- Automated iPad app builds are temporarily paused. Server releases can
  ship independently. [Local IPA builds](apple/README.md) remain available.

- Choose **DotMatrix Mono** under **Settings → Fonts → Application font**
  for a dot-matrix printer look across terminals and the interface.

- **IBM VGA 8x16** is available under **Settings → Fonts → Application font**.
  Try 16px for the original character grid.

- Choose **SGI IRIX** in Appearance settings for a blue gradient desktop,
  beveled controls and lavender active title bars.

- Connection Speed Test stops after 15 seconds without progress. You can
  copy completed measurements and retry immediately.

- Local HTTPS settings now flag missing or invalid port numbers before
  opening the enrollment tab or sending changes to the server.

- Both sign-in forms warn when Caps Lock is on while you type a password.

- Tab and Shift+Tab move between sign-in fields with a hardware keyboard,
  including when signing back in to an open workspace.

- Tessera now serves the blue-purple T at Safari’s Home Screen icon paths
  over HTTP and HTTPS, including before sign-in.

- Browser panes can open HTML files on the Tessera host by absolute path or
  file URL, including Windows drive paths and relative web assets. Use Reload
  after editing the file.

- The iPad app now asks WebKit to hide the onscreen keyboard controls during
  hardware keyboard input in terminals to prevent the workspace shifting up.
  Update both the app and server.

- Session List and Window List keep the current entry highlighted when you
  release Ctrl or Cmd after one shortcut tap. Hold the modifier and tap
  `;` or `L` again to cycle. Release the modifier to switch or press Escape
  to cancel.

- Run **Connection Speed Test...** from the command palette to measure
  HTTP and WebSocket latency, jitter, and upload and download speeds
  between your browser and the Tessera server.

- Automatic typing prediction responds sooner when a connection slows
  down or speeds up, such as when switching between Wi-Fi and cellular.

- Busy background terminals request fewer animation frames while waiting
  for their next refresh, helping typing stay responsive in the active pane.

- Hidden terminal panes and background tabs stop running timers for blinking
  text. Blinking resumes when the text is visible again.

- Restoring terminals with long scrollback leaves less memory allocated
  in the terminal core, especially for wide windows.

- Restoring a terminal session uses less temporary server memory by reusing
  one transmission buffer for all chunks of each terminal snapshot.

- Fixed a browser memory leak that kept old terminal panes and canvases
  alive after switching sessions or closing a terminal window.

- Switching sessions saves one network round trip by loading the next
  workspace in the same request that marks the session as recently opened.

- With paint coalescing enabled, inactive terminals refresh streaming output
  at up to 30 fps, including windows shown side by side. Selecting a terminal
  restores its usual refresh rate.

- Busy terminal panes create fewer temporary JavaScript objects by reusing
  decoded cells while painting the live screen.

- The browser processes small terminal updates with fewer calls to the
  terminal core by checking for queued responses and changed settings in bulk.

- The default terminal renderer skips redrawing identical plain-text rows
  when an application repeatedly updates much of the screen.

- The host processes short terminal updates with fewer allocations by
  skipping checks for empty queues after each write.

- The host spends less time checking plain terminal output and common ANSI
  updates for mouse-mode changes.

- Busy terminals create fewer temporary allocations on the host. The audio
  filter now passes ordinary output through without copying each byte.

- Busy terminals use less host memory. Removing a duplicate output buffer
  saved about 4 MiB per terminal in a four-terminal benchmark with full replay
  history. Scrollback and reconnect limits are unchanged.

- Checking a terminal on a phone no longer saves an untouched workspace
  when the phone goes into the background. Safe layout changes can apply
  in place, and you can keep using terminals during a workspace conflict.
- Brief reconnects are silent. Tessera checks the active terminal first,
  keeps responsive sockets and offers a nonblocking retry during longer
  outages. Settings diagnostics include the latest terminal recovery timings.
  Refused phone sends keep the draft and a delayed Enter cannot follow a
  terminal onto another connection.

- A terminal link to `0.0.0.0` (as development servers listening on all
  interfaces print it) opens in a Browser window at `127.0.0.1`, like
  `localhost` links. Typing `0.0.0.0:PORT` in a Browser window works too.

- Cmd/Ctrl-clicking addresses in full-screen terminal programs works more
  reliably. The clickable area no longer drifts to the right after emoji or
  Nerd Font icons earlier on the row, a box border touching an address is no
  longer included in it, and an address the program breaks at the edge of the
  window or of a box opens whole from any of its rows.

- **Ctrl+Enter** on a hardware keyboard reaches the focused terminal in the
  native iPad app. Update both the app and the Tessera server to use it.

- **New 3270** opens an IBM 3270 terminal for mainframe hosts, Hercules and
  public TN3270 servers. The Tessera server connects to the host, with TLS
  if you ask for it, and the pane speaks TN3270E or TN3270. It supports
  models 2-5 (up to 27x132), colour and highlighting, protected and numeric
  fields, PF/PA keys (also on a **Keys...** menu for iPads), and copy and
  paste. The screen is scaled to fit the window, and Ctrl/Cmd +/-/0 zooms.
  See [3270 panes](docs/tn3270.md).

- **Settings → Terminal → Blinking cursor** turns off the blinking cursor (and
  blinking text) without the rest of Older Mac mode. It is on by default and
  saved in this browser; programs still choose the cursor's shape.

- Terminals support the Kitty graphics protocol, so `kitten icat`, yazi
  previews, Neovim image plugins and other tools that prefer it show images,
  including PNGs and Unicode placeholder images, in front of or behind the
  text as the program places them, with a text selection showing over them.
  Animations are not shown yet. Images share the terminal's image memory
  setting and survive reconnects. Open Tessera tabs need to reload once after
  updating, because the terminal core changed.

- Programs that turn on xterm's modifyOtherKeys (`CSI > 4 ; 2 m`), as vim 9,
  Emacs and tmux can, can now tell key combinations like Alt+Enter apart.
- Soft reset (`CSI ! p`), sent by `tput init` and `tset`, now resets modes,
  margins and text attributes.
- Programs that ask for Shift with the mouse (`CSI > 1 s`) now get
  Shift-clicks; Command-drag and Ctrl-drag still select text there.
- Overlined text (`ESC [ 53 m`) now shows its line, and blinking text
  (`ESC [ 5 m`) blinks, except in Older Mac mode or with reduced motion.
- Open Tessera tabs need to reload once after updating, because the terminal
  core changed.

- Programs that ask which terminal they are in with the secondary or
  tertiary device attributes queries (`CSI > c`, `CSI = c`), as vim and Emacs
  do at startup, now get an answer, as do `CSI ? 6 n` (cursor position) and
  `CSI 19 t` (screen size). Open Tessera tabs need to reload once after
  updating, because the terminal core changed.

- While text is selected in a terminal, Shift with an arrow, Page Up, Page
  Down, Home or End extends the selection, as in Ghostty. Typing clears the
  selection; turn that off with **Settings → Terminal → Clear selection when
  typing**.
- On Apple keyboards, Command+Up and Command+Down are Page Up and Page Down
  in full-screen programs such as vim and less. At the shell they still jump
  between prompts.

- Fixed: Shift+Tab sent a plain Tab, so it couldn't step back through shell
  completions, vim's insert-mode completion or fish's suggestions. It now
  sends backtab. Shift with Home, End, Insert, Delete, Page Up, Page Down and
  F1–F12 also reaches programs, so editors such as nano and micro can select
  with Shift+Home and Shift+End. Shift+Enter and Shift+Escape send the same
  codes as in Ghostty, so programs can tell them from Enter and Escape.

- Full-screen programs that turn off alternate scroll (`CSI ? 1007 l`) no
  longer get arrow keys when you scroll the wheel or two fingers over them.
  Programs that use application cursor keys now get those arrows in that
  form (`ESC O A`/`ESC O B`), as from the real arrow keys and in Ghostty.
- Programs using the oldest mouse mode (`CSI ? 9 h`) now get clicks: button
  presses only, as that mode defines.

- Programs can set the cursor's shape and blink (`CSI Ps SP q`), so Neovim's
  insert-mode bar cursor and underline cursors now show. `CSI 0 SP q` and
  `reset` bring back the pane's own cursor. Open Tessera tabs need to reload
  once after updating, because the terminal core changed.
- Programs that ask whether mouse formats 1005, 1015 and 1016 are supported
  (`CSI ? mode $ p`) are now told yes.

- Reverse video (`CSI ? 5 h`) now shows: the screen's text and background
  colours swap, with the cursor and selection, so visual bells flash.
- Fixed: in a light terminal, inverse text, such as vim's and less's status
  lines, and text on a black background showed white on white. Black
  backgrounds now paint.

- Fixed: clicks and scrolling in mouse-aware programs that don't ask for SGR
  mouse reports, such as htop and other ncurses programs, did nothing or typed
  stray characters. Tessera now sends mouse reports in the format each
  program turns on: the original X10 format, UTF-8 (mode 1005), urxvt (mode
  1015), SGR (mode 1006) or SGR-Pixels (mode 1016).

- Fixed: clicking, hovering and scrolling in Textual apps hit the wrong place,
  usually the top-left corner. Tessera now supports SGR-Pixels mouse reports
  (mode 1016), which Textual turns on, and reports the pointer in the pixel
  size it gives the program.

- Each GitHub release now includes the unsigned iPad app,
  `tessera-ipados.ipa`, for SideStore or AltStore. It carries the release's
  version. `apple/build-ipa.sh` takes `--version` and `--build` to stamp one.

- Tessera reconnects quietly after the iPad, phone or computer sleeps. For 15
  seconds after waking or returning to Tessera, a lost connection shows only a
  small "Reconnecting…" note instead of the **Connection Lost** dialog. When the
  server answers, the dialog closes by itself and terminals carry on, with no
  **Reload Tessera** step; **Reconnect** no longer reloads the page either.

- Backspace closes the Window List and Session List, as Escape does, and closes
  the command palette when its search field is empty.

- Terminal audio is now on by default. The iPad and Mac apps play terminal
  sounds without tapping **Enable terminal audio** first; browsers that need a
  gesture before playing audio turn it on at the first click, tap or key press.
  **Disable terminal audio** is remembered in that browser until you enable it
  again.

- Fixed: the iPad app reported "A TLS error caused the secure connection to
  fail" after you approved a server's certificate or Tessera CA when the
  server was reached by a Tailscale address or DNS name. These now connect. Plain `http://` to a DNS name, such as a Tailscale
  MagicDNS name, failed the same way and now works too.

- The iPad app now asks once per server for Tessera Local HTTPS. Instead of the
  server certificate, which renews monthly and showed "Certificate Changed"
  each time, it offers to **Trust Certificate Authority** with the same
  fingerprint shown in Tessera's Local HTTPS settings. Renewed certificates
  from that CA then connect without asking; a different CA still asks. The
  HTTPS listener now sends its root CA alongside its certificate to make this
  possible. Needs the updated app and server; servers without the update keep
  the old per-certificate approval.

- **Trust in Safari & Other Apps** (iPad app, Saved Servers → Edit) hands the
  trusted Tessera CA to Safari as a configuration profile, lists the Settings
  steps to install and fully trust it, and shows whether iPadOS trusts the
  server when you come back. The Local HTTPS enrollment page and dialog also
  offer the CA as an iPad/Mac profile (`tessera-local-ca.mobileconfig`)
  alongside the bare certificate.

- In the iPad app, a terminal program's copy (OSC 52, as Vim, Helix, tmux and
  Claude Code send) reaches the iPad clipboard over plain HTTP too, instead of
  "Clipboard blocked". Only the terminal you are looking at can do it; copies
  from windows not in view, or while the app is in the background, go only to
  Tessera's own Paste. Needs the updated app and server.

- **Polygon Screensaver** in the command palette: an ASCII screensaver of two
  drifting outlines that twist, cross and trail fading copies of themselves,
  drawn in the default terminal text color on the terminal background.

- Fixed in-page RDP connections that could fail right after signing in with
  "read frame: … invalid `fastPathLength` …", most often from an iPad. The
  browser's RDP client dropped data that arrived in the same message as the
  end of the connection sequence, which Tessera's merged RDP messages made
  likely; it now keeps it.

- New users now default to Departure Mono and 14px interface text (previously
  JetBrains Mono and 12px). Terminal panes still default to 14px. Saved font
  and size choices are unchanged; pick JetBrains Mono under **Settings → Fonts**
  to switch back.

- Native iPad server entry prefers HTTPS/7332 for a bare hostname, falling back
  to HTTP/7331 only when HTTPS is unreachable. Explicit schemes/custom ports are
  respected; existing profiles and Mac defaults are unchanged. Unverified/changed
  certificates offer a fingerprint-based accept/cancel decision. Accepted SHA-256
  fingerprints persist per server profile, with a forget-approval control; declining
  never downgrades to HTTP. Discovery/reconnect checks send no saved credentials.

- Server startup and Local HTTPS listener reloads print HTTP/HTTPS endpoints
  and effective sign-in mode/account names to stdout, never passwords.
  `-username` with `-password-stdin` (or `-password`) supplies a run-only admin
  account that supersedes saved accounts and their cookies without changing
  saved credentials/preferences. Settings cannot replace CLI-owned credentials.

- Native iPad app's top-right **…** button fades away after five idle seconds.
  Tap the same corner to reveal it, then tap again to open it. Open menus and
  VoiceOver/Switch Control keep it visible; workspace typing and scrolling do
  not bring it back or reset its timer. No server update is needed.

- Accepted RDP certificate fingerprints are remembered per user and host/port
  across windows, sessions and devices. Changed certificates still require
  explicit approval; stale approvals cannot overwrite newer trust. RDP passwords
  are not stored.

- Command palette items now show theme-aware outline icons for actions, terminal
  shortcuts, session/account switching and window types.

- The updated native iPad app and installed Home Screen web app restore lost
  keyboard focus to the current foreground pane on return, while respecting
  dialogs, native privacy/sheets, text fields and phone non-typing modes.
  Reconnects/resizes do not steal focus; software-keyboard display remains
  controlled by iPadOS. The native integration needs both app and server updates.

- Settings now uses a macOS-inspired category sidebar and focused pages, with a
  compact category picker on phones. Navigation preserves edit focus and scroll;
  diagnostics runs only while its page is selected. Existing preferences and
  account/browser save scopes are unchanged.

- Application font choices now include locally bundled Hack, Cascadia Code,
  Iosevka, Victor Mono and Inconsolata, with regular/bold faces for offline use
  and saved desktop/iPad and phone preferences.

- Kept RDP viewers negotiate lossless WebSocket compression for large,
  flat/text-like bitmap updates. Small/noisy-looking bitmaps, H.264 and control
  messages stay raw; clients without compression support remain compatible.
  Compressed viewer input is bounded after inflation as well as on the wire.

- Kept RDP sessions avoid an intermediate host payload copy and a full bitmap
  clone in the browser. Outbound frames retain independent ownership and bitmap
  alpha is corrected in place, with no wire-format or compression changes.

- Smooth terminal history scrolling reuses text pixels on eligible pixel-aligned
  grids instead of repainting the whole viewport each frame. Row crossings repaint
  boundary bands where safe; images, decorations and unsupported grids retain
  the full-render fallback. Cached backings are bounded and released when hidden.

- RDP presentation queues are bounded across decoding and full-color compositing.
  Kept sessions pause video when the browser falls behind, not just when network
  writes back up. If a hard limit is reached, the view reattaches for a fresh
  display instead of accumulating decoded pictures or skipping dependent updates;
  in-page sessions offer a reconnect message. Stats now show the compositing queue.

- Phone-layout finger scrolling is 35% faster for terminal history, text reading
  and application/TUI wheel scrolling, without changing selection precision,
  desktop/tablet layouts, mouse/trackpad wheels or page-button distances.

- Native iPad **Privacy** settings hide app-switcher previews behind opaque native
  covers by default and offer an opt-in Face ID/Touch ID/device-passcode lock on
  launch and return from background. Device authentication is required to change
  the lock setting; cancellation stays locked, and late replies cannot unlock a
  backgrounded app. This does not replace server authentication or encrypt data.

- Native iPad app defaults to **Distraction-Free Full Screen**: active full-screen
  workspaces hide the status bar and request auto-hiding of the Home indicator.
  Windowed multitasking, native sheets and inactive scenes retain normal system
  presentation. The app menu/diagnostics offer a persisted opt-out; existing explicit
  status-bar preferences are preserved. System gestures remain available.

- Mobile bottom-key-row **Copy** and **Paste** use the terminal text clipboard.
  Paste sends bracketed text to the running program without appending Enter,
  opening the keyboard or sending Ctrl+C/Ctrl+V. Delayed reads are discarded if
  the pane or mode changes; unavailable system clipboard access is explained.

- Phone **Scroll** mode offers **Select**, **Copy**, **Done** and TUI navigation
  without switching to Interact or exposing typing controls. Interact forwards
  application mouse gestures without opening the keyboard; only **Type** makes
  the terminal editable, including after selection or reconnecting.

- Phone selection/scroll gestures recover from missing release events after
  capture changes, keyboard/OS interruptions or leaving the page, rather than
  remaining blocked by a cancelled or phantom finger.

- Phone canvas input stays non-editable and rejects stray focus unless **Type**
  is explicitly enabled, keeping iOS's keyboard closed during selection and
  ordinary Interact taps. **Done** returns without reopening the keyboard.

- Phone **Select** now selects cells directly on the normal terminal canvas,
  preserving full-screen TUI layout and colors instead of replacing it with a
  text field. Drag locally, then tap **Copy** or **Done**, without opening the
  keyboard or sending the drag to the program. **TUI ↑/↓** and two-finger
  scrolling navigate mouse-aware TUIs without arrow-key fallbacks.

- The phone page and safe-area backdrop match the active terminal during
  keyboard expansion, avoiding a white workspace/browser background at the top.

- Focusing the phone compose field no longer resizes/reflows the shared terminal
  as the keyboard opens or closes. Its existing canvas is panned above the
  keyboard, and small interface sizes retain a 16px minimum for editable fields
  to avoid Safari's automatic zoom.

- Phone **Scroll** mode has **Page Up** and **Page Down** buttons for paging
  through local text or canvas history without sending keys to the program.

- Phone **…** action menus (and **Aa**) now close when their button is tapped
  again; outside taps still dismiss them.

- The phone's quick-reply row (1/2/3/y/n) is now manual-only via **123**.
  Its visibility is remembered on the device and no longer changes with terminal
  output, alerts or sending an answer.

- iPad app 0.2 adds a touch app menu, hardware shortcuts and terminal key row,
  isolated saved-server profiles, foreground/network recovery, tablet layouts in
  narrow windows, download progress/preview/share/export and reviewed Files/Photos/
  drop imports. Native diagnostics offer a high-refresh preference and bounded
  frame-rate sampling (not a promise of 120 Hz). Connection help, app icons,
  labeled native controls, Dynamic Type and installation/update guidance are included.

- The iPad app has native text/image clipboard access over HTTP or HTTPS.
  Tessera Copy, Paste and Save Clipboard use the bridge; reads require native
  confirmation, cancellation never pastes stale text, and embedded/proxied pages
  cannot access it. Background terminal requests do not gain native clipboard
  write permission. Requires an updated iPad app and server.

- **Settings → Font** has a separate **Interface** size control for menus,
  window titles, settings and phone controls. Terminal default/current sizes
  remain independent; interface size saves separately for phones and desktops.

- The font picker now lives under **Settings → Font** and changes all Tessera
  interface text as well as terminals, including Operator chrome and phone
  controls. Existing phone/desktop preferences and text sizes are preserved;
  embedded websites and remote desktops retain their own fonts.

- Phone terminals have an **Interaction / Scroll** toggle. Scroll mode hides
  keyboard/input controls, keeps navigation in the top header, and uses one
  finger for local history and two for application mouse-wheel events when
  supported. Switching preserves drafts and scroll position without sending
  input, reopening the keyboard, or resizing the shared shell; the mode choice
  is remembered per browser.

- Spleen, Pixel Operator Mono, scientifica and Cozette are available under
  **Settings → Font**, with locally bundled fonts and licenses.
  Choices apply to open terminals and are remembered per user. Spleen uses its
  8×16 design; Cozette uses its browser-compatible vector face with synthesized
  bold to preserve terminal alignment.

- Workspace and account-settings autosave now use independently tested frontend
  controllers rather than shared application globals. They retain queued edits,
  conflict/reconnect checks and exit saves, and ignore stale responses after a
  different workspace or account is loaded.
- Frontend modularization is complete: `web/app.js` now only wires feature
  modules and startup. Pane views, RDP connection flow, terminal UI/input,
  settings, session/window navigation, menus, clipboard and connectivity own
  their state and have directly imported tests. No interface, framework or
  release-pipeline change.

- `Ctrl+;`/`Cmd+;` opens the **Session List**, which switches sessions the
  way the Window List (`Ctrl+L`/`Cmd+L`) switches windows. Sessions are listed
  most recently opened first, and the previous session starts highlighted, so
  `Ctrl+;` then Enter flips between the last two. **Manage...** opens the
  Sessions dialog to create, rename or destroy. It is also **Session List** in
  the command palette.

- The experimental Command Wheel is gone, along with its workspace menu entry.
  Use the command palette (`Ctrl+K`/`Cmd+K`) and the same two-letter codes.

- Commit Mono and Departure Mono are terminal font choices under
  **Settings → Terminal → Font**, bundled with Tessera like the others.
  Departure Mono is a pixel font with no bold face, so bold text is
  synthesized; it is sharpest at multiples of 11px. Choosing IBM Plex Mono
  is now remembered too: before, saving it reset the font to JetBrains Mono.

- Releases no longer include the old `tessera-lame-*` encoders, the LAME
  source or its license. They were kept only so v1.4.0–v1.9.0 could update
  themselves. Those versions now need their executable replaced by hand or
  the Ubuntu installer run again.

- An RDP window kept on the host has a **Detach** button: it stops viewing
  but leaves the session logged in and connected on the host, and
  **Connect** attaches again without the password. **Disconnect** still
  ends the session. A kept window whose connection to the host drops (an
  iPad sleeping, a network blip) says **Detached** instead of
  **Disconnected** and attaches again once the page can be seen.

- A new Browser, VNC or RDP window's address starts as `localhost:8080`,
  `localhost:5900` or `localhost:3389`, selected: Enter connects, typing
  replaces it.

- Tessera's window shortcuts (Ctrl/Cmd+K, L, [, ], ;) work from a Browser
  pane whose focus is in a frame inside the page, and from the proxy's
  "Could not reach" and "Left the browser proxy" pages. Before, those kept
  the keys, which left a maximized OLED pane with no keyboard way out.

- Click an RDP window's **H.264** badge for stats over the desktop: pictures
  and data a second, decode and draw times, how long a picture takes to show,
  the page's frame rate and longest stall, and dropped pictures. Remembered in
  this browser.

- RDP and VNC windows get the remote desktop in fewer, larger messages: data
  that arrives while the last message is still being sent goes out together,
  instead of in one message per 16 KB (RDP) or per read (VNC).

- Local HTTPS speaks HTTP/2, so a phone or iPad loads Tessera over one
  connection instead of six. WebSockets, and proxies in front of Tessera,
  carry on over HTTP/1.1; `GODEBUG=http2server=0` turns it off.

- A Browser pane reload revalidates the development server's HTML, CSS and
  JavaScript instead of downloading them all again: rewritten responses keep
  the server's `ETag`.

- A terminal opened in the phone view shows the screen (not the text view)
  and fits the shell to the phone by default (**Fit to this phone**); turn it off in **Aa** to look in at the
  desk's size. The host gives the earlier size back when the phone leaves.
  Each terminal keeps its own font size on the phone, apart from the
  desk's, for the fitted screen and the text view (**Aa → Larger /
  Smaller**).

- The phone view's open terminal has no bar across the top: **‹**, **Aa**
  and **⋯** sit at the ends of the key row, the terminal takes the top of
  the screen, and the window's name and state head the **⋯** menu. The
  back button is larger.

- **Select** in the phone view's key row shows the terminal's text, still,
  to select with the phone's own handles and copy, without pressing or
  scrolling the program.

- Phone view fixes: turning the phone sideways keeps the phone view, wider,
  instead of switching to the desktop view and back to the list; tapping or scrolling a terminal no longer opens the
  keyboard (the **Type** button does); the terminal returns to full height
  when the keyboard closes, and neither focusing it, a double-tap nor
  a pinch zooms the phone view (Aa sizes its text); the
  quick replies no longer flash on and off while a program redraws; the
  compose field doesn't autocorrect.

- A phone that loses its connection for a moment, as when it switches from
  Wi-Fi to mobile data, or is put away and taken straight back out, no
  longer resizes the shell to the desk's size and back, which could leave
  a program that redraws in place, like Claude Code, garbled: the host
  keeps the phone's size for 45 seconds after it lets go. A phone that
  reconnects before its old connection is noticed gone no longer leaves
  the shell at the phone's size afterwards. Coming back to the phone view
  also undoes any scroll or zoom iOS left the page in.

- Phones keep their own display settings: theme, font size, Deskbar
  button, OLED border, terminal font, row spacing, terminal colors and wheel
  speed. Desktops and iPads share the account's settings as before, and a
  phone starts from the defaults. A Deskbar hidden on a desktop no longer
  strands a phone that switched to the desktop view.

- The Window list (the Deskbar button) has **Phone View**, a way back to
  the phone view that a phone can tap.

- RDP windows showing H.264 draw each picture once instead of twice, and
  no longer keep a second desktop-sized copy of the screen: the window's
  own canvas holds the remote screen when the server shows a single
  surface at the top left, as Remotr does. With full color on, Remotr's
  hidden surface likewise lives in the full color converter's own canvas,
  so each picture is drawn once on its way to the window instead of twice.
  Also with full color on, only the rows of each picture that changed are
  copied out of the decoder and uploaded to the GPU, instead of the whole
  picture twice per update: typing or a blinking cursor costs a fraction of
  what it did. Less work for the browser and less memory, which matters
  most on an iPad.

- A kept RDP session viewed over a slow network, such as a phone on mobile
  data, no longer disconnects when the browser falls behind the video: the
  host pauses the server's video until the browser has caught up, then
  sends the whole screen again, so the window shows fewer pictures and
  stays attached.

- Two-finger trackpad scrolling in RDP windows starts at once instead of
  after a little finger travel: a scroll's first movement goes to the
  server as a whole wheel notch, and the rest of the scroll makes up the
  difference, so it goes as far as before.

- Two fingers dragged up or down scroll a terminal on a touch screen: the
  scrollback follows the fingers, and a full-screen program hears the wheel
  or arrow keys, as with a mouse wheel.

- **Settings → Sign-in** turns sign-in on or off, and chooses Tessera
  accounts or the host account, without restarting. With Tessera accounts,
  admins add and remove accounts, set passwords and grant admin there.
  Accounts can now be admins (`tessera user add -admin`, `tessera user
  admin`); the first account is one. Turning sign-in off asks for your
  password. `-auth` still works: it saves the mode, and locks it in Settings
  while given.

- Tessera accounts are kept in Tessera's database instead of a separate
  credentials file, so turning on accounts in Settings works wherever the
  database can be written. The accounts of an existing credentials file
  (`-auth-file`) are imported the first time the server or `tessera user`
  runs, and the file is no longer used. `tessera user` takes `-db` to name
  the server's database. The database is now readable only by the account
  Tessera runs as.

- The host recovery token for `tessera login` and `tessera logout -all`, and
  the Local HTTPS certificates and keys, are kept in the database as well,
  so Tessera's state is the database alone. `tessera login` and `logout`
  take `-db` instead of `-auth-token`, which the server accepts and ignores.
  Certificates in the old `pki` directory beside the database are imported
  once, keeping the root CA devices already trust. A token made by an
  earlier version is replaced by a new one.

- With `-auth=file` and no accounts yet, Tessera now starts, requiring
  sign-in that nobody can complete until `tessera user add`, which applies
  without a restart. It used to refuse to start.

- RDP windows: **New RDP** (command palette `NR`, desktop menu or window
  type menu) opens a remote desktop to an existing RDP server, such as
  Windows Remote Desktop, through the Tessera host. Tessera shows the
  server's certificate for you to trust, warns if it later changes, and
  asks for the password each time without saving it. Fit, 1:1 and Resize
  scaling, Ctrl+Alt+Del and Windows-key buttons, and clipboard text in
  both directions are included. VNC windows are unchanged.

- RDP windows opened over HTTPS receive the remote desktop as H.264 video
  when the server sends it, decoded by the browser (in hardware on an iPad)
  and drawn straight onto the window; the toolbar shows **H.264** while it is
  in use. With Remotr on macOS, an iPad shows each frame about 3 ms after it
  arrives and needs much less bandwidth than with bitmap updates. Over plain
  HTTP, or with a server that doesn't send H.264, RDP windows use bitmap
  updates. RDP windows show the browser's own pointer shapes. Tessera bundles
  a patched build of IronRDP, the remote desktop client inside it, for this;
  `third_party/ironrdp/README.md` explains how to rebuild it.

- RDP windows can show H.264 in full color: when the server sends H.264
  4:4:4 (AVC444), check **Full color (4:4:4) when the server sends it** in
  the sign-in dialog and the browser combines it into full color with WebGL2,
  keeping colored text sharp; the toolbar shows **H.264 4:4:4**. Off by
  default, which shows the same stream at 4:2:0 as before. Remembered in the
  browser, and used for kept sessions too.

- RDP windows on a Retina or other high-resolution screen can be sharp: check
  **Sharp on this high-resolution screen** when signing in to get the desktop
  at the screen's own resolution, shown pixel for pixel, with the remote
  interface smaller. With **Keep the remote text full size** as well, Remotr
  lays out a Retina desktop so the interface keeps its size, within what
  Remotr allows (1920 pixels wide, 1920×1200 in all, 16:9), and falls back to
  the usual size if Remotr doesn't come back from the switch. About four times
  the bandwidth, so Sharp is off by default, for fast connections, and
  remembered in the browser; the full-size choice is remembered per window.

- Settings > Scroll wheel > Remote desktop sets how far wheel and two-finger
  scrolling move in RDP windows, from 0.1× to 2×, saved in this browser.
  Trackpad scrolling, which felt far too fast, can be turned down; slow
  scrolls still register at low speeds.

- Tab and Shift+Tab move through every field and button of the RDP and VNC
  sign-in dialogs and wrap around inside them, in every browser, instead of
  leaving the dialog for the toolbar behind it.

- The RDP sign-in dialog shows the server's address and port, each on its own
  line, under a "Sign in to RDP server" title (or "Rejoin RDP session"). The
  server is still changed in the window's address field.

- Browsers can save and fill RDP and Tessera logins with their password
  manager. The RDP sign-in fields are marked up for it, with the user name
  carried along when only the password is asked for. Chrome and Edge are
  offered an RDP login once it works, named "*user* — *server*", and a
  Tessera login made in the panel that appears when a sign-in ends, named
  "*name* — Tessera"; Tessera's login page already worked with password
  managers. Browsers keep logins per website, so every saved login lives
  under Tessera's address. Tessera itself still never stores a password.

- The README is now a short overview: what Tessera does, security, running,
  installing and a documentation index. The details moved, unchanged, into
  pages under `docs/`: terminal panes, workspace, browser pane, VNC and RDP
  panes, sign-in, remote access (iPad, phone view, Local HTTPS), deployment,
  and development and releases.

- RDP sessions can stay open on the Tessera host. With sign-in on, over HTTPS
  or loopback, check **Keep this session on the Tessera host** when you
  connect: closing the tab, reloading or switching workspace leaves the
  session logged in, and opening the window again, from any browser signed in
  to the same account, shows the desktop where you left it without asking for
  the password. The toolbar shows **On host**. If the connection to the server
  drops, Tessera asks only for the password and rejoins the same desktop
  session. **Disconnect** or closing the window ends the session, as does 8
  hours with no browser attached (`-rdp-idle-limit` changes this) or a
  Tessera restart. The server's own lock screen still applies, and the
  password is never stored. Clipboard text isn't available in kept sessions
  yet.

- The bundled IronRDP module that keeps RDP sessions on the host is built
  with its source paths remapped, so it contains none of the builder's local
  directories. `third_party/ironrdp/README.md` gives the build flags
  and a check for a rebuilt module.

- A new terminal window opens centered and half the size of the desktop
  each way (at least 360×220), from the command palette, a shortcut, the
  update prompt or the phone, and so do New Browser and New VNC from the
  command palette. New Terminal from the desktop's right-click menu still
  opens where you clicked, at the same size; browser windows opened from a
  terminal link and the right-click menu's browser and VNC windows open as
  before.

- Phone view: on a phone, Tessera lists the session's terminals instead of
  showing windows. Each card says what its shell is doing (running a
  command and for how long, at the prompt, a failed or finished command or
  a notification nobody has seen yet), with its folder, progress and last
  lines of output, and updates as they change. Tap a card to use that
  terminal full screen; its window keeps its place and size on the desk.
  **Desktop** switches this browser back to windows; `/m` or **Phone View**
  in the command palette switches it to the list.

- Phone input: under an open terminal, a compose field (with the phone's
  dictation and correction) sends text as one paste and then Enter, a row of
  keys a phone lacks (Esc, Tab, Ctrl, arrows, `^C` and more) sends them as a
  keyboard would, one-tap answers (`1` `2` `3` `y` `n` Enter Esc) appear when
  a program is waiting, and **☰** offers the terminal's recent commands and
  your snippets, which every device shares.

- Phone image attach: **📎** in the phone view, or pasting a screenshot into
  its compose field, keeps photos and images on the host and puts their
  paths in the field for programs such as Claude Code. **Paste as image
  instead** sends one to the program through the host's clipboard.

- The phone view no longer resizes the shell: terminals show at the size the
  desk gave them, as text rewrapped to the phone (the default) or as the
  screen in a font that fits its width. **Fit to this phone** in the **Aa**
  menu resizes the shell to the phone while it is open there, and the host
  gives the earlier size back afterwards, unless another browser resized it
  meanwhile.

- Command finished notices and the shell's reported command line end with
  … when the shell integration shortened the command (a second line, or past
  200 characters).

- Fixed: Browser panes loaded relative scripts, images and fetches against
  the site root on pages in a subfolder, sent relative redirects (such as Go's
  `./`) to the site root, and put pages whose `<head>` has attributes, or that
  have none, into quirks mode. A page that navigates from script to a
  root-relative path (`location.href = "/"`) or opens one with `window.open`
  now stays inside the proxy instead of showing a blank white pane. README →
  Browser pane limits lists what a proxied page can't do.

- Save Clipboard to File: a command palette dialog that saves the clipboard's
  text or images, or files pasted or dropped into it, to a folder on the
  host, with buttons for Home, Temp and the active terminal's folder. Delete
  Last Clipboard Save removes what it wrote, refusing any file that changed
  since.

- Image paste: pasting an image into a terminal (`Cmd+V`, or Paste in the
  terminal menu) puts it on the host's clipboard and sends the program
  `Ctrl+V`, so opencode and similar tools attach it, even from an iPad. It
  works on macOS, Windows and Linux desktops when Tessera runs in your
  desktop session; Settings → Diagnostics → Enhanced copy/paste says whether
  it is working, and detects a background service or a host with no display.

- Fixed: the release build's generated-files check failed on Zig's cache
  folder (`.zig-cache/`), which is now ignored, and two shell integration
  tests assumed Unix paths and permissions, failing on Windows.

- Shell integration: Tessera starts zsh and bash (4.4 or later) set up to
  mark prompts and commands (OSC 133) and report their directory (OSC 7), so
  prompt jumps, Copy Command Output and the window's directory work without
  editing `~/.zshrc`. Your own startup files still run. Settings → Terminal →
  Shell integration turns it off.

- Command finished notices: a command that ran for 5 seconds or more and
  finishes in a window you aren't looking at marks the window and shows a
  notice with the command, whether it failed, and how long it took.

- Find in a terminal's scrollback: `Cmd+F` (`Ctrl+Shift+F` off an Apple
  keyboard) opens a find bar that searches as you type, highlights every
  match, and moves between them with Enter and Shift+Enter, keeping up with
  new output.

- Releases build every generated file (terminal core, browser bundles,
  clipboard extension package) from source and build each platform's binary
  from them; a tag whose committed copies differ from the build fails.

- Underlines are drawn in their style (double, curly, dotted, dashed) and
  their own colour, such as Neovim's red curly underlines for errors and
  spelling, instead of all as one plain line in the text colour.

- Synchronized output (mode 2026): a program's redraw is painted whole
  instead of half drawn when it arrives in pieces, as over a slow
  connection. A redraw the program never ends is ended after a second, as
  in Ghostty.

- Capability and setting queries (XTGETTCAP and DECRQSS) are answered, so
  programs such as Neovim can find true colour and OSC 52 copying without
  guessing. Programs that enable in-band size reports (mode 2048) are told
  the pane's size after each resize.

- Kitty keyboard protocol: programs that turn it on (such as Neovim,
  Helix and fish) can tell Escape from Alt+key, Tab from Ctrl+I, and
  Shift+Enter from Enter, and get key releases and repeats if they ask.

- Fixed: on the iPad, switching between full-screen terminals could shift
  every window up (Safari scrolling the page to clear the keyboard's shortcut
  bar) until the bar was tapped. The workspace now stays put.

- Programs' progress reports (OSC 9;4) show as a bar along the window's
  title bar, red for an error and amber when paused, removed after 15
  seconds without a report.

- Programs can save and restore the window title (`CSI 22 t` / `CSI 23 t`),
  so a window goes back to its name when Vim (with `set title`) exits,
  instead of keeping "Thanks for flying Vim".

- Mode queries (DECRQM, DEC and ANSI) and the terminal version query
  (XTVERSION, answered `Tessera` and the version) are answered. Modes Tessera
  doesn't act on are reported as unrecognised.

- Fixed: binaries built since the screensaver was added left its module out,
  so the page failed to start unless Tessera was run with `-web` pointing at
  the source files.

- A terminal's bell and OSC 9 / OSC 777 notifications mark a window you
  aren't looking at, with a dot on its icon and `[bell]` or `[notification]`
  in window lists, until you show it. Notifications also appear in the
  page's corner (click to open the window), and as system notifications
  while Tessera is in the background if turned on in Settings → Terminal.
  Windows whose output is paused, and browsers that connect later, still
  hear of them.

- Programs that enable focus reports (mode 1004), such as Vim, Neovim and
  tmux, are told when a terminal gains and loses focus.

- Programs can ask whether a terminal is light or dark (`CSI ? 996 n`) and,
  with mode 2031, are told when it changes, so editors such as Neovim can
  follow the pane's light/dark setting.

- Programs can recolour a terminal: OSC 4/104 set and reset palette entries,
  OSC 10/11/12 the default foreground, background and cursor, OSC 17/19 the
  selection colours, and OSC 110–119 reset them. Queries (`?`) are answered,
  so themes like base16-shell, and vim and fzf checking the background, work.
  The colours survive reconnects and light/dark switches, and `reset` clears
  them.

- With a shell that marks its prompts (OSC 133), `Cmd+Up` and `Cmd+Down`
  jump between prompts in the scrollback (`Ctrl+Shift+Page Up`/`Page Down`
  off an Apple keyboard), and **Copy Command Output** in a terminal's context
  menu, or **Copy Last Command Output** in the palette, selects and copies
  what a command printed. The README has the zsh hooks.

- A terminal pane follows its shell's working directory when the shell
  reports it with OSC 7. The pane's directory field shows it, new terminals
  opened from the pane start there, and the shell starts there again after
  the host restarts. Only reports naming the Tessera host count, so `ssh`
  sessions don't move the pane. A pane whose directory has been deleted
  starts its shell in the host default instead of failing to open. zsh on
  macOS needs a `chpwd` hook to send OSC 7; the README has one.

- Programs can set the mouse pointer's shape over a terminal with OSC 22,
  such as a crosshair, a hand, or a resize arrow. Links still show the hand,
  and `reset` puts back the text pointer.

- A terminal link to `localhost` or `127.0.0.1` (or `::1`) opens in a Tessera
  Browser window instead of a new browser tab, since the address means the
  Tessera host and only a Browser window reaches it from another device. This
  covers OSC 8 links and addresses printed as text, such as a dev server's
  `http://localhost:5173/`. If a Browser window already shows that address,
  it comes forward instead.

- An address that wraps onto the next row opens whole from either row. Before,
  `Cmd`-click on the first row opened only the part on that row, and the rest
  was not a link.

- Programs that track all mouse motion (mode 1003) now see the pointer move
  when no button is held, so their hover effects work: underlining a button
  under the pointer, for example. Motion is reported once per cell. Hold
  `Shift` to keep the pointer for the terminal, as for clicks.

- OSC 8 hyperlinks work. Hovering over one shows its address along the bottom
  of the pane, since the link text can say anything, and `Cmd`-click or
  `Ctrl`-click opens it if it is an `http` or `https` link. Before, they were
  underlined but did nothing, and every link on screen was underlined as one.
  Hovering over any link now underlines it straight away instead of at the
  next output.

- `Globe+Left` and `Globe+Right` on an iPad keyboard send Home and End,
  and `Globe+Up`/`Globe+Down` send Page Up and Page Down. They had
  reached the shell as `Command`+arrow, so zsh typed `9D` instead of moving
  to the start of the line.

- Music streamed into a terminal (Trinity, for example) no longer stops
  briefly when you bring that terminal back into view after another window
  covered it, it was minimized, or its browser tab was hidden. A terminal
  playing a stream keeps receiving output while hidden, like an audible
  browser tab, instead of reconnecting when shown.

- The terminal audio docs explain where stream quality comes from: the
  producer's Opus bitrate, which `tessera-audio stream` lets you raise to
  256 kbps for local use.

- Add a **Screensaver** to the command palette: a full-screen mosaic of
  slowly shifting tiles with a tile clock that drifts around the screen.
  Mirrored katakana rain falls through the tiles and paints the screen in
  when it opens. It falls lightly in most palettes and heavily in a green
  phosphor one, where the clock turns pale green. Now and then a band of
  tiles glitches. Any key, click, tap or mouse movement returns to the
  workspace. It doesn't lock anything.

- `Ctrl+Backspace` / `Cmd+Backspace` no longer destroys the active window,
  which was easy to do by accident. Use **Destroy Window** in the command
  palette (`Ctrl+K`/`Cmd+K`, then `DD` or `close`).

- Fewer stray mouse reports at the shell prompt after quitting a mouse-aware
  program (text like `32;5;5M0;5;5m`). A drag is now reported once per
  cell, as in xterm, rather than on every pointer movement, and the server
  passes drags only to programs that asked for them (mouse modes 1002 or
  1003), not to ones that want only clicks.

- `apple/build-ipa.sh` builds an unsigned `Tessera.ipa` that SideStore or
  AltStore can sign and install on an iPad, for installing away from the Mac
  (Xcode can't reach an iPad over Tailscale).

- Start a native iPad and Mac app in `apple/`: a SwiftUI window around the
  Tessera web client from a server you choose. It asks for the address on
  first launch, shows the page's confirmations as native dialogs, saves
  downloads to Downloads (Mac) or the Files app (iPad), opens other sites in
  the system browser, and allows plain HTTP. Built from Xcode; not part of
  releases yet. Settings → Diagnostics names it `Tessera app`.

- On macOS and iPadOS, `Cmd+Left` and `Cmd+Right` in a terminal send Home
  and End, for keyboards without those keys such as the iPad Magic
  Keyboard. Ctrl and Option arrows are unchanged. zsh needs Home and End
  bound to use them at the prompt; see the README.

- Add a key test to Settings → Diagnostics. Press keys in its field to see
  what the browser reports for each one (key, code, modifiers, and the edit
  a delete would make); **Copy key log** copies the list. It shows which
  combinations reach Tessera on keyboards without Home, End or forward
  Delete, such as the iPad Magic Keyboard.

- Typing prediction is quieter. Predicted characters now look like ordinary
  text, since a quick echo replaces them within a frame or two; they are
  underlined only while echoes take over 80 ms, or after a wrong or slow
  guess until later echoes come back quickly. The cursor also stays solid
  while you type instead of flickering with each key, and starts blinking
  again once you stop.

- Typing prediction now covers Left and Right and editing mid-line. Moving
  the cursor, typing into the middle of a line and Backspace there show at
  once, with the rest of the line shifted, so fixing a typo in a long command
  no longer waits for the round trip. Moves never enter the prompt.

- Make typing prediction cheaper per keystroke. Checking a prediction read the
  whole visible screen out of the terminal engine twice per key, about 5 ms
  on an iPad after each echo and again before the key was sent; it now reads
  only the cells it compares. Settings → Diagnostics now splits recent echoes
  into time before sending, until the reply is handled, and applying.

- Add typing prediction for slow connections. Typed characters appear at
  once, lightly underlined until the server's echo confirms them, instead of
  after a full round trip. **Auto** (default, under Settings → Terminal)
  turns on when smoothed echo time exceeds 12 ms and turns off below 10 ms.
  Backspace prediction withdraws a still-predicted character or erases echoed
  text at the end of the line. Settings → Diagnostics shows whether it is drawing and the
  measured echo time. Nothing is shown where the program
  does not echo, such as password prompts, and the terminal's contents are
  never changed by a prediction.

- **Tessera now refuses requests addressed to unrecognized DNS names** (`421`),
  blocking DNS-rebinding attacks. This applies with sign-in off too. IP
  addresses, `localhost`, the machine's own name, and the Local HTTPS
  certificate's names keep working; add any other name you use, such as a
  Tailscale MagicDNS or reverse-proxy name, with `-allowed-host`. Refused names
  are logged once with the flag to add.
- When a sign-in ends, open terminal and VNC connections close and the
  workspace shows a sign-in dialog instead of leaving the page; signing in
  reconnects the same terminals and retries pending saves. Add **Settings →
  Signed-in devices** with per-device Sign Out and Sign Out Everywhere. With
  `-audit-log`, sign-in events are recorded with the sign-in's ID.

- Add `-auth=system`: sign in with the password of the account Tessera runs
  as, checked without cgo (OpenDirectory through purego on macOS, PAM's
  `unix_chkpwd` on Linux, `LogonUserW` on Windows). Add `tessera login`, which
  prints a one-time sign-in link valid for two minutes, and `tessera logout
  -all`, which ends every sign-in; both work only on the host, using a private
  recovery token kept beside the credentials file.

- Add optional sign-in. Start the server with `-auth=file` to require a
  password; accounts live in a private credentials file of argon2id hashes,
  managed with `tessera user add|passwd|remove|list` and picked up without a
  restart. Each account signs into its own workspaces (an account named after
  an earlier `-users` entry, or `default`, keeps those workspaces). Sign-ins
  use an `HttpOnly`, `SameSite=Strict` cookie, last 12 hours idle (30 days
  when remembered), end when the account's password changes, and are slowed
  after repeated failures. Passwords over plain HTTP from other devices need
  `-allow-http-sign-in`. **Sign out** is in the desktop menu and command
  palette. Sign-in stays off by default, so existing installs are unchanged.

- Show keystroke echoes and other small output in the active terminal without
  occasionally waiting an extra frame (about 5% of keystrokes measured in
  Chrome, now none). The active pane now applies small output as it arrives
  instead of after a posted task; other panes and large output keep the
  shared, budgeted queue.

- Cache the web app's scripts for good between page loads. Module imports now
  carry the build hash, and assets requested at the current hash are served
  immutable, so reopening Tessera no longer revalidates every module; any
  server update changes the hash. Assets served from a `-web` directory still
  revalidate.

- Stop a backgrounded page from resizing its shells. iPadOS resizes a
  home-screen web app while showing the app switcher, and that size reached
  running programs, leaving output such as Homebrew logs misaligned after
  switching back.

- Compress large terminal output frames over the websocket
  (permessage-deflate at best speed, frames of 1 KiB or more), cutting
  bandwidth for bulk output and full-screen redraws by about 6-8x. Terminal
  input no longer waits for the server to finish parsing output.
- Verify self-update downloads against GitHub's published SHA-256 digest and
  bound their size. Keep Browser pane pages sandboxed when opened outside the
  pane. Reject bare IPv6 VNC targets, which Go 1.26 misparsed; bracket them.

- Trigger the CI and Release workflow only on `v*` tag pushes; branch
  pushes, pull requests and manual dispatch no longer run CI. The daily
  artifact cleanup keeps its schedule.
- Remove the Tessera Desktop macOS preview app (`cmd/tessera-desktop`,
  `internal/nativeapp`), its build script and workflow, and the server's
  desktop-only request policy. The webserver is the only application target.

- Stop animated application titles (such as Claude Code's spinner) from
  saving the workspace on every frame and rebuilding open window lists; they
  now relabel those lists in place. Give a shared terminal's size to the
  browser in use: typing or clicking reclaims it, and a browser joining a
  terminal another is showing no longer resizes it. Refitting maximized panes
  to a changed viewport no longer saves, so devices stop overwriting each
  other's sizes and colliding in save conflicts.
  Add a Refresh Terminal Size palette command that refits every terminal on
  screen and gives their shells this browser's size without reloading.

- Follow terminal application window titles from OSC 0/2 in title tabs and
  window lists. Retain titles in the shared terminal core and snapshots so
  byte-stream fragmentation, refreshes, and hidden-pane recovery preserve them.
  Protect active title edits and ignore empty or oversized title requests.

- Remove the audio and file OSC CLI programs and their release assets from this
  repository now that they are maintained independently. Keep terminal protocol
  support and documentation; smoke checks accept external helper binaries.

- Apply each returning user's cached theme before the first paint and restore
  sessions behind a startup visibility gate. Reveal terminal snapshots and
  keyboard focus together, defer optional prompts, and provide delayed loading
  feedback with reload recovery for failed or stalled startup.

- Smooth terminal wheel and trackpad scrolling at every wheel speed, with
  accumulated gestures, responsive reversal, pixel-level row movement, and
  synchronized scrollbar fades. Preserve the history view during live output,
  resume following output on typing, and respect reduced motion.

- Add per-terminal Dark/Light color choices to the terminal and window menus,
  with a Use default option. Persist choices in sessions with migration 048;
  user default changes affect only inheriting terminals. Color changes keep
  the managed shell running and restore its retained output.

- Run platform CI on main pushes, pull requests and manual dispatch; retain
  version-tag publishing for Tessera on Windows amd64, macOS arm64 and Linux
  amd64/arm64. Test every target and reject missing/empty release binaries
  before publishing.

- Add per-user terminal shortcuts with a management modal, ordered optional or
  required invocation inputs, CLI switches, defaults, duplicate/delete/test actions,
  and custom palette/Command Wheel codes. Launch in a new terminal with host shell
  quoting and directory validation; restored panes never rerun commands. Migration
  047 persists definitions with independent revisions for concurrent-save conflicts.

- Retire Text Editor and Worksheet panes, CodeMirror/syntax bundles, worksheet
  command runs, raw file-content APIs, and editor-scroll settings. Migration 046
  converts legacy panes to terminals while preserving layouts and archived text,
  tabs, paths and modes. Imported panes receive the same conversion; ordinary
  workspace saves retain archived documents without executing their contents.

- Add host-local terminal file transfers: browser
  batch uploads, original-file or streamed ZIP downloads, transient live claims,
  scoped tickets, cancellation and progress. Retire File Browser panes; migration
  045 preserves their IDs, layout and directories as terminals.

- Preserve verified legacy companion release assets so pre-v1.9.1 updaters can
  upgrade after the Audio station retirement. Tessera still updates only its
  own executable and does not use or build LAME.

- Disable browser autofill and writing suggestions in the command palette input.

- Retire the standalone Audio pane, shared station API/state, process capture,
  and bundled LAME encoder. Migration 044 removes legacy Audio panes while
  preserving other workspace content and invalidating affected stale saves.
  Releases, self-updates, and the Ubuntu installer no longer manage LAME.
  Terminal clips, Opus streaming and local controls remain.

- Stream terminal audio incrementally from files/stdin through FFmpeg's Opus
  encoder. Add configurable bitrate and 100–2000 ms buffering, live joining
  after enable/unmute/reconnect, bounded browser decoding, and stream payload
  exclusion from terminal history and snapshots. Existing clips remain v1.

- Hold the middle mouse button and drag to draw a new window over existing
  panes, including sandboxed Browser content. Preserve normal left clicks,
  ignore simple middle clicks, and discard canceled outlines.

- Double-left-click window title bars to maximize or restore them. Keep title
  renaming and title-bar control buttons separate from this gesture.

- Add Terminal row spacing settings with Tight as the default and Comfortable
  for extra room above and below text. Save the choice per user and refit open
  terminals immediately while preserving accents, descenders, and box borders.

- Draw solid terminal box borders to the cell edges so vertical lines and
  corners stay connected across text rows, including with IBM Plex Mono.
  Preserve ordinary text spacing and faint border opacity.

- Remove window decorations from maximized Operator panes, matching OLED
  Terminal. Reclaim the title-bar space and retain shortcut and command-palette
  restore actions.

- Add a private terminal audio protocol for embedded
  WAV/MP3 clips, capability discovery, and stop commands. Enabled browser clients
  mix live sounds independently with per-terminal mute, including hidden panes;
  reconnect and terminal history never replay sounds. Bound decoding, memory,
  overlap, and listener queues without interrupting terminal text or shells.

- Synchronize the subscriber-disconnect persistence test with actual command
  startup and gated output. Verify the full transcript from a reopened database
  and distinguish startup timeouts from command-completion failures.

- Treat Linux PTY hangups as end-of-stream and use the shell's process result
  for exit notices. Clean exits now close paused terminal connections normally,
  while nonzero process exits retain their failure status.

- Fix a macOS shutdown-test startup race by waiting until its long-lived command
  child has started before cancelling both workspace runs.

- Document unresolved Windows Chrome terminal graphics stalls and rare canvas
  corruption, including tested scope, recovery guidance, and investigation
  results. Refresh README terminal behavior, validation instructions, and Local
  HTTPS support.

- Recover terminal canvases after browser graphics context loss. Preserve output
  while graphics are unavailable, restore the drawing state, recreate image
  bitmaps, and repaint retained content in both terminal renderers.

- Skip retained-image cleanup after writes that cannot change image attachments,
  while reclaiming overwritten and evicted images immediately. Read only needed
  native rows for small terminal paints, retaining one bulk read for full paints.
  Create browser image bitmaps when their visible fragments are painted, avoiding
  eager pixel copies for images retained in history or on the alternate screen.

- Fix native terminal crashes during sustained combining-character and
  Devanagari output by clearing reused memory before growing terminal pages.
  Preserve graphemes across scrolling, history eviction, reflow, and snapshots.
- Clear initial and pooled terminal page memory as well, fixing native crashes
  after repeatedly closing and opening terminals with image and Unicode output.
- Grow Sixel raster width and height independently. Dense 1024x720 images now
  fit the configured budget instead of wasting width and being rejected; keep
  transient-copy accounting and decoded-image limits enforced.

- Reuse a bounded browser terminal WASM input buffer across output, reset, and
  snapshot restore; release temporary oversized writes and retained memory on
  disposal. Align terminal rectangles, images, damage clips, and decorations to
  physical pixels, allowing incremental paints at fractional display scaling.
  Round canvas size allocation and comparisons consistently for odd grids.

- Disable browser writing suggestions and spellchecking on terminal input
  surfaces, preventing Edge's writing-assistance marker from appearing over
  terminal windows. Disable writing suggestions on window title fields too.

- Add the Operator theme with charcoal surfaces, mint active-window glow,
  compact title bars, dotted grips, and minimize/maximize/restore/close controls.
  Keep the title bar accessible when maximized, use unsuffixed names for new
  Operator panes, and confirm closing live shells. Optional browser-local
  window wobble adds bounded tilt/stretch during drag without resizing terminal
  content; reduced motion and Older Mac mode disable it.

- Read and decode each terminal viewport at most once per paint, sharing it
  across text, selection, hover, cursor, and image rows. Keep subsequent frames
  fresh, preserve independent row copies, and avoid eager reads for idle or
  history-only frames.

- Preserve incremental terminal painting while Sixel images are visible. Redraw
  fragments only in repainted rows, protect neighboring glyph edges, and keep
  transparency, selection, cursor, scrollbar, and recovery layering intact.

- Catch up small terminal visibility and reconnect gaps through ordered replay,
  capped at 64 KiB and 128 events. Keep snapshots for larger gaps, overflow, and
  interrupted imports; preserve hidden delivery pauses and clipboard suppression.

- Reuse host terminal WASM input and response buffers across PTY reads. Bound
  retained input space, release oversized temporary writes and all buffers on
  close, and preserve complete query replies and clipboard effects.

- Pause server delivery to hidden terminal connections, clear their output
  queues, and preserve shell-exit notices and visible clients. Initially hidden
  panes skip snapshot transfer; revealing restores changed state from a fresh
  snapshot while idle panes preserve their selection and scroll position.

- Reuse each browser terminal's 4 KiB clipboard cleanup buffer across writes,
  resets, and snapshot restores. Release it on disposal and preserve complete
  clipboard draining and host-only query replies.

- Restore dirty-row terminal painting when retained Sixel images are offscreen.
  Clear old image pixels with one full redraw when the last visible fragment
  disappears, and preserve visible-image layering, cache cleanup, and scrolling.

- Share an approximately 6 ms terminal painting budget per animation frame.
  Prioritize the active pane, rotate other ready panes, and preserve deferred
  redraws. Keep background panes progressing when an active paint uses a whole
  frame, while preserving FPS limits, typing responsiveness, and visibility.

- Prioritize the active visible terminal within the shared parsing budget.
  Give it three events per visit while other busy panes get one, transfer
  priority on focus changes, and keep background builds progressing across
  costly events and frequent small updates.

- Share a 64 KiB / approximately 5 ms browser parsing turn across terminals.
  Count live output bytes, rotate complete events fairly between busy panes,
  and yield through posted tasks without nested-timer delays. Preserve each
  pane's event ordering and independent pause, reconnect, and cleanup.

- Suspend browser parsing for minimized, fully covered, and background-tab
  terminals. Discard pending output and restore the latest host snapshot on
  reveal while shells keep running and shell-exit notices stay connected.

- Speed up terminal output with retained Sixel images by skipping text-only
  pages during image cleanup. Preserve image attachments across page copies,
  reflow, snapshots, erasure, and history eviction.

- Default to the Standard performance profile, Experimental terminal renderer,
  paint coalescing on, and server output coalescing off. Preserve saved browser
  preferences, including an explicit Stable renderer selection.

- Correct terminal text sitting too high in editors such as Fresh. Use full
  font ascent and descent for the shared cell metrics, with room for accents
  and descenders and a compatible measurement fallback for older browsers.

- Prevent Safari Control-click on terminal hyperlinks from selecting the whole
  canvas or leaving a local drag latched. Keep macOS Control-click contextual
  and Command-click for links. Recover interrupted selections, stop autoscroll,
  and redraw selection changes even with idle output and cursor blinking off.

- Run palette commands only with Enter or a click. Put exact shortcut matches
  first and let arrow or pointer selection control what Enter runs. Add
  preferences, rename, and close search aliases; wheel shortcuts stay immediate.

- Name the session manager Tessera Sessions in the palette and Command Wheel,
  with code TS. Searching se highlights Settings before other prefix matches.

- Change the Settings command code to S in both the palette and Command Wheel.
  Typing S or clicking Settings in the wheel opens it directly; the palette
  uses S then Enter.

- Add an experimental game-style Command Wheel on Ctrl/Cmd+; and the workspace
  menu. Translucent radial wedges highlight the selected group in gold and
  reveal valid second keys in an outer arc. Support hover, keyboard, touch,
  and palette search.
  Ctrl/Cmd+K continues to open the searchable command palette.

- Drag Window List rows by their grip or name to reorder them, with an insertion
  indicator and one save per changed drop. Preserve minimized state and window
  contents; canceled and unchanged drops keep the current order.

- Add per-session window reordering with Ctrl/Cmd+Shift+Up/Down and Up/Down row
  buttons in Window List. Use a stable saved order across cycling and window
  menus, preserve row focus while moving, and contain keyboard focus in the list.

- Lead Settings with everyday preferences and move technical terminal controls
  into collapsed Advanced and Diagnostics sections. Contain Tab and Shift+Tab,
  preserve focus and scroll across redraws, and restore focus after dismissal.
  Run live diagnostic checks and rendering measurements only while expanded.

- Bound each browser terminal's unapplied output queue and catch up from an
  authoritative snapshot on overflow without restarting the shell. Add a
  device-local Terminal output backlog control under Advanced → Performance
  with Auto (normally 4 MiB), 8, 16, and 32 MiB choices. Apply changes to open
  terminals immediately and back off repeated overload recovery attempts.

- Show a brief text-size percentage in the active pane after Ctrl/Cmd+Plus,
  Ctrl/Cmd+Minus, or Ctrl/Cmd+0, using the configured default size as 100%.
  Accept the shifted Plus key as well as unshifted and numpad shortcuts.

- Store the Older Mac performance profile per browser so its 30 FPS cap does
  not follow the same Tessera user to newer computers.
- Restore Ghostty's terminal renderer by default and make the uniform
  plain-row fast path an optional per-browser experimental renderer.
- Extend the experimental renderer to mixed ANSI text colors and merged runs
  of colored cell backgrounds.
- Keep simple cells on the experimental fast path in rows that also contain
  styled or Unicode cells, and report fast, hybrid, and original row rates in
  Compatibility diagnostics.
- Restore terminal animation throughput by sampling paint costs only while
  Settings is open and limiting cursor-row invalidation to actual blink frames.
- Keep the High Sierra symbol fallback out of the ordinary text canvas path,
  bypassing all symbol geometry work for ordinary cells and applying the
  fallback only to symbols so frequent ANSI color updates stay smooth.
- Add a 10-second terminal output timing capture to Compatibility diagnostics.
  It follows each output event from host PTY read through WebSocket delivery
  to browser paint, and reports split or partially painted synchronized
  updates, without comparing host and browser clocks.
- Add per-browser Paint coalescing and Server output coalescing toggles under
  Settings → Performance. Paint coalescing is on by default and waits briefly
  for streaming output to pause so split animation frames are painted whole.
  Server coalescing is off by default: it joins closely spaced output into
  fewer WebSocket messages, but on lossy links larger messages caused longer
  delivery stalls.

- Reduce painting overhead for plain ASCII terminal rows by setting canvas font
  and foreground once per row while preserving fixed cell positions.

- Stabilize the 30 FPS terminal cap with anchored animation-frame deadlines,
  avoiding dropped frames caused by small callback timing variations.

- Slow hidden-tab health polling to every 30 seconds and refresh immediately
  on return. Skip hidden countdown/spinner updates and use steady worksheet
  spinners in Older Mac mode.

- Show rolling five-second FPS and painting costs in Compatibility and copied
  diagnostics. Measurements update once per second while Settings is visible.

- Cap terminal painting at 30 FPS in Older Mac mode with a brief input bypass.
  Show per-terminal frame counts and CPU painting costs in Compatibility and
  copied diagnostics.

- Pause painting and cursor blinking in terminals fully covered by another
  window, and fully repaint them when exposed. Output continues processing.

- Add Repair Terminal View (RV) to the command bar for the active terminal,
  forcing a fresh fit and full repaint without restarting the shell.

- Preserve a terminal's final fit request when rapid layout changes overlap
  the fit add-on's resize guard, preventing an intermediate grid from leaving
  content cropped until minimize, maximize, or refresh. Visible terminals also
  remeasure after tab visibility and sleep recovery.

- Add a live Compatibility panel under Settings showing native clipboard
  support, Firefox extension connection and terminal permission, effective
  rendering scale, performance profile, and server connection state. A Copy
  diagnostics action uses Tessera's clipboard bridge and browser fallbacks.

- Add a per-user Older Mac performance preset that caps terminal canvases at
  1× resolution, uses a steady cursor, disables terminal smooth scrolling, and
  stops decorative status animations. Changes apply to open terminals without
  reconnecting them.

- Detect macOS sleep and reconnect terminal streams from their last replicated
  position after wake, force a complete terminal repaint, and show a compact
  recovery status until the server and affected terminals are ready.

- Prompt Firefox 115 ESR users to set up Tessera's clipboard extension when
  its bridge is missing, with direct Clipboard settings guidance and a one-day
  reminder snooze. Newer Firefox is prompted only when native clipboard access
  is unavailable on the current connection.

- Hide Firefox's native contenteditable caret in Terminal panes and repaint
  Ghostty's canvas cursor row on each Tessera-managed blink frame.

- Redraw every terminal row after a host geometry update clears its canvas,
  preventing an idle TUI from remaining blank after a Firefox page refresh.

- Render terminal technical, geometric, dingbat, arrow, and Braille symbols
  through a bundled Noto Sans Symbols 2 fallback, fixing overlapped glyphs such
  as Claude Code's `⏵⏵` indicator in Firefox 115 on macOS High Sierra.

- Add an optional Firefox 115 clipboard extension with per-address consent,
  separately enabled terminal writes, editor/terminal/VNC integration, and
  embedded download/setup controls under Settings → Clipboard.

- Add persistent VNC connector windows using bundled noVNC, manual in-memory
  authentication, explicit clipboard transfer, view-only and scaling controls,
  and short-lived same-origin WebSocket-to-TCP capabilities for any host target.

- Add shared per-terminal Sixel memory budgets (16/32/64 MiB), optional
  discarded-image markers, and an action to clear images while keeping text.

- Add Sixel images with native Ghostty cell attachments, canvas rendering, and
  shared host/browser WASM state. Ordered reconnect snapshots restore retained
  text and images beyond the raw replay window, with host-owned terminal replies
  and live-only clipboard effects. Bundle modern ConPTY passthrough on Windows.

- Add a right-aligned file-size column to the pane File Browser, with compact
  IEC units, blank folder sizes, and resilient unavailable metadata handling.
- Show a centered, Alt+Tab-style window switcher while `Ctrl+[` or `Ctrl+]`
  cycles through visible windows, including their order and the active title.
- Run Ubuntu service installations as the non-root user that invoked `sudo`,
  with that user's home-directory access and existing `sudo` permissions,
  instead of creating an isolated `tessera` system account.
- Let the Ubuntu installer choose between the safe `127.0.0.1` default and
  listening on every interface at `0.0.0.0`; non-interactive installs retain
  the localhost default.
- Let the Ubuntu installer optionally download the matching pinned LAME MP3
  encoder with `--with-lame` or an interactive prompt, while skipping it by
  default and preserving any existing companion when omitted.
- Fix `Ctrl+V` in a Terminal pane on macOS, where it reached neither the
  clipboard nor the application. It now arrives as `^V`, so a full-screen
  program that binds paste to `^V` receives it, matching Terminal.app. `Cmd+V`
  still pastes through the browser's paste event.
- Keep macOS `Cmd+V` from leaking a literal `v` into raw-mode terminal programs
  such as Claude Code. Tessera now stops that keydown before terminal input
  handlers see it without cancelling Chrome's trusted paste event; Windows and
  Linux `Ctrl+V` retain their existing path.
- Stop `Cmd`+letter typing its bare character into a Terminal pane on macOS.
  `Cmd+S` in a TUI editor inserted an `s` into the document instead of doing
  nothing; Command is a menu accelerator, and those keystrokes are now consumed.
- Stop losing an OSC 52 copy behind a browser clipboard permission prompt.
  Chrome leaves `clipboard.writeText()` pending — neither resolved nor rejected
  — until the prompt is answered, and a copy from a full-screen program arrives
  over the terminal socket with no keystroke attached, so it raises one. Tessera
  waited on that forever: the copy vanished with no error, and every later
  terminal copy queued behind it was never attempted. Writes now give up after
  1.5 seconds and take the fallback path, which lands the copy on the system
  clipboard without the prompt being answered at all, or reports "Clipboard
  blocked" when it cannot.
- Report "Nothing to copy" when a terminal copy finds no selection, instead of
  consuming the keystroke and doing nothing. Inside a mouse-aware program the
  message names both ways to copy there — hold `Shift` while dragging to select
  on the terminal's own layer, or use the program's own copy key. It clears
  itself after a few seconds, since nothing is broken and nothing needs
  answering. The Shift override is now documented in the README as well.
- Paste into a Terminal pane as a paste rather than as typing: the browser's
  paste event is now handled by Tessera and applied through the terminal, so
  applications that enabled bracketed paste receive the text bracketed and can
  undo a paste in one step. Bracketed paste markers inside the pasted text are
  removed.
- Copy out of a full-screen terminal program: OSC 52 clipboard writes are
  filtered out of the terminal stream and put on the system clipboard, so a copy
  inside a TUI editor can be pasted into other applications. Clipboard read
  requests are swallowed rather than answered.
- Fix pasting from another application into a Terminal pane: the platform's
  paste key is left to the browser's paste event, which ghostty-web reads
  without needing clipboard permission, instead of being consumed in favour of a
  clipboard read that browsers can deny.
- Report "Clipboard blocked" when a paste falls back to Tessera's own last copy,
  rather than silently pasting stale text.
- Coalesce terminal fits into one per frame while a pane is dragged or resized,
  and send the terminal's grid size only when it actually changes, instead of a
  `resize` frame per pointer move.
- Keep resize-heavy full-screen programs from stalling the Tessera page. The
  browser terminal still fits live while geometry changes, but the PTY now gets
  one final grid size after the layout settles instead of redrawing the program
  for every transient size; initial connections and reconnects remain immediate.
- Keep verbose commands such as parallel builds from monopolizing the browser
  thread. Terminal output is now parsed in ordered, bounded turns with regular
  yields for input, layout, and painting; large reconnect replays are split into
  small writes instead of entering Ghostty's synchronous parser all at once.
- Skip resending pane documents on workspace saves that did not change them, so
  moving a window no longer rewrites every open editor buffer.
- Give the Window List keyboard focus when it is opened from the command
  palette, so its arrow keys select rows instead of reaching the focused
  Terminal pane.
- Relay window-management shortcuts (`Ctrl+[`/`Ctrl+]` cycling, `Ctrl+K`,
  `Ctrl+L`, `Alt+F7`/`F9`/`F10`) out of Browser panes, so they still work while
  the embedded page holds keyboard focus.
- Add an Update action to the Windows and macOS tray menu with checking,
  up-to-date, failure/retry, and restarting states wired to the verified
  self-update lifecycle.
- Make Update Server service-aware on Ubuntu systemd installations. Tessera
  opens a foreground Terminal for interactive `sudo`, runs its existing
  transactional updater in a separate transient systemd unit, preserves the
  installed unit and listen address, restarts `tessera.service`, and reloads
  only after the expected version is healthy. The unprivileged HTTP process no
  longer attempts to replace the root-owned service executable directly.
- Keep the visually active window synchronized with real keyboard focus across
  every pane type, window navigation, drag/resize activation, and palette or
  window-list dismissal.
- Avoid redundant workspace saves when clicking an already-active, frontmost
  pane while still persisting real active-pane and stacking-order changes.
- Keep the old self-update process alive until a detached replacement confirms
  its server started, and report successor startup failures through the
  handoff instead of silently exiting after process creation. Run this handoff
  independently of the macOS tray event loop, which may not return after
  removing its tray item.
- Normalize Safari's context-menu-only macOS secondary clicks into one complete
  right-click for mouse-aware Terminal apps, while preventing latched
  ghostty-web selection without reserving right-click or removing an existing
  local selection.
- Always pair forwarded Terminal mouse presses with releases, including when a
  TUI changes mouse mode or macOS interrupts a secondary click with a context
  menu, preventing applications such as Fresh from remaining visually latched.
- Preserve Terminal selections when opening the context menu and support
  `Cmd+C`/`Cmd+V`, `Ctrl+Shift+C`/`Ctrl+Shift+V`, and `Shift+Insert` clipboard
  shortcuts without intercepting terminal `Ctrl+C`.
- Reconnect unexpectedly closed Terminal WebSockets with capped backoff,
  independently from the server-health recovery dialog.

- Add independent per-user Terminal and editor wheel sensitivity controls,
  applied immediately across terminal scrollback/TUI input and Worksheet/Text
  Editor scrolling.
- Make self-update recovery wait for the expected new server version, tolerate
  a dropped restart acknowledgement, and restore the reconnect modal instead
  of leaving the browser client locked in a stale restarting state.
- Fix LAME 3.100's native MinGW `langinfo.h` regression with the historical
  MSYS2 source patch and an executable version check in the release job.
- Stabilize the Windows run-manager persistence test by waiting on the run's
  completion signal with adequate shared-runner process-startup headroom.
- Dismiss the File Browser upload progress row shortly after successful
  completion while keeping failed-transfer summaries visible.
- Add streamed multi-file upload, drag-and-drop progress, overwrite
  confirmation, and range-capable attachment downloads to File Browser panes.
- Log each distinct web client to stdout once per server process using its
  resolved IP and a short process-salted fingerprint.
- Add a global server-connection monitor and accessible recovery modal with
  Reconnect, Refresh Page, offline detection, and user-confirmed reload after
  background recovery; intentional self-update restarts remain suppressed.
- Add same-origin protection for browser mutations and Terminal WebSockets
  while retaining localhost, literal-IP intranet, and origin-less local-client
  access.
- Add opt-in immediate-proxy trust with strict single-hop `Forwarded` and
  `X-Forwarded-*` validation.
- Add CSP and related security response headers, HTTPS-only conservative HSTS,
  bounded per-client API rate limiting, request IDs, and opt-in redacted SQLite
  audit events with configurable retention.
- Permit WebAssembly compilation required by the bundled Terminal renderer in
  CSP and loading its embedded WASM data URL without enabling general
  JavaScript evaluation or external connection targets.
- Add one persisted host-wide Audio station with shared file, direct HTTP(S),
  and linked-Terminal sources.
- Add versioned audio state/control/stream APIs, immediate SSE snapshots, local
  file ranges, cancellable URL proxies, and terminal MP3 fan-out.
- Expose live PTY process IDs and stop linked capture when its Terminal closes.
- Supervise the external capture-helper protocol and a 192 kbps LAME encoder,
  including readiness timeouts, bounded listener queues, soft capability
  failures, and graceful/forced process shutdown.
- Add the Audio pane, `New Audio` command (`NA`), global transport controls,
  browser-local volume/mute, seeking, terminal linking, and autoplay recovery.
- Extend releases and self-update with pinned LAME 3.100 companion assets,
  license/source publication, transactional rollback, and legacy companion
  bootstrap.
