#!/usr/bin/env bash
set -euo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
tmp=$(mktemp -d)
suffix=$$
network="dp-check-$suffix"
backend="dp-backend-$suffix"
proxy="dp-proxy-$suffix"
cleanup() {
  docker stop "$proxy" "$backend" >/dev/null 2>&1 || true
  docker rm "$proxy" "$backend" >/dev/null 2>&1 || true
  docker network rm "$network" >/dev/null 2>&1 || true
  python3 - "$tmp" <<'PY'
import shutil, sys
shutil.rmtree(sys.argv[1])
PY
}
trap cleanup EXIT
mkdir -p "$tmp/secrets" "$tmp/dynamic"
cp "$root/deploy/infra/dynamic/routes.yaml" "$tmp/dynamic/routes.yaml"
python3 - "$tmp/dynamic/routes.yaml" <<'PY'
from pathlib import Path
import sys
p = Path(sys.argv[1])
p.write_text(p.read_text().replace('      tls:\n        certResolver: le', '      tls: {}'))
PY
printf 'staging:' > "$tmp/secrets/staging.htpasswd"
printf '%s\n' example-pass | openssl passwd -apr1 -stdin >> "$tmp/secrets/staging.htpasswd"
docker network create "$network" >/dev/null
docker run -d --name "$backend" --network "$network" nginx:alpine >/dev/null
docker run -d --name "$proxy" --network "$network" -p 127.0.0.1:29443:443 \
  -e PRODUCTION_DOMAIN=prod.example.test -e STAGING_DOMAIN=stage.example.test \
  -e PRODUCTION_GATEWAY="$backend" -e STAGING_GATEWAY="$backend" -e PRODUCTION_PORT=80 -e STAGING_PORT=80 \
  -v "$tmp/dynamic:/dynamic:ro" -v "$tmp/secrets:/etc/traefik/secrets:ro" traefik:v3.8.2 \
  --providers.file.directory=/dynamic --entrypoints.websecure.address=:443 >/dev/null
code=000
for attempt in {1..15}; do
  code=$(curl -ks --max-time 3 -o /dev/null -w '%{http_code}' -H 'Host: prod.example.test' https://127.0.0.1:29443/ || true)
  [[ $code == 200 ]] && break
  sleep 1
done
[[ $code == 200 ]] || { docker logs "$proxy"; exit 1; }
[[ $(curl -ks -o /dev/null -w '%{http_code}' -H 'Host: stage.example.test' https://127.0.0.1:29443/) == 401 ]]
[[ $(curl -ks -u staging:example-pass -o /dev/null -w '%{http_code}' -H 'Host: stage.example.test' https://127.0.0.1:29443/) == 200 ]]
echo 'Traefik: produção 200; staging 401 sem senha e 200 com senha.'
