# Task 343: Sign-in Caps Lock warning

Status: complete (2026-12-26).

## Request

Warn about Caps Lock when typing a password with a physical keyboard.

## Scope

- Show a nonblocking warning at the password field on both Tessera sign-in forms.
- Approval: user selected the proposed Caps Lock warning and directed implementation.

## Acceptance criteria

- [x] Show an accessible warning when the browser reports Caps Lock on.
- [x] Clear the warning when off or leaving the password field.
- [x] Preserve keyboard navigation and sign-in behavior.

## Verification

- Run focused and full Node tests, web and HTTP API Go tests and git diff --check.
- Exercise both forms in WebKit and distinguish simulated from hardware checks.

## Implementation notes

- Use keyboard modifier state only. Never inspect password text.
- Added a shared status message below Password on the login page and in
  the recovery dialog. Keydown and keyup update it only when the reported
  state changes. Blur clears it. Updated sign-in docs and the changelog.
- node --test web/sign-in*.test.mjs passed 16 tests. node --test web/*.test.mjs
  passed all 1,212. go test ./web ./internal/httpapi and git diff --check passed.
- Playwright WebKit with an iPad profile and mocked modifier states passed
  on both forms, including clearing on blur, Tab navigation and Enter submit
  events. Actual Caps Lock reporting on physical iPad hardware remains unverified.
