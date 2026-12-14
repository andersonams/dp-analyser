#!/usr/bin/env bash
# Cria um Docker temporário isolado; não usa o daemon do VPS de produção.
set -euo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
suffix=$$
network="dp-state-$suffix"
daemon="dp-state-daemon-$suffix"
cleanup() {
  docker stop "$daemon" >/dev/null 2>&1 || true
  docker rm -v "$daemon" >/dev/null 2>&1 || true
  docker network rm "$network" >/dev/null 2>&1 || true
}
trap cleanup EXIT
docker network create "$network" >/dev/null
docker run -d --privileged --name "$daemon" --network "$network" -e DOCKER_TLS_CERTDIR='' docker:29-dind --tls=false >/dev/null
docker run --rm --network "$network" -e DOCKER_HOST="tcp://$daemon:2375" -v "$root:/src:ro" docker:29-cli sh -c '
  set -e
  apk add --no-cache bash python3 curl util-linux >/dev/null
  for attempt in $(seq 1 60); do docker info >/dev/null 2>&1 && break; sleep 1; done
  docker info >/dev/null
  exec bash /src/deploy/tests/state-runner.sh
'
