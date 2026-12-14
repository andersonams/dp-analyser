#!/usr/bin/env bash
set -euo pipefail
mkdir -p /opt/cognilux/infra/secrets
cp /src/deploy/config.env.example /opt/cognilux/config.env
sed -i 's/:replace-me/:test-version/g' /opt/cognilux/config.env
printf 'AGENT_SECRET=original-secret\n' > /opt/cognilux/infra/secrets/agent.env
printf 'staging:original-hash\n' > /opt/cognilux/infra/secrets/staging.htpasswd
cat > /opt/cognilux/infra/compose.yaml <<'YAML'
services:
  portainer:
    image: busybox:1.36.1
    command: sleep 3600
    volumes: [portainer_data:/data]
  traefik:
    image: busybox:1.36.1
    command: sleep 3600
    volumes: [traefik_certificates:/data]
  agent-staging:
    image: busybox:1.36.1
    command: sleep 3600
  agent-producao:
    image: busybox:1.36.1
    command: sleep 3600
volumes:
  portainer_data:
  traefik_certificates:
YAML
docker compose -p infra -f /opt/cognilux/infra/compose.yaml up -d
for volume in infra_portainer_data infra_traefik_certificates; do
  docker run --rm --mount "type=volume,src=$volume,dst=/data" busybox:1.36.1 sh -c 'echo original > /data/prova'
done
bash /src/deploy/scripts/backup.sh --offline /root/backups
for volume in infra_portainer_data infra_traefik_certificates; do
  docker run --rm --mount "type=volume,src=$volume,dst=/data" busybox:1.36.1 sh -c 'echo alterado > /data/prova'
done
printf 'AGENT_SECRET=alterado\n' > /opt/cognilux/infra/secrets/agent.env
archive=$(find /root/backups -name '*.tar.gz' -print -quit)
bash /src/deploy/scripts/restore-state.sh --replace-state "$archive"
for volume in infra_portainer_data infra_traefik_certificates; do
  result=$(docker run --rm --mount "type=volume,src=$volume,dst=/data,readonly" busybox:1.36.1 cat /data/prova)
  [[ $result == original ]]
done
grep -qx 'AGENT_SECRET=original-secret' /opt/cognilux/infra/secrets/agent.env
mkdir -p /tmp/recovery-deploy
cp -a /src/deploy/scripts /tmp/recovery-deploy/scripts
mv /opt/cognilux/config.env /tmp/recovery-deploy/config.env
bash /tmp/recovery-deploy/scripts/backup.sh --offline /root/backups-existing
archive=$(find /root/backups-existing -name '*.tar.gz' -print -quit)
mkdir -p /tmp/existing-check
tar -xzf "$archive" -C /tmp/existing-check runtime.tar
tar -tf /tmp/existing-check/runtime.tar | grep -x 'cognilux/config.env' >/dev/null
echo 'Backup e restauração dos volumes e segredos validados no Docker isolado.'
