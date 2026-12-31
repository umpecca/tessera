#!/bin/bash
set -eu

if (( $# > 1 )) || [[ $# == 1 && $1 != -allow-http-sign-in ]]; then
  echo "Usage: $0 [-allow-http-sign-in]" >&2
  exit 2
fi

if [[ ! -x ./tessera-darwin-arm64 ]]; then
  echo "Run this script from the directory containing the executable tessera-darwin-arm64." >&2
  exit 1
fi

printf 'Tessera DNS hostname (e.g. studio.example.com): ' >&2
IFS= read -r hostname
if [[ ! $hostname =~ ^[a-zA-Z0-9][a-zA-Z0-9.-]*$ ]]; then
  echo "Enter a hostname without a URL scheme, port or path." >&2
  exit 1
fi

username=${TESSERA_USERNAME:-$(id -un)}
printf 'Tessera password for %s: ' "$username" >&2
# Drop any inherited export attribute before reading the password.
unset password
if ! IFS= read -r -s password; then
  printf '\n' >&2
  exit 1
fi
printf '\n' >&2
if [[ -z $password ]]; then
  echo "Password cannot be empty." >&2
  exit 1
fi

printf '%s\n' "$password" | ./tessera-darwin-arm64 \
  -addr 0.0.0.0:7331 -allowed-host "$hostname" \
  -username "$username" -password-stdin "$@"
