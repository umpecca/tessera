# Task 299: Send Ctrl+Enter from the native iPad terminal

Status: complete (2026-12-04). Physical iPad verification pending.

## Request

Forward hardware Ctrl+Enter from the native iPad app so terminal programs can
use it as a shortcut distinct from Enter.

## Scope

- Capture Ctrl+Return in the iPad app and route it through the focused terminal's
  existing key handling. Keep the negotiated terminal keyboard protocols and
  provide a distinct Ctrl+Enter sequence in the native app's default mode.
- Approval: the user directly requested implementing this native iPad shortcut.

## Acceptance criteria

- [x] Ctrl+Enter targets the focused iPad terminal and sends one distinct key
  press in ordinary mode, Kitty mode, and xterm modifyOtherKeys level 2.
- [x] Plain Enter keeps its current behavior. The shortcut does not send to the
  terminal when a workspace dialog or unrelated input owns focus.
- [x] Update iPad documentation and the changelog.

## Verification

- `node --test web/native-app.test.mjs web/terminal-keyboard.test.mjs web/terminal-entry.test.mjs web/terminal-kitty-keyboard.test.mjs` passed (75 tests).
- `node --test web/*.test.mjs` passed (1,153 tests).
- `xcodebuild -project apple/Tessera.xcodeproj -scheme Tessera -configuration Release -destination 'generic/platform=iOS' -derivedDataPath /private/tmp/tessera-299-device-release CODE_SIGNING_ALLOWED=NO build` passed with the installed Xcode selected.
- `node /private/tmp/tessera-299-smoke.ttJq1o/native.mjs` passed using AXe 2.2.0
  to inject HID events into a disposable iPad Pro simulator running iPadOS 27.2.
  A WKWebView fixture received plain Return and recorded exactly one native
  Ctrl+Return command. Earlier XCTest key injection failed to deliver the
  modified keystroke, so the temporary XCTest case was removed.
- `node /private/tmp/tessera-299-smoke.ttJq1o/smoke.mjs` passed against a real
  Tessera server and terminal in headless WebKit with the native iPad flag.
  The terminal WebSocket sent `CSI 13;5u` in default and Kitty modes and
  `CSI 27;5;13~` in xterm modifyOtherKeys mode. Plain Enter sent carriage
  return and the bridge rejected the shortcut after the terminal lost focus.
- `git diff --check` passed.
- Pending physical verification with an iPad hardware keyboard and the user's
  terminal programs.

## Implementation notes

- Task 289 implemented xterm modifyOtherKeys in the terminal engine. This task
  covers the native iPad keyboard path.
- The native command checks workspace focus before routing Ctrl+Enter to the
  existing terminal input path. The default sequence is `CSI 13;5u`, and the
  active keyboard protocol takes precedence.
