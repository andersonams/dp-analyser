#!/usr/bin/env bash
source "$(dirname "$0")/common.sh"
require_root
lock_operations
[[ $# == 2 && ( $1 == staging || $1 == production ) ]] || { echo 'Uso: deploy-app.sh staging|production IMAGEM[:TAG|@DIGEST]' >&2; exit 1; }
environment=$1; image=$2
[[ "$image" =~ ^[a-zA-Z0-9][a-zA-Z0-9._/:@-]*$ && "$image" != *replace-me* ]] || { echo 'Referência de imagem inválida ou não configurada.' >&2; exit 1; }
load_config
python3 "$DEPLOY_ROOT/scripts/validate-config.py"
if [[ $environment == staging ]]; then account=dp-staging; variable=STAGING_IMAGE; project=dp-staging; directory=staging; gateway=$STAGING_GATEWAY; port=$STAGING_PORT
else account=dp-producao; variable=PRODUCTION_IMAGE; project=dp-producao; directory=production; gateway=$PRODUCTION_GATEWAY; port=$PRODUCTION_PORT; fi
old_image=${!variable}
[[ ${API_IMAGE:-} =~ ^[a-zA-Z0-9][a-zA-Z0-9._/:@-]*$ && "$API_IMAGE" != *replace-me* ]] || { echo 'Configure API_IMAGE com uma imagem válida.' >&2; exit 1; }
[[ $(grep -c "^${variable}=" "$CONFIG_FILE") -eq 1 ]] || { echo "Campo $variable ausente ou duplicado." >&2; exit 1; }
compose_file="$RUNTIME_ROOT/rootless/$directory/compose.yaml"
if ! user_docker "$account" docker image inspect "$image" >/dev/null 2>&1; then
  if ! docker image inspect "$image" >/dev/null 2>&1; then docker pull "$image"; fi
  docker image save "$image" | user_docker "$account" docker load
fi
if ! user_docker "$account" docker image inspect "$API_IMAGE" >/dev/null 2>&1; then
  if ! docker image inspect "$API_IMAGE" >/dev/null 2>&1; then docker pull "$API_IMAGE"; fi
  docker image save "$API_IMAGE" | user_docker "$account" docker load
fi
apply_image() {
  user_docker "$account" env "$variable=$1" docker compose --env-file "$CONFIG_FILE" -p "$project" -f "$compose_file" up -d --no-build
}
rollback() {
  if [[ "$old_image" != *replace-me* ]] && user_docker "$account" docker image inspect "$old_image" >/dev/null 2>&1; then
    echo "Tentando restaurar $old_image." >&2
    apply_image "$old_image" || echo 'Falha no rollback; verifique o ambiente.' >&2
  else
    echo 'Imagem anterior indisponível para rollback automático.' >&2
  fi
}
if ! apply_image "$image"; then
  echo 'Falha ao iniciar a nova versão.' >&2
  rollback
  exit 1
fi
healthy=false
for attempt in {1..15}; do
  if curl --noproxy '*' -fsS --max-time 3 -o /dev/null "http://$gateway:$port/"; then healthy=true; break; fi
  sleep 1
done
if [[ $healthy != true ]]; then
  echo 'A nova versão não respondeu; tentando restaurar a anterior.' >&2
  rollback
  exit 1
fi
python3 - "$CONFIG_FILE" "$variable" "$image" <<'PY'
from pathlib import Path
import os, sys, tempfile
path = Path(sys.argv[1]); key, value = sys.argv[2:]
lines = path.read_text().splitlines()
assert sum(line.startswith(key + '=') for line in lines) == 1, f'Campo {key} ausente ou duplicado'
text = '\n'.join(key + '=' + value if line.startswith(key + '=') else line for line in lines) + '\n'
fd, tmp = tempfile.mkstemp(dir=path.parent, prefix='.config-')
try:
    with os.fdopen(fd, 'w') as output: output.write(text)
    os.chmod(tmp, 0o644)
    os.replace(tmp, path)
finally:
    if os.path.exists(tmp): os.unlink(tmp)
PY
printf '%s atualizado para %s\n' "$environment" "$image"
