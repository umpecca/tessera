# Task 344: SGI IRIX theme

Status: complete (2026-12-26).

## Request

Add a selectable SGI IRIX theme to Tessera.

## Scope

- Create an Indigo Magic inspired workspace with a blue desktop, gray
  beveled controls, full-width title bars and distinct active window colors.
- Style panes, menus, Deskbar and settings with existing Tessera controls.
  Preserve user backgrounds, font choices, terminal colors and other themes.
- Approval: user confirmed the proposed theme. Proceeding with implementation.

## Acceptance criteria

- [x] SGI IRIX appears in theme settings and persists across reloads.
- [x] Desktop and touch layouts have legible controls and clear active states.
- [x] Switching themes preserves pane usability and terminal preferences.

## Verification

- Run focused theme and startup tests, node --test web/*.test.mjs and
  git diff --check. Review desktop and iPad-sized browser screenshots.

## Implementation notes

- Use original CSS styling and existing controls.
- Registered sgi-irix in preferences and the early startup cache. Added
  theme-specific CSS, shared the internal title bar geometry with Operator
  and updated workspace documentation and the changelog.
- node --test web/operator-theme.test.mjs web/startup.test.mjs passed 17 tests.
  node --test web/*.test.mjs passed 1,220 tests. git diff --check passed.
- Headless WebKit on an isolated local server verified selection and reload,
  opening the window menu, maximize and keyboard restore at 1000x690 and
  1100x820 with iPad touch emulation. Reviewed desktop and touch screenshots.
  Verified switching from Studio, terminal background retention, and simulated
  a custom background and inactive pane in the DOM. No physical iPad check.
