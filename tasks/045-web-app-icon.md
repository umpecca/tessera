# Task 045: Web app and tray icon

Status: implemented, pending iPadOS verification (2026-12-26 follow-up).

Use `C:\Users\Administrator\Downloads\tessera.png` as Tessera's web
application icon and installed home-screen icon.

## Requirements

- Generate optimized 180px, 192px, and 512px PNG variants from the supplied
  source image.
- Use the new artwork for the browser favicon and Apple touch icon.
- Use the new artwork for the standard and maskable icons in the web app
  manifest so installed/home-screen launches display it.
- Preserve the source artwork's proportions and transparency while resizing.
- Ensure icon URLs invalidate previously cached icon artwork.
- Use the supplied artwork for the Windows and macOS tray/menu-bar icon.
- Package multiple Windows ICO resolutions so the tray can select a crisp size
  for the current display scale.
- Add or update focused checks for icon dimensions and manifest/HTML wiring.

## Verification

- Inspect the generated icon variants visually and verify their pixel sizes.
- Validate the manifest and HTML icon references.
- Verify the Windows ICO directory contains the expected resolutions.
- Run the relevant Go/web tests and `git diff --check`.

## Implementation summary

- Generated optimized 180px, 192px, and 512px RGB PNG variants from the
  supplied 1254px source using high-quality Lanczos resampling.
- Added a dedicated 512px maskable manifest variant using the same artwork.
- Updated the browser favicon, Apple touch icon, and web app manifest to use
  new `tessera-app-icon-*` filenames, invalidating cached legacy artwork.
- Added a multi-resolution Windows ICO and pointed the macOS tray at the new
  192px PNG artwork.
- Added embedded-asset tests covering PNG decoding and dimensions, HTML icon
  references, manifest JSON parsing, and standard/maskable icon declarations.
- Visually inspected the generated 192px icon, verified all nine ICO
  resolutions, and passed focused desktop/web/API tests, `go test ./...`, and
  `git diff --check`.

## HTTPS iPadOS Home Screen follow-up (2026-12-26)

User clarified with a screenshot that the HTTPS Home Screen shortcut on
iPadOS shows a plain white T. Use the existing approved blue-purple artwork
on the sign-in page and workspace, including Safari's root icon paths.
Keep native apps unchanged.

- [x] Both pages advertise the same fresh Apple touch icon URL.
- [x] Root touch icon requests work before sign-in over HTTP and HTTPS.
- [x] Verify embedded assets and HTTP handlers with Go tests and git diff --check.
- [ ] Confirm the saved icon on a physical iPad.

The workspace and login page now link to /apple-touch-icon.png. Both that
path and /apple-touch-icon-precomposed.png serve the existing 180px artwork
instead of returning HTML or redirecting to login. Versioned the manifest
PNG URLs to refresh cached artwork. The desktop ICO change was dropped
after the iPadOS clarification.

- go test ./web ./internal/httpapi passed with local test listeners enabled
  after a sandbox bind denial. Handler tests use simulated HTTP and HTTPS
  requests and compare the response bytes with the embedded PNG.
- git diff --check passed.
- Pending physical verification with Safari > Share > Add to Home Screen
  on the updated HTTPS server. The cause of the fallback letter is unconfirmed.

## Version the Apple touch icon (2026-12-31)

Status: implemented, pending physical iPad verification. User approved linking to `/apple-touch-icon.png?v=3`
to give Safari a fresh URL while retaining the existing unversioned paths.

- [x] Workspace and sign-in HTML advertise the same versioned icon.
- [x] Versioned and original icon URLs serve the same public PNG over both schemes.
- [x] `go test -count=1 ./internal/httpapi ./web -run Icon -v` and `git diff --check` passed. Simulated requests returned identical embedded PNG bytes.
- [ ] Confirm a newly installed HTTPS shortcut on a physical iPad after deployment.

Updated the remote access troubleshooting URL and changelog. No icon artwork or server routing changes.
