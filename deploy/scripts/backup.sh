#!/usr/bin/env bash
# O Portainer e o Traefik precisam ser parados para copiar dados consistentes.
source "$(dirname "$0")/common.sh"
require_root
lock_operations
[[ ${1:-} == --offline ]] || { echo 'Uso: backup.sh --offline [diretório]; interrompe Traefik e Portainer temporariamente.' >&2; exit 1; }
if [[ ! -f $CONFIG_FILE && -f $DEPLOY_ROOT/config.env ]]; then
  CONFIG_FILE="$DEPLOY_ROOT/config.env"
  echo 'Usando deploy/config.env para registrar os parâmetros do servidor existente.'
fi
load_config
destination=${2:-/root/cognilux-backups}
install -d -m 700 "$destination"
work=$(mktemp -d)
chmod 700 "$work"
portainer_running=$(docker inspect -f '{{.State.Running}}' infra-portainer-1)
traefik_running=$(docker inspect -f '{{.State.Running}}' infra-traefik-1)
cleanup() {
  if [[ $portainer_running == true ]]; then infra_compose start portainer >/dev/null || echo 'Falha ao reiniciar Portainer.' >&2; fi
  if [[ $traefik_running == true ]]; then infra_compose start traefik >/dev/null || echo 'Falha ao reiniciar Traefik.' >&2; fi
  rm -rf "$work"
}
trap cleanup EXIT
# Baixa a ferramenta antes da interrupção.
docker image inspect busybox:1.36.1 >/dev/null 2>&1 || docker pull busybox:1.36.1
infra_compose stop portainer traefik
for volume in infra_portainer_data infra_traefik_certificates; do
  docker volume inspect "$volume" >/dev/null
  docker run --rm --network none --mount "type=volume,src=$volume,dst=/data,readonly" busybox:1.36.1 tar -C /data -cf - . > "$work/$volume.tar"
done
tar -C "$(dirname "$RUNTIME_ROOT")" -cf "$work/runtime.tar" "$(basename "$RUNTIME_ROOT")"
if [[ $CONFIG_FILE != "$RUNTIME_ROOT/config.env" ]]; then
  python3 - "$work/runtime.tar" "$CONFIG_FILE" "$(basename "$RUNTIME_ROOT")/config.env" <<'PY'
import sys, tarfile
with tarfile.open(sys.argv[1], 'a') as archive:
    archive.add(sys.argv[2], arcname=sys.argv[3], recursive=False)
PY
fi
archive="$destination/cognilux-$(date -u +%Y%m%dT%H%M%SZ).tar.gz"
umask 077
tar -C "$work" -czf "$archive" runtime.tar infra_portainer_data.tar infra_traefik_certificates.tar
printf 'Backup criado: %s\nContém segredos; criptografe-o e copie-o para fora do VPS.\n' "$archive"
