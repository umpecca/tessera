# Task 345: IBM VGA 8x16 font

Status: complete (2026-12-26).

## Request

Add IBM VGA 8x16 from https://int10h.org/oldschool-pc-fonts/ as a font option.

## Scope

- Approval: user explicitly requested this specific font and source as a selectable option.
- Use the existing offline font registry and settings, preserving other choices and defaults.

## Acceptance criteria

- [x] Bundle an unmodified 8x16 web face and its attribution and license.
- [x] Select, load and persist the font with existing symbol fallback.
- [x] Document the font and verify its 16px metrics.

## Verification

- Check upstream archive, focused and full web tests, store and embed Go tests,
  browser loading and metrics, git diff --check.

## Implementation notes

- Prefer the square-pixel Plus face for extended Unicode.
- Official v2.2 web ZIP matched published MD5 614e7eb1541cff3e6a163df43c0ad6da.
  Bundled WebPlus_IBM_VGA_8x16.woff unchanged with VileR attribution and
  LICENSE.TXT. Added ibm-vga-8x16 to CSS, browser and store registries,
  smoke coverage, docs, architecture and changelog. Bold is synthesized.
- node --test web/terminal-font*.test.mjs web/settings-font.test.mjs passed
  50 tests. node --test web/*.test.mjs passed 1,222. go test ./internal/store
  ./web and git diff --check passed.
- A targeted Playwright WebKit check against an isolated embedded server
  verified settings, reload and terminal canvas font on desktop and emulated
  iPad. At 16px, M, i, 0, horizontal line and block all measured 8px wide at
  weights 400 and 700. No physical iPad or full smoke script run.
