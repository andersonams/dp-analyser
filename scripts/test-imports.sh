#!/usr/bin/env bash
set -euo pipefail
container_id=$(docker run -d --rm -e POSTGRES_PASSWORD=teste -e POSTGRES_USER=teste -e POSTGRES_DB=teste -p 127.0.0.1::5432 postgres:17-alpine)
trap 'docker rm -f "$container_id" >/dev/null 2>&1 || true' EXIT
for attempt in {1..40}; do
  if docker exec "$container_id" pg_isready -U teste -d teste >/dev/null 2>&1; then break; fi
  if [ "$attempt" = 40 ]; then echo 'Banco isolado não ficou pronto.' >&2; exit 1; fi
  sleep 0.5
done
port=$(docker port "$container_id" 5432/tcp | head -n 1 | awk -F: '{print $NF}')
TEST_IMPORT_DATABASE_URL="postgresql://teste:teste@127.0.0.1:$port/teste" npx vitest run tests/bank.test.ts tests/imports.integration.test.ts
