#!/usr/bin/env bash
set -euo pipefail
DEPLOY_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RUNTIME_ROOT=${DP_RUNTIME_ROOT:-/opt/cognilux}
CONFIG_FILE="$RUNTIME_ROOT/config.env"
require_root() { [[ $(id -u) -eq 0 ]] || { echo 'Execute como root.' >&2; exit 1; }; }
lock_operations() {
  exec 9>/run/lock/cognilux-operations.lock
  flock -n 9 || { echo 'Outra operação de implantação ou backup está em andamento.' >&2; exit 1; }
}
load_config() {
  [[ -f "$CONFIG_FILE" ]] || { echo "Configuração ausente: $CONFIG_FILE" >&2; exit 1; }
  set -a; source "$CONFIG_FILE"; set +a
}
user_docker() {
  local account=$1; shift
  local uidnum
  uidnum=$(id -u "$account")
  (cd /tmp && runuser -u "$account" -- env HOME="/home/$account" XDG_RUNTIME_DIR="/run/user/$uidnum" DBUS_SESSION_BUS_ADDRESS="unix:path=/run/user/$uidnum/bus" DOCKER_HOST="unix:///run/user/$uidnum/docker.sock" "$@")
}
user_systemctl() {
  local account=$1; shift
  local uidnum
  uidnum=$(id -u "$account")
  (cd /tmp && runuser -u "$account" -- env XDG_RUNTIME_DIR="/run/user/$uidnum" DBUS_SESSION_BUS_ADDRESS="unix:path=/run/user/$uidnum/bus" systemctl --user "$@")
}
infra_compose() { docker compose --env-file "$CONFIG_FILE" -p infra -f "$RUNTIME_ROOT/infra/compose.yaml" "$@"; }
