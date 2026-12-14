#!/usr/bin/env bash
set -euo pipefail
[[ $# == 1 ]] || exit 2
for attempt in {1..90}; do
  if ip -4 -o address show | grep -F " $1/" >/dev/null; then exit 0; fi
  sleep 1
done
echo "Gateway $1 não disponível." >&2
exit 1
