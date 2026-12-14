#!/usr/bin/env bash
# Substitui volumes e segredos de uma instalação nova; interrompe o tráfego.
source "$(dirname "$0")/common.sh"
require_root
lock_operations
[[ $# == 2 && $1 == --replace-state && -f $2 ]] || { echo 'Uso: restore-state.sh --replace-state ARQUIVO.tar.gz (sobrescreve Portainer, certificados e segredos)' >&2; exit 1; }
[[ $RUNTIME_ROOT == /opt/cognilux ]] || { echo 'Restauração suporta apenas /opt/cognilux.' >&2; exit 1; }
load_config
work=$(mktemp -d)
chmod 700 "$work"
cleanup() { rm -rf "$work"; }
trap cleanup EXIT
# Arquivos de backup são dados sensíveis e devem vir de origem confiável.
tar -xzf "$2" -C "$work" -- runtime.tar infra_portainer_data.tar infra_traefik_certificates.tar
python3 - "$work" "$CONFIG_FILE" <<'PY'
import sys, tarfile
from pathlib import Path, PurePosixPath
work = Path(sys.argv[1])
for name in ('infra_portainer_data.tar', 'infra_traefik_certificates.tar'):
    with tarfile.open(work / name) as archive:
        for entry in archive:
            path = PurePosixPath(entry.name)
            if path.is_absolute() or '..' in path.parts or not (entry.isfile() or entry.isdir()):
                raise SystemExit(f'Conteúdo inseguro em {name}: {entry.name}')
with tarfile.open(work / 'runtime.tar') as archive:
    def extract_file(name):
        member = archive.getmember(name)
        if not member.isfile(): raise SystemExit(f'Arquivo inválido: {name}')
        return archive.extractfile(member).read()
    old = extract_file('cognilux/config.env').decode()
    current = Path(sys.argv[2]).read_text()
    def fields(text):
        return dict(line.split('=', 1) for line in text.splitlines() if '=' in line and not line.startswith('#'))
    for key in ('STAGING_DOMAIN', 'PRODUCTION_DOMAIN'):
        if fields(old).get(key) != fields(current).get(key):
            raise SystemExit(f'{key} difere do backup; não será aplicado automaticamente')
    for name in ('agent.env', 'staging.htpasswd'):
        (work / name).write_bytes(extract_file('cognilux/infra/secrets/' + name))
PY
for volume in infra_portainer_data infra_traefik_certificates; do docker volume inspect "$volume" >/dev/null; done
docker image inspect busybox:1.36.1 >/dev/null 2>&1 || docker pull busybox:1.36.1
echo 'Parando Traefik, Portainer e Agents para substituir dados.'
infra_compose stop traefik portainer agent-staging agent-producao
# Se qualquer etapa falhar, deixa os serviços parados para evitar iniciar dados parciais.
install -o root -g root -m 600 "$work/agent.env" "$RUNTIME_ROOT/infra/secrets/agent.env"
install -o root -g root -m 600 "$work/staging.htpasswd" "$RUNTIME_ROOT/infra/secrets/staging.htpasswd"
for volume in infra_portainer_data infra_traefik_certificates; do
  docker run --rm -i --network none --mount "type=volume,src=$volume,dst=/data" busybox:1.36.1 sh -c 'find /data -mindepth 1 -maxdepth 1 -exec rm -rf {} + && tar -C /data -xpf -' < "$work/$volume.tar"
done
infra_compose up -d traefik portainer agent-staging agent-producao
echo 'Estado restaurado. Confirme DNS, certificados, Agents e aplicações; restaure separadamente os dados das aplicações.'
