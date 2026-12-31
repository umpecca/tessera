# Task 354: New Session label

Status: complete (2026-12-31).

## Request

Match the wording of New Window in the web app.

## Scope

- Approval given in the user's explicit request to change "create session" to "new session". Update that exact label on the Sessions button, dialog title and palette command, along with docs and tests. Keep the Create confirmation and session behavior unchanged.

## Acceptance criteria

- [x] The web UI consistently shows New Session and opens the same dialog.
- [x] The command remains searchable with its previous wording.

## Verification

- Run web tests and the Chromium and WebKit foreground focus smoke test against a fresh build.

## Implementation notes

- Retain the old palette search phrase as an alias.
- Updated the Sessions button, heading, palette label, workspace guide and changelog. The confirmation remains Create.
- `node --test web/command-palette.test.mjs` passed all 6 tests, including the ranking check for both names. `node --test web/*.test.mjs` passed all 1,239 tests.
- `go build -o /private/tmp/tessera349.HiN25k/tessera354 ./cmd/tessera`, `go test ./web` and `git diff --check` passed.
- `node scripts/foreground-focus-smoke.mjs --binary=/private/tmp/tessera349.HiN25k/tessera354 --playwright=/private/tmp/tessera349.HiN25k/node_modules/playwright/index.mjs --output=/private/tmp/tessera349.HiN25k/results354` passed all six Chromium and WebKit runs against an isolated server, including the new heading check. Home Screen and native modes were simulated. No physical iPad check.
