#!/usr/bin/env bash
set -euo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
[[ $# -ge 1 && $# -le 2 && ( $# == 1 || $2 == --push ) ]] || { echo 'Uso: build-image.sh IMAGEM[:TAG] [--push]' >&2; exit 1; }
[[ $1 =~ ^[a-zA-Z0-9][a-zA-Z0-9._/:@-]*$ ]] || { echo 'Referência de imagem inválida.' >&2; exit 1; }
docker build --platform linux/amd64 -f "$root/Dockerfile.production" -t "$1" "$root"
if [[ ${2:-} == --push ]]; then docker push "$1"; fi
