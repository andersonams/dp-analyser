#!/usr/bin/env bash
source "$(dirname "$0")/common.sh"
require_root
load_config
python3 "$DEPLOY_ROOT/scripts/validate-config.py"
for pair in 'dp-staging:staging' 'dp-producao:production'; do
  account=${pair%%:*}; directory=${pair##*:}
  user_docker "$account" docker compose --env-file "$CONFIG_FILE" -p "$account" -f "$RUNTIME_ROOT/rootless/$directory/compose.yaml" ps
  user_docker "$account" docker info --format '{{.SecurityOptions}} {{.CgroupVersion}} {{.CgroupDriver}}'
done
infra_compose ps
for pair in "$STAGING_GATEWAY:$STAGING_PORT" "$PRODUCTION_GATEWAY:$PRODUCTION_PORT"; do
  curl --noproxy '*' -fsS --max-time 5 -o /dev/null "http://$pair/"
  echo "Backend $pair responde."
done
curl --noproxy '*' -fsS --max-time 10 -o /dev/null "https://$PRODUCTION_DOMAIN/"
status=$(curl --noproxy '*' -sS --max-time 10 -o /dev/null -w '%{http_code}' "https://$STAGING_DOMAIN/")
[[ $status == 401 ]] || { echo "Staging sem credenciais retornou $status, esperado 401." >&2; exit 1; }
echo 'Produção HTTPS respondeu; staging exige autenticação.'
echo 'Verifique no Portainer os dois Agents e teste o login de staging.'
