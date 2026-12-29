# Task 342: Login Tab navigation

Status: complete (automated checks, physical iPad verification pending) (2026-12-26).

## Request

Tab does not move between fields on the login screen.

## Scope

- Restore Tab and Shift+Tab navigation on the login page and in the
  workspace reauthentication dialog. Preserve password autofill and submission.
- Approval: user confirmed both forms after reporting a physical iPad keyboard.

## Acceptance criteria

- [x] Tab moves from Name to Password and Shift+Tab moves back.
- [x] Skip hidden and disabled fields and keep other controls reachable.
- [x] Enter still submits and sign-in keystrokes stay out of the terminal.

## Verification

- Run focused Node sign-in tests, go test ./internal/httpapi and git diff --check.
- Check browser keyboard behavior where available and record pending device checks.

## Implementation notes

- The standalone form relies on browser focus behavior. The workspace dialog
  stops key propagation. Confirm the affected environment during investigation.
- Both forms now use web/assets/sign-in-focus.mjs to move through rendered,
  enabled controls. The dialog wraps internally. The standalone page keeps
  browser navigation at its boundaries. Enter and autofill remain native.
- Updated docs/sign-in.md and CHANGELOG.md.
- node --test web/sign-in*.test.mjs passed 15 tests. node --test web/*.test.mjs
  passed all 1,211 tests. go test ./web ./internal/httpapi and git diff --check passed.
- Playwright WebKit with an iPad Pro profile passed simulated Tab, Shift+Tab
  and Enter checks on the login form extracted from the template and the
  actual recovery dialog with mocked pages. The dialog kept keydown events
  from bubbling to the document. Submission was intercepted before network
  access. No physical iPad or live server test was performed.
