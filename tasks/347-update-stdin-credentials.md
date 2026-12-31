# Task 347: Preserve stdin sign-in across self-update

Status: complete (2026-12-29).

## Request

Fix the replacement startup failure reporting an invalid CLI password after an update.

## Scope

- Preserve the active CLI admin account for self-update when launched with `-password-stdin`. Hand off the existing hash privately without storing plaintext or modifying saved accounts.
- Keep ordinary startup validation and update failure recovery intact. Update README and changelog.
- Approval: user confirmed implementation.

## Acceptance criteria

- [x] A replacement starts with exhausted original stdin and accepts the same credentials, including across repeated updates.
- [x] Missing or invalid credentials still fail closed. No new credential exposure in arguments, environment, logs or persistent settings.
- [x] Regression tests cover the replacement handoff and documentation describes the behavior.

## Verification

- The first sandboxed run blocked loopback listeners. With listener access, `go test -count=1 ./internal/auth ./internal/update ./cmd/tessera` passed on darwin/arm64. A subprocess test consumed a single password line, spawned two successive replacements, checked the same admin password in each and checked for credentials in arguments, environment and output. Invalid handoff tests passed.
- `GOOS=windows GOARCH=amd64 go test -c -o /dev/null ./internal/update` passed (compile only). No live release update or Windows runtime test was performed.
- `git diff --check` passed.

## Implementation notes

- The supplied macOS arm64 launcher pipes a single password line to `-username jaxdad -password-stdin`. Keep that script compatible.
- Startup consumes one line. Replacement inherits the original flags and stdin, so it attempts to hash an empty password at EOF. Restoration reuses the original in-memory account.
- For stdin launches only, pass the validated Argon2id hash via a bounded anonymous pipe as replacement stdin. The readiness and input markers distinguish this from ordinary startup. Reuse the auth parser and reject invalid handoffs before startup. Updated README and CHANGELOG.md.
- An already running older binary cannot send the hash. One manual restart may be needed to switch to a fixed build.
