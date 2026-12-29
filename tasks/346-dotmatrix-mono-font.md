# Task 346: DotMatrix Mono font

Status: complete (2026-12-28).

## Request

Add the font from https://github.com/Gissio/font_DotMatrix as a choice in Tessera.

## Scope

- Approval: user explicitly directed adding this font as a choice.
- Use standard-width DotMatrix Mono for the existing application and terminal font setting.
  Bundle regular and bold WOFF2 with the upstream license. Preserve defaults and fallback.

## Acceptance criteria

- [x] Both faces and license are available offline.
- [x] Settings offers DotMatrix Mono and the choice persists on desktop and phone.
- [x] Verify consistent monospace metrics, update documentation and changelog.

## Verification

- Focused font tests, full web suite, Go store and web tests, browser selection,
  reload and canvas checks, git diff --check.

## Implementation notes

- Use the non-ligature family to match terminal cell rendering.
- Bundled unchanged GitHub files from Gissio/font_DotMatrix, verified against
  blob IDs 91b9a00f91502231fa7e297af26bbbe80a2d2e9d (regular),
  4e040805e2bc43c70033c8eea1649b99d891605f (bold) and
  3e4819772e951f506beaef866987e8423ecb9343 (OFL.txt).
- Registered dotmatrix-mono in the browser, CSS and store. Updated smoke
  coverage, regression tests, terminal and development docs and changelog.
- node --test web/terminal-font*.test.mjs web/settings-font.test.mjs passed
  52 tests. node --test web/*.test.mjs passed 1,224. go test ./internal/store
  ./web, node --check scripts/frontend-smoke.mjs and git diff --check passed.
- On an isolated server, Playwright WebKit desktop and iPad emulation
  confirmed selection, reload and terminal canvas use. A first check assumed
  exactly 12px at 20px. The measured advance was 11.943px. Retested at
  14, 16 and 20px, requiring identical widths across both weights and M,
  i, 0, horizontal line and full block. All passed. No physical iPad or
  full frontend smoke run.
