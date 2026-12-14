# Implantação no VPS

As stacks ficam em `/opt/cognilux`: `infra`, `producao` e `staging`. O Traefik usa configuração por arquivo e não tem acesso à API Docker. Cada ambiente possui uma rede de proxy diferente; aplicações futuras precisam de aliases únicos e rotas no arquivo `infra/dynamic/routes.yaml`.

As aplicações usam a imagem local `dp-analyser:mime-fix`. Para atualizar, publique uma imagem identificada por versão, altere o Compose do ambiente e recrie sua stack. O mesmo artefato deve passar pelo staging antes de produção. Os Compose foram iniciados pela linha de comando; algumas funções de edição do Portainer podem não estar disponíveis para stacks externas.

O Portainer e o Netdata escutam apenas no loopback do servidor; use encaminhamento SSH. O arquivo de senha de staging é gerado no servidor em `infra/secrets`, fora deste diretório de código. O armazenamento do Portainer e os certificados do Traefik usam volumes Docker: inclua-os em backups externos e teste a restauração.

Os domínios dependem de DNS apontando para o VPS e de conectividade pública nas portas 80 e 443. A aplicação de staging usa autenticação básica. As redes isolam os containers entre si, mas os ambientes ainda compartilham host, Docker e proxy.
