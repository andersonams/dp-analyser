#!/usr/bin/env bash
# Após o boot, tenta iniciar o Traefik quando o endereço Tailscale estiver presente.
set -euo pipefail
for attempt in {1..120}; do
  if tailscale ip -4 2>/dev/null | grep -q '^100\.' && docker start infra-traefik-1 >/dev/null 2>&1; then
    exit 0
  fi
  sleep 2
done
echo 'Traefik não iniciou após aguardar o endereço Tailscale.' >&2
exit 1
