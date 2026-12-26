# Task 341: Open local HTML files in Browser panes

Status: complete (2026-12-22).

## Request

Open local HTML files directly in the Tessera Browser pane.

## Scope

- Accept absolute paths and file URLs for HTML files on the Tessera host.
- Preview in the sandbox, support reload and relative web assets within the file's directory, and retain loopback browsing.
- Approval: user selected the Tessera host scope.

## Acceptance criteria

- [x] Open and reload a local HTML page with relative assets.
- [x] Reject unsupported paths and prevent access outside the preview directory through asset requests.
- [x] Document usage and preserve existing development server behavior.

## Verification

- `node --test web/browser*.test.mjs` passed all 15 focused tests.
- `node --test web/*.test.mjs` passed all 1,208 tests.
- `go test ./internal/httpapi` passed with Go cache access after the sandbox blocked the first attempt. HTTP recorder tests cover reload, relative CSS, sandbox headers, path and symlink boundaries, unsupported files, methods and session removal.
- Scoped `git diff --check` passed. No manual live browser or device check performed.

## Implementation notes

- Browser address entry accepts absolute host paths and file URLs. Terminal links and frame messages retain their loopback restrictions.
- Browser sessions pin the containing directory with os.Root, serve selected web file types read-only and reuse the sandbox and reload controls. The workspace retains the entry URL.
- Updated the README, Browser pane documentation and changelog.
