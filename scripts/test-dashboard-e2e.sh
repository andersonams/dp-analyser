#!/usr/bin/env bash
set -euo pipefail
container_id=$(docker run -d --rm -e POSTGRES_PASSWORD=teste -e POSTGRES_USER=teste -e POSTGRES_DB=teste -p 127.0.0.1::5432 postgres:17-alpine)
api_pid=''
vite_pid=''
cleanup() { [ -z "$api_pid" ] || kill "$api_pid" 2>/dev/null || true; [ -z "$vite_pid" ] || kill "$vite_pid" 2>/dev/null || true; docker rm -f "$container_id" >/dev/null 2>&1 || true; }
trap cleanup EXIT
for attempt in {1..40}; do
  if docker exec "$container_id" pg_isready -U teste -d teste >/dev/null 2>&1; then break; fi
  if [ "$attempt" = 40 ]; then echo 'Banco isolado não ficou pronto.' >&2; exit 1; fi
  sleep 0.5
done
port=$(docker port "$container_id" 5432/tcp | head -n 1 | awk -F: '{print $NF}')
DATABASE_URL="postgresql://teste:teste@127.0.0.1:$port/teste" PORT=3199 APP_ORIGIN=http://127.0.0.1:4173 npx tsx server/index.ts >/tmp/dp-dashboard-api.log 2>&1 &
api_pid=$!
API_PROXY_TARGET=http://127.0.0.1:3199 npm run dev -- --host 127.0.0.1 --port 4173 --strictPort >/tmp/dp-dashboard-vite.log 2>&1 &
vite_pid=$!
for attempt in {1..40}; do
  if curl -fsS http://127.0.0.1:4173/api/health >/dev/null 2>&1; then break; fi
  if [ "$attempt" = 40 ]; then cat /tmp/dp-dashboard-api.log /tmp/dp-dashboard-vite.log; exit 1; fi
  sleep 0.5
done
DASHBOARD_E2E=1 npx playwright test e2e/dashboard-publication.spec.ts
