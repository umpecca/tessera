#!/bin/bash
set -eu

launcher="$(cd "$(dirname "$0")" && pwd)/start-tessera-macos.sh"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cd "$work"
cat > tessera-darwin-arm64 <<'STUB'
#!/bin/bash
set -eu
[[ -z ${password+x} ]]
printf '%s\n' "$@" > args
cat > input
exit "${STUB_EXIT:-0}"
STUB
chmod +x tessera-darwin-arm64

unset TESSERA_USERNAME
export password=old
printf '%s\n' '  a\b $x  ' > expected
{ echo studio.example.com; cat expected; } | "$launcher" 2> prompts
cmp expected input
! grep -Fqf expected prompts || exit 1
printf '%s\n' -addr 0.0.0.0:7331 -allowed-host studio.example.com \
  -username "$(id -un)" -password-stdin > expected_args
cmp expected_args args

status=0
printf 'desk.example.com\nsecret\n' | TESSERA_USERNAME=alice STUB_EXIT=17 \
  "$launcher" -allow-http-sign-in 2> prompts || status=$?
[[ $status == 17 ]]
printf '%s\n' -addr 0.0.0.0:7331 -allowed-host desk.example.com \
  -username alice -password-stdin -allow-http-sign-in > expected_args
cmp expected_args args

rm args
for data in '' '\nsecret\n' 'https://desk.example.com\nsecret\n' 'desk.example.com\n' 'desk.example.com\n\n'; do
  if printf '%b' "$data" | "$launcher" 2> prompts; then
    exit 1
  fi
  [[ ! -e args ]]
done
