#!/usr/bin/env python3
"""Validate non-secret deployment variables exported by the caller."""
import ipaddress
import os
import re
import sys

errors = []
def val(key):
    value = os.environ.get(key, '')
    if not value:
        errors.append(f'{key}: obrigatório')
    return value

for key, version in (("PUBLIC_IPV4", 4), ("PUBLIC_IPV6", 6), ("TAILSCALE_IPV4", 4)):
    try:
        if ipaddress.ip_address(val(key)).version != version:
            errors.append(f"{key}: versão de IP inválida")
    except ValueError:
        errors.append(f"{key}: IP inválido")
val("PORTAINER_DOMAIN")

networks = []
for prefix in ('STAGING', 'PRODUCTION'):
    try:
        subnet = ipaddress.ip_network(val(prefix + '_SUBNET'), strict=True)
        gateway = ipaddress.ip_address(val(prefix + '_GATEWAY'))
        if subnet.version != 4 or gateway not in subnet or gateway in (subnet.network_address, subnet.broadcast_address):
            errors.append(f'{prefix}: gateway deve ser IPv4 utilizável dentro da sub-rede')
        if subnet.version == 4 and not any(subnet.subnet_of(ipaddress.ip_network(block)) for block in ('10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16')):
            errors.append(f'{prefix}: use uma sub-rede RFC1918 privada')
        networks.append(subnet)
    except ValueError:
        errors.append(f'{prefix}: sub-rede ou gateway inválido')
    try:
        port = int(val(prefix + '_PORT'))
        if not 1024 <= port <= 65535:
            errors.append(f'{prefix}_PORT: use porta de 1024 a 65535')
    except ValueError:
        errors.append(f'{prefix}_PORT: número inválido')
    domain = val(prefix + '_DOMAIN')
    if len(domain) > 253 or not re.fullmatch(r'(?=.{1,253}$)(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,63}', domain):
        errors.append(f'{prefix}_DOMAIN: nome DNS inválido')
    image = val(prefix + '_IMAGE')
    if 'replace-me' in image:
        errors.append(f'{prefix}_IMAGE: substitua o exemplo por uma imagem existente')
if len(networks) == 2 and networks[0].overlaps(networks[1]):
    errors.append('As redes staging e production não podem se sobrepor')
if os.environ.get('STAGING_DOMAIN') == os.environ.get('PRODUCTION_DOMAIN'):
    errors.append('Os domínios staging e production devem ser diferentes')
for key in ('TRAEFIK_IMAGE', 'PORTAINER_IMAGE', 'AGENT_IMAGE', 'NETDATA_IMAGE'):
    val(key)
if errors:
    print('\n'.join(errors), file=sys.stderr)
    sys.exit(1)
print('Configuração válida.')
