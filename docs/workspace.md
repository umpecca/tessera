# Workspace

Tessera presents a full-window desktop where panes can overlap and retain
their geometry, z-order, title, working directory, font size, and content.

Draw a new window by left-dragging empty desktop space, or hold the middle
mouse button and drag over any pane, including Browser content. Release to
choose the window type. A simple middle click creates nothing; Escape cancels
the outline. Left clicks inside existing panes keep their normal behavior.

## Pane types

Current pane types:

- **Terminal:** a persistent PTY terminal using ConPTY on Windows and a Unix
  PTY on macOS/Linux. Terminal sessions retain bounded scrollback while the
  server process remains alive.
- **Browser:** a sandboxed view of an HTTP(S) development server on the Tessera
  host. Enter a loopback address such as `localhost:8080`; Tessera forwards the
  page, assets, forms, fetches, redirects, and hot-reload WebSockets through its
  existing listener without exposing the development-server port. Service
  workers, strict origin assumptions, and complex authentication may require
  project-specific configuration. Open **Browse Local Port Help** from the
  command palette (`BL`) or use the network icon in a Browser pane for an
  interactive guide and launcher.
- **VNC:** an interactive remote desktop powered by the bundled noVNC client.
  Enter a DNS name, IPv4 address, or bracketed IPv6 address with an optional
  port, then choose **Connect**. The target and display preferences persist,
  but credentials remain only in the current browser page and connections are
  never restored automatically.
- **RDP:** a Windows-style remote desktop powered by the bundled IronRDP
  client. Enter a host with an optional port (3389 by default) and choose
  **Connect**. Tessera shows the server's certificate for you to trust before
  asking for a user name, optional domain and password. The target, user
  name, domain and trusted certificate persist; Tessera never saves the
  password. Your browser's password manager can, if you let it: the sign-in
  form is marked up for it, and Chrome and Edge are offered the login once it
  works, named with its server, since browsers keep logins per website rather
  than per RDP server.

## Windows and commands

- Drag empty space to create a pane; move and resize panes directly.
- Hold `Shift` while drawing or resizing to constrain to a square.
- Minimize, maximize, restore, dock, rename, and destroy panes.
- Use the Deskbar to list, focus, and restore open panes.
- Use `Ctrl+K`/`Cmd+K` to search commands, pane types, sessions, themes, and
  open windows. Exact shortcut codes appear first. Use ↑/↓ to select a result
  and Enter to run it; typing never runs a palette command automatically.
  Escape, or Backspace with the search field empty, closes it.
  Small outline icons identify actions and window types without replacing their
  labels, hints or shortcut codes.
  Search aliases include `preferences` for Settings, `rename` for Set Window
  Title, and `close` for Destroy Window.
- Use `Ctrl+;`/`Cmd+;` for the **Session List**: your sessions, most
  recently opened first, with the current session highlighted. Releasing
  Ctrl or Cmd after one tap keeps that session highlighted. Use
  ↑/↓ and Enter, or click a row. Escape, Backspace or a fresh `Ctrl+;` closes it.
  To cycle, keep Ctrl or Cmd held and tap `;` again. Each extra tap moves
  forward one session from the current one, wrapping at the end. Release
  the modifier to switch, or press Escape first to cancel.
  **Manage...** opens the Sessions dialog to create, rename and destroy
  sessions.
- Run **Screensaver** from the command palette to fill the screen with a
  slowly shifting mosaic, Matrix-style digital rain and a tile clock. Any
  key, click, tap or mouse movement returns to the workspace. It doesn't
  lock anything.
- Run **Polygon Screensaver** for an ASCII one instead: two four-cornered
  outlines drift, bounce off the screen's edges and pass through each other,
  each trailed by fading copies of itself, with `*` where they cross. It is
  drawn in the terminal font and the default terminal colors (**Settings →
  Terminal → Colors**), at the default terminal text size, and returns to the
  workspace the same way. With reduced motion it moves slowly.
- Cycle active panes with `Ctrl+]` and `Ctrl+[`.
- Move the active window earlier/later with `Ctrl+Shift+Up`/`Ctrl+Shift+Down`
  (`Cmd+Shift+Up/Down` on macOS). Open **Window List** with `Ctrl+L`/`Cmd+L`
  and drag a row by its grip or name to a new position, or use its ↑/↓ buttons.
  You can also select a row with arrow keys and use
  `Ctrl+Up/Down`/`Cmd+Up/Down` to reorder it. Shift also works inside the list.
  Enter opens the highlighted window. Escape or Backspace closes the list.
  To cycle in list order, keep Ctrl or Cmd held and tap `L` again for each
  step. Release the modifier to open the highlighted window, or press
  Escape first to cancel.
- Choose a theme, default pane font size, per-session background image, and
  Terminal wheel-scroll speed.
- Persist the active pane and complete workspace document to SQLite.
- Checking a terminal on your phone and putting it away leaves the saved
  desktop alone. Backgrounding flushes pending edits only. When you return,
  a clean desktop can pick up moved or resized windows and newly appended
  terminals without replacing the running panes.
- If two clients make incompatible changes, **Newer Workspace Available**
  pauses autosave. **Keep Working Without Saving** leaves terminals usable.
  To resume saving, reload the latest workspace. Reloading discards unsaved
  layout changes on this device.
- A brief reconnect stays quiet. After a second a small indicator appears,
  followed by **Reconnecting…** at five seconds, **Retry** at 15 seconds and
  troubleshooting guidance at 30 seconds. Recovery clears the indicator
  without a page reload. Sign-in and required updates can still prompt you.
- If you see **Input paused · not sent**, wait for the connection to return
  and check the prompt before typing again. Tessera does not replay keystrokes
  or paste commands after a disconnect. A phone draft stays in the compose
  field if the send is refused.
- **Copy diagnostics** in Settings includes the latest recovery trigger,
  elapsed milliseconds to reach the host, active terminal readiness, its
  first subsequent paint and all participating terminal attachments. It also
  reports replaced sockets, replay bytes, snapshot resets and whether this
  page loaded via reload. Missing measurements are null. These figures
  describe terminal recovery, not the readiness of a remote desktop.
- Reconnect an unexpectedly closed Terminal WebSocket automatically without
  treating that pane transport failure as a server outage.

Window order saves with each session and is shared by keyboard cycling, the
window switcher, Window List, Deskbar, and window menus. Focusing a window keeps
this order. Reordering preserves window positions, stacking, and contents;
minimized windows keep their place and can be moved in the list. Cycling skips
minimized windows. New windows append, and reorder controls stop at the ends.

## Keyboard navigation in dialogs

Press **Tab** to move forward or **Shift+Tab** to move backward through the
visible, enabled controls in the frontmost dialog. Focus wraps at either end.
Press **Enter** on a focused button to activate it.

In **Create Session** and **Rename Session**, Tab moves from the name field to
**Cancel**, then to **Create** or **Rename**. **Destroy Session** opens on
**Cancel**. Press Tab once to focus **Destroy**.

In **Sessions**, type a name including spaces, use **↑** and **↓** to select
a result, then press **Enter** to switch. With **Rename** or **Destroy**
focused, the arrows move to the same button in another row. **Escape** or
**Cancel** returns you to the button that opened the dialog. Press **Escape**
again to leave Sessions and resume typing in the active pane.

Closing **Help**, **Set Window Title**, or a session dialog opened directly
from the command palette also returns focus to the active pane.

## Settings

Open **Settings** from the Deskbar or command palette. A category sidebar on
desktops and iPads keeps each page focused; narrow screens use a **Category**
picker instead. The pages are **Appearance**, **Fonts**, **Terminal**,
**Input & Shortcuts**, **Clipboard**, **Performance**, **Sign-in & Devices**,
**Advanced**, and **Diagnostics**. All existing settings keep their original
account/browser/device scope and save behavior. Choosing a category does not
change any preference.

The dialog remembers its category while the page remains open, preserves focus
and per-category scroll through edits, and returns focus when closed. Keyboard
users can navigate the sidebar with arrow keys/Home/End; Tab stays inside the
dialog and Escape closes it. Diagnostics runs only while its page is selected.

## Themes

Choose **SGI IRIX** under **Settings → Appearance → Theme → Current** for
an Indigo Magic–inspired blue gradient desktop, beveled gray controls and
lavender title bars on active windows. The raised bar at the left opens the
window menu. The small and large squares at the right minimize and maximize.
Double-click the title to maximize or press **Alt+F10** to restore.
Custom background images, fonts and terminal colors stay in place.

Choose **Operator** under **Settings → Appearance → Theme → Current** for charcoal surfaces,
mint accents, a softly lit active pane, and dotted title-bar grips. Windows stay
movable and resizable, with 32px desktop title bars (48px for touch), ordinary
titles for new panes, and minimize, maximize/restore, and close controls. The
title bar, border, and shadow disappear when maximized, matching OLED Terminal;
use **Alt+F10** or **Maximize / restore** in the command palette to restore it.
Double-left-click a window title bar to toggle maximize/restore.
Closing a live terminal confirms ending its shell. Existing titles and terminal
color preferences are preserved.
**Wobbly windows** in the same section adds gentle whole-window tilt and stretch
while dragging. It is saved per browser, does not change window or terminal
dimensions, and is disabled by reduced motion or **Older Mac** mode.

## Users and named sessions

Without `-users`, Tessera creates named sessions for a synthetic `default`
user. With `-users`, the first screen presents the configured roster:

```powershell
go run ./cmd/tessera -users alice,bob,carol
```

Each user can create, rename, switch, and delete named desktop sessions.
Sessions have stable routes of the form:

```text
/users/{user}/sessions/{session}
```

Browser Back/Forward switches session routes. When you switch sessions,
Tessera saves pending changes and requests the next workspace and its
activation together. The current workspace stays usable while the request
runs. Tessera saves any further edits before replacing the panes.

Each session owns its panes,
background, running commands, and terminals; theme, default font, terminal
color mode, and terminal `TERM` settings are shared at the user level. The
`TERM` value applies when a new terminal process is created; existing
terminals keep their original environment. Destroying a session stops only
that session's running commands and terminals, and the final session cannot be
deleted.

The selected user is remembered in browser storage. This is convenience and
state separation only, not authentication or authorization.
