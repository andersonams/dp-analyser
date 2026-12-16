#!/usr/bin/env bash
# Prepara um VPS Debian 13 novo. Não modifica uma instalação existente.
source "$(dirname "$0")/common.sh"
require_root
lock_operations
[[ ${1:-} == --fresh ]] || { echo 'Uso: provision.sh --fresh (somente VPS Debian 13 novo)' >&2; exit 1; }
[[ -f "$DEPLOY_ROOT/config.env" ]] || { echo 'Copie deploy/config.env.example para deploy/config.env e configure-o.' >&2; exit 1; }
set -a; source "$DEPLOY_ROOT/config.env"; set +a
python3 "$DEPLOY_ROOT/scripts/validate-config.py"
[[ ! -e "$RUNTIME_ROOT" ]] || { echo "$RUNTIME_ROOT já existe; não será sobrescrito." >&2; exit 1; }
for account in dp-staging dp-producao; do
  ! id "$account" >/dev/null 2>&1 || { echo "Usuário $account já existe; instalação cancelada." >&2; exit 1; }
done
source /etc/os-release
[[ $ID == debian && $VERSION_ID == 13 ]] || { echo 'Este procedimento foi preparado para Debian 13.' >&2; exit 1; }
[[ -t 0 ]] || { echo 'É necessário um terminal para definir a senha de staging.' >&2; exit 1; }
read -r -s -p 'Defina a senha de staging (mínimo 12 caracteres): ' staging_password; echo
[[ ${#staging_password} -ge 12 && "$staging_password" != *$'\n'* ]] || { echo 'Senha inválida.' >&2; exit 1; }
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y ca-certificates curl openssl uidmap slirp4netns dbus-user-session fuse-overlayfs python3 iproute2
if ! command -v docker >/dev/null || ! docker compose version >/dev/null 2>&1; then
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/debian/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  cat > /etc/apt/sources.list.d/docker.sources <<APT
Types: deb
URIs: https://download.docker.com/linux/debian
Suites: $VERSION_CODENAME
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
APT
  apt-get update -qq
  apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin docker-ce-rootless-extras
fi
if ! command -v dockerd-rootless-setuptool.sh >/dev/null; then
  apt-get install -y docker-ce-rootless-extras
fi
systemctl enable --now docker
[[ $(tailscale ip -4 2>/dev/null) == "$TAILSCALE_IPV4" ]] || { echo "Conecte o Tailscale antes da instalação e configure TAILSCALE_IPV4." >&2; exit 1; }
read -r -s -p "Token da API Hostinger: " hostinger_token; echo
[[ -n "$hostinger_token" ]] || { echo "Token obrigatório." >&2; exit 1; }
install -d -m 755 "$RUNTIME_ROOT" "$RUNTIME_ROOT/infra" "$RUNTIME_ROOT/rootless"
cp -a "$DEPLOY_ROOT/infra/compose.yaml" "$DEPLOY_ROOT/infra/dynamic" "$RUNTIME_ROOT/infra/"
cp -a "$DEPLOY_ROOT/rootless/staging" "$DEPLOY_ROOT/rootless/production" "$RUNTIME_ROOT/rootless/"
install -m 644 "$DEPLOY_ROOT/config.env" "$CONFIG_FILE"
load_config
install -d -m 700 "$RUNTIME_ROOT/infra/secrets"
(umask 077; printf "%s" "$hostinger_token" > "$RUNTIME_ROOT/infra/secrets/hostinger-api-token")
unset hostinger_token
(umask 077; printf 'AGENT_SECRET=' > "$RUNTIME_ROOT/infra/secrets/agent.env"; openssl rand -hex 32 >> "$RUNTIME_ROOT/infra/secrets/agent.env")
(umask 077; printf 'staging:' > "$RUNTIME_ROOT/infra/secrets/staging.htpasswd"; printf '%s\n' "$staging_password" | openssl passwd -apr1 -stdin >> "$RUNTIME_ROOT/infra/secrets/staging.htpasswd")
unset staging_password
install -d -m 755 /usr/local/lib/cognilux
install -m 755 "$DEPLOY_ROOT/scripts/wait-network.sh" /usr/local/lib/cognilux/wait-network
install -m 755 "$DEPLOY_ROOT/scripts/start-private-traefik.sh" /usr/local/lib/cognilux/start-private-traefik
install -m 644 "$DEPLOY_ROOT/infra/systemd/cognilux-private-traefik.service" /etc/systemd/system/
systemctl daemon-reload
systemctl enable cognilux-private-traefik.service
# Cria as redes com gateways fixos antes de os daemons tentarem publicar portas neles.
infra_compose up -d --no-deps traefik
for account in dp-staging dp-producao; do
  useradd -m -U -s /bin/bash "$account"
  install -d -o "$account" -g "$account" -m 700 "/home/$account/.config"
  db_password=$(openssl rand -hex 32)
  (umask 077; printf 'POSTGRES_PASSWORD=%s\nPGPASSWORD=%s\n' "$db_password" "$db_password" > "/home/$account/.config/dp-analyser.env")
  chown "$account:$account" "/home/$account/.config/dp-analyser.env"
  unset db_password
  loginctl enable-linger "$account"
  uidnum=$(id -u "$account")
  for attempt in {1..30}; do [[ -S "/run/user/$uidnum/bus" ]] && break; sleep 1; done
  [[ -S "/run/user/$uidnum/bus" ]] || { echo "Não foi possível iniciar o systemd do usuário $account." >&2; exit 1; }
  user_docker "$account" dockerd-rootless-setuptool.sh install --force
  install -d -o "$account" -g "$account" -m 700 "/home/$account/.local/share/portainer-socket" "/home/$account/.config/systemd/user/docker.service.d"
  if [[ $account == dp-staging ]]; then gateway=$STAGING_GATEWAY; else gateway=$PRODUCTION_GATEWAY; fi
  cat > "/home/$account/.config/systemd/user/docker.service.d/portainer-socket.conf" <<UNIT
[Service]
ExecStart=
ExecStartPre=/usr/local/lib/cognilux/wait-network $gateway
ExecStart=/usr/bin/dockerd-rootless.sh -H unix:///run/user/$uidnum/docker.sock -H unix:///home/$account/.local/share/portainer-socket/docker.sock
UNIT
  chown "$account:$account" "/home/$account/.config/systemd/user/docker.service.d/portainer-socket.conf"
  user_systemctl "$account" daemon-reload
  user_systemctl "$account" restart docker.service
  user_systemctl "$account" enable docker.service
  install -d -o "$account" -g "$account" -m 711 "/home/$account/.local/share/docker/volumes"
done
infra_compose config -q
infra_compose up -d
printf '\nInfraestrutura iniciada. Publique imagens com deploy-app.sh e conclua DNS, Tailscale e Portainer conforme o README.\n'
