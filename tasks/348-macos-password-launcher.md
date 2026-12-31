# Task 348: Add a macOS password launcher

Status: complete (2026-12-29).

## Request

Add the user's one-line password launcher as a reusable script in the repository.

## Scope

- Add executable `scripts/start-tessera-macos.sh` for `./tessera-darwin-arm64` with a hidden password prompt, stdin delivery and the supplied bind address.
- Prompt for the DNS hostname and default the username to the current macOS account to avoid publishing personal settings. Allow explicit `-allow-http-sign-in` for the user's existing setup.
- Document usage in README and changelog. Leave server code unchanged.
- Approval: user requested adding the supplied script and chose an interactive DNS prompt in response to the scope question.

## Acceptance criteria

- [x] The script supports the supplied invocation without embedding personal identifiers or passwords.
- [x] It preserves password characters, reports launcher failure and handles cancelled input.

## Verification

- Both scripts passed `bash -n`. `scripts/start-tessera-macos.test.sh` passed with a stub executable, including argument and password preservation, failure status and cancelled input. `git diff --check` passed. A Python PTY smoke test verified hidden password entry with a stub. No live server was launched.

## Implementation notes

- A separate launcher is outside the scope of the completed updater fix in Task 347.
- Added the launcher, shell regression test, README usage and changelog. Optional TESSERA_USERNAME overrides the macOS username.
