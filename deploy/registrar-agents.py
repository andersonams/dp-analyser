#!/usr/bin/env python3
"""Registra os Agents no Portainer local usando um token de administrador temporário."""
import json
import os
import ssl
import urllib.error
import urllib.request
from pathlib import Path

token = (Path(os.environ.get('DP_RUNTIME_ROOT', '/opt/cognilux')) / 'infra/secrets/portainer-api-token').read_text().strip()
if not token:
    raise SystemExit('O arquivo do token está vazio.')
base = 'https://127.0.0.1:9443/api'
context = ssl._create_unverified_context()  # A API está no loopback e usa certificado local.

def request(path, data=None, content_type=None):
    headers = {'X-API-Key': token}
    if content_type:
        headers['Content-Type'] = content_type
    req = urllib.request.Request(base + path, data=data, headers=headers)
    with urllib.request.urlopen(req, context=context, timeout=30) as response:
        return json.load(response)

existing = {e['Name']: e for e in request('/endpoints')}
for name, address in [('staging', 'agent-staging:9001'), ('production', 'agent-producao:9001')]:
    if name in existing:
        endpoint = existing[name]
        if endpoint['URL'].removeprefix('tcp://') != address or endpoint['Type'] != 2:
            raise SystemExit(f'O ambiente {name} já existe com configuração diferente; não será substituído.')
        print(f'{name}: já cadastrado')
        continue
    boundary = 'portainer-agent-registration'
    fields = {'Name': name, 'URL': 'tcp://' + address, 'EndpointCreationType': '2', 'TLS': 'true',
              'TLSSkipVerify': 'true', 'TLSSkipClientVerify': 'true'}
    body = ''.join(f'--{boundary}\r\nContent-Disposition: form-data; name="{key}"\r\n\r\n{value}\r\n'
                   for key, value in fields.items()) + f'--{boundary}--\r\n'
    try:
        result = request('/endpoints', body.encode(), 'multipart/form-data; boundary=' + boundary)
    except urllib.error.HTTPError as error:
        raise SystemExit(f'Falha ao cadastrar {name}: HTTP {error.code} {error.read().decode()}') from error
    print(f"{name}: cadastrado (ID {result['Id']})")
