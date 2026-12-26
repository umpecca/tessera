# Task 341: Open local HTML files in Browser panes

Status: implemented, pending Windows CI (2026-12-26).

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

## Windows follow-up (2026-12-25)

- Release run 51871635919 failed in TestBrowserHostHTML on Windows. Reopened within the approved absolute path and file URL scope.
- [x] Convert Windows drive paths to standard file URLs in the address bar and test, and decode them on Windows without accepting UNC paths.
- Browser entry converts drive paths to slash-separated file URLs. The Windows handler strips the URL's leading slash before converting to native separators. The HTTP test now builds a standard URL on both platforms.
- `node --test web/*.test.mjs` passed all 1,208 tests. `go test ./internal/httpapi` passed on macOS. `GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go test -c -o /dev/null ./internal/httpapi` and `git diff --check` passed.
- [ ] Run TestBrowserHostHTML on a native Windows runner with the fix. The existing v1.18.1 tag points to the original code.
