#!/usr/bin/env bash
set -euo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cp -a "$root/deploy/infra" "$tmp/infra"
mkdir -p "$tmp/infra/secrets"
printf 'AGENT_SECRET=testing-only\n' > "$tmp/infra/secrets/agent.env"
cp "$root/deploy/config.env.example" "$tmp/config.env"
sed -i 's/:replace-me/:test-version/g' "$tmp/config.env"
set -a; source "$tmp/config.env"; set +a
python3 "$root/deploy/scripts/validate-config.py"
for script in "$root"/deploy/scripts/*.sh; do bash -n "$script"; done
python3 -m py_compile "$root/deploy/registrar-agents.py" "$root/deploy/scripts/validate-config.py"
docker compose --env-file "$tmp/config.env" -p infra -f "$tmp/infra/compose.yaml" config -q
docker compose --env-file "$tmp/config.env" -p dp-staging -f "$root/deploy/rootless/staging/compose.yaml" config -q
docker compose --env-file "$tmp/config.env" -p dp-producao -f "$root/deploy/rootless/production/compose.yaml" config -q
if STAGING_SUBNET=172.19.0.0/16 STAGING_GATEWAY=172.19.0.2 python3 "$root/deploy/scripts/validate-config.py" >/dev/null 2>&1; then
  echo 'Validador aceitou redes sobrepostas.' >&2; exit 1
fi
printf 'Sintaxe e configurações Compose validadas.\n'
