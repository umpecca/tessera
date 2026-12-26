# Task 218: Windows shifting up after switching full-screen terminals

Status: fix in place, waiting on the iPad check

## Report

In the Home Screen web app on the iPad with a Magic Keyboard, switching
between full-screen terminal windows with the keyboard shortcut sometimes
shifts everything up. A button shows at the bottom left; tapping it puts
everything back.

## Findings

- Not reproduced in headless Chrome, desktop or iPad emulation: switching
  three maximized terminals with Ctrl+] and from the window list left the
  page, body, board and visual viewport unscrolled, and the window-list
  button hidden.
- A terminal takes input through a `contenteditable` element. With a
  hardware keyboard, iPadOS shows its shortcut bar while an editable element
  has focus, and Safari scrolls the page to keep the caret clear of it (or of
  the on-screen keyboard), even though the workspace is not scrollable.
  Full-screen windows reach the bottom of the screen, which is why they
  shift. Tapping the bar (most likely the button at the bottom left: nothing
  of Tessera's sits there, and the window-list button is bottom right and
  hidden while a full-screen window is active) moves focus off the terminal,
  and Safari scrolls back.
- Tessera already undid one such scroll, of the board, but only when
  maximizing and only in the Operator theme.

## Changes

- `web/app.js`: `pinWorkspaceScroll` puts the page and the board back at
  their origin whenever either scrolls, or the visual viewport scrolls or
  resizes. Maximizing uses it in every theme.

The bottom rows of a full-screen terminal can now sit under the shortcut
bar or on-screen keyboard instead of the whole workspace moving up. Sizing
the workspace to the visible area would avoid that but resize the terminal
whenever the bar comes and goes.

## Validation

- `web/operator-theme.test.mjs`: maximizing resets a scrolled board in
  Operator and Studio; the pin resets the page and the board, and does
  nothing when neither is scrolled.
- Headless Chrome, a built binary: the page scrolled 80px and the board 50px
  from script were both back at 0 within one event.
- Full JavaScript suite passes.
- Not yet tried on the iPad, where the bug happens.

## Native iPad follow-up (2026-12-18)

Status: implemented, pending physical iPad verification. User approved native hardware keyboard handling on 2026-12-18.

The keyboard button sometimes appears and shifts the workspace upward. Investigate hardware keyboard input while a terminal has focus. Limit suppression to native iPad terminal input with an attached keyboard. Keep touch typing available on disconnect and preserve ordinary form input and web clients.

- [ ] Keep the workspace stable and request suppression of the keyboard UI during hardware typing.
- [ ] Verify keyboard transitions and normal terminal input, including shortcuts.
- [x] Run affected web tests, Swift checks and an iPad build. Record physical iPad checks separately.

The existing scroll reset cannot reverse a native resize. The workspace ignores container insets only. Terminal typing still uses editable WebKit content. The precise trigger needs device verification.

### Implementation and verification

- Native GameController keyboard state is supplied at document start and refreshed on connect, disconnect and workspace resume. The native web bridge notifies open terminals. New terminals read the current state. Both editable surfaces request inputmode=none while attached and restore their prior modes on detach or disposal, including transitions during selection. No global keyboard inset override, so forms retain keyboard avoidance.
- Rebuilt the checked-in terminal bundle with `node scripts/build-web.mjs`. Updated apple/README.md and CHANGELOG.md. Deploy both app and server.
- `node --test web/native-app.test.mjs web/terminal-selection.test.mjs` passed 42 tests, including mocked keyboard transitions. `node --test web/*.test.mjs` passed 1,206 tests including shortcut coverage. `git diff --check` passed.
- `xcodebuild -project apple/Tessera.xcodeproj -scheme Tessera -destination 'generic/platform=iOS Simulator' -derivedDataPath /private/tmp/tessera218-build build CODE_SIGNING_ALLOWED=NO` passed after moving notification listeners onto the workspace to resolve a SwiftUI type-check timeout. `swift test --package-path apple/TesseraCore --scratch-path /private/tmp/tessera218-swift` passed 37 tests.
- Xcode reports the installed CoreSimulator framework is too old. No simulator UI or physical iPad run. Still verify full-screen terminal switches, foreground return, hardware typing and shortcuts, no floating button or upward shift, form input and touch typing after detach on an iPad.
