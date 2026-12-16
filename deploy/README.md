# Implantação e recuperação

Este diretório descreve a arquitetura com um Docker principal para infraestrutura e dois daemons Docker rootless para aplicações. Os domínios continuam no Traefik; cada daemon aparece como um ambiente no Portainer por meio de um Agent. Os serviços compartilham o mesmo VPS e kernel.

```text
deploy/
├── config.env.example        # Valores não secretos
├── infra/                    # Compose e rotas do Traefik
├── rootless/                 # Compose das aplicações
├── scripts/                  # Preparação, publicação, verificação e backup
├── tests/                    # Validação local, sem tocar no VPS
├── registrar-agents.py       # Cadastro dos ambientes pela API do Portainer
└── nginx.conf                # Servidor HTTP da imagem da aplicação
```

**Estado atual:** estes arquivos preparam uma instalação nova; não foram aplicados automaticamente ao VPS existente. Em particular, o servidor atual possui configurações anteriores sob `/opt/cognilux`. Não execute `provision.sh` nele: o script recusa sobrescrever uma instalação existente. Antes de migrar uma instalação existente, compare os arquivos, faça backup e planeje uma janela de manutenção.

## Pré-requisitos

- VPS novo Debian 13 x86_64, acesso root, systemd e conectividade com a internet. Não são necessárias VMs aninhadas.
- Domínios públicos apontando para o VPS; portas 80 e 443 acessíveis para HTTP/HTTPS e emissão de certificados. Preserve acesso SSH antes de alterar qualquer firewall.
- Redes IPv4 livres que não se sobreponham às redes, VPNs e rotas existentes. Docker pode criar regras que contornam regras usuais do UFW; verifique o firewall real e os serviços publicados. As portas dos backends vinculam-se a gateways Docker, não são uma barreira de segurança independente contra qualquer rede que possa alcançá-los.
- Uma imagem da aplicação existente em um registry acessível ao VPS, de preferência referenciada por digest. Imagens locais do servidor antigo não são transportadas automaticamente. Para registry privado, autentique o Docker principal no VPS antes do primeiro pull.
- Uma conta Tailscale para o acesso privado ao Portainer. O cadastro do VPS na tailnet e os registros DNS são etapas externas que exigem acesso às respectivas contas.
- Antes de usar em produção, mantenha backups externos e teste a restauração. O diretório de segredos e o banco do Portainer não devem ser enviados ao Git ou a registries.

Os comandos abaixo presumem um checkout deste repositório no VPS e execução como `root`. O script prepara apenas um VPS **novo**; ele pode instalar pacotes e iniciar serviços. Leia os arquivos antes de executar. Ele interrompe se `/opt/cognilux` ou os usuários `dp-staging` e `dp-producao` já existirem. Se falhar no meio, pode deixar arquivos, pacotes e usuários criados: examine o erro e limpe ou recupere a instalação manualmente antes de tentar novamente; não é uma transação reversível.

## 1. Construir e disponibilizar uma imagem

Em uma máquina de build com Docker e acesso autenticado ao registry:

```bash
./deploy/scripts/build-image.sh ghcr.io/USUARIO/dp-analyser:REVISAO --push
```

Use uma tag única por build ou, preferencialmente, o digest retornado pelo registry. Não coloque dados privados na imagem de um pacote público. O build copia apenas o resultado compilado para a imagem final; os PDFs de teste locais não devem ser publicados. O VPS precisa conseguir fazer pull da imagem. Alternativamente, uma imagem salva pode ser carregada manualmente no Docker principal antes de executar o deploy.

Construa também a imagem da API com `bash deploy/scripts/build-api-image.sh ghcr.io/USUARIO/dp-analyser-api:REVISAO --push` e informe sua referência em `API_IMAGE`. Cada ambiente tem seu próprio volume PostgreSQL e um arquivo privado em `/home/dp-staging/.config/dp-analyser.env` ou `/home/dp-producao/.config/dp-analyser.env`. O provisionamento novo gera as senhas do banco; em instalações existentes, crie esses arquivos com acesso restrito e valores idênticos em `POSTGRES_PASSWORD` e `PGPASSWORD`. Para provisionar o primeiro usuário, acrescente `BOOTSTRAP_EMAIL`, `BOOTSTRAP_PASSWORD` (mínimo 12 caracteres) e `BOOTSTRAP_COMPANY` antes de iniciar a API. Essas configurações não devem ser adicionadas ao Git.

O comando administrativo `npx tsx server/provision-user.ts` dentro do container da API associa outro usuário a uma empresa usando as variáveis `PROVISION_EMAIL`, `PROVISION_PASSWORD` e `PROVISION_COMPANY_ID`. Para usuário já existente, a senha não é alterada. Forneça os valores por um mecanismo privado do ambiente, evitando histórico de shell e argumentos visíveis a outros usuários.

## 2. Configurar o VPS novo

```bash
cp deploy/config.env.example deploy/config.env
$EDITOR deploy/config.env
```

Informe os dois domínios, sub-redes/gateways livres, portas internas e as imagens reais de staging e produção. O arquivo contém somente valores não secretos e é carregado como código shell por root; edite-o somente a partir de uma fonte confiável. Não inclua senhas. As tags do exemplo para infraestrutura devem ser revisadas e fixadas por digest quando forem aprovadas.

Valide a sintaxe localmente com `deploy/tests/validate.sh`. No VPS novo, execute:

```bash
sudo ./deploy/scripts/provision.sh --fresh
```

O script solicita a senha de staging sem exibi-la, gera um segredo para os Agents, instala dependências e, se necessário, Docker Engine pelo repositório oficial, cria os usuários e seus daemons rootless e inicia a infraestrutura. O hash da senha fica em `/opt/cognilux/infra/secrets/staging.htpasswd`; a senha em texto puro **não é salva**. Guarde-a em um gerenciador de senhas. As sub-redes devem permanecer livres: uma colisão fará a instalação falhar. Se o DNS ainda não estiver configurado, a emissão inicial dos certificados pode falhar e precisar de nova tentativa depois da propagação.

Os daemons aguardam seus gateways antes de iniciar; os diretórios dos sockets dos Agents são persistentes. Isso reduz a dependência da ordem de inicialização, mas uma reinstalação, alteração de rede ou mudança de UID exige nova validação. O reinício completo de um VPS limpo ainda precisa ser testado.

## 3. Publicar as aplicações

No VPS, após autenticar o Docker principal no registry privado, se necessário:

```bash
sudo ./deploy/scripts/deploy-app.sh staging ghcr.io/USUARIO/dp-analyser:REVISAO
sudo ./deploy/scripts/deploy-app.sh production ghcr.io/USUARIO/dp-analyser:REVISAO
sudo ./deploy/scripts/verify.sh
```

O script carrega a imagem no daemon rootless escolhido, atualiza apenas aquele Compose, testa o backend e registra a referência em `/opt/cognilux/config.env`. Se a inicialização ou o teste falhar, tenta voltar à imagem anterior **se ela ainda existir no daemon**. A verificação HTTP do backend não substitui teste funcional no navegador; valide staging antes de publicar a mesma imagem em produção. Não reutilize uma tag mutável: se a imagem já existir localmente, o script a reutiliza.

O arquivo `config.env` instalado fica legível pelos usuários dos daemons e não deve conter segredos. As imagens são copiadas para cada daemon; contas separadas não compartilham automaticamente suas imagens. Rollback pode ser feito executando `deploy-app.sh` com a referência anterior, desde que disponível localmente ou no registry. Deploy, backup e restauração usam um bloqueio comum para evitar operações simultâneas.

## 4. Acesso administrativo e Agents

Instale e conecte o Tailscale ao VPS antes de executar `provision.sh`. Configure em `config.env` os IPs públicos IPv4 e IPv6 do VPS, seu IPv4 Tailscale e o nome do Portainer. No DNS público, crie um registro A para o nome do Portainer apontando ao IPv4 Tailscale. O nome e o IP são públicos; a conexão exige acesso à tailnet e suas políticas.

Crie na Hostinger um token de API com acesso à zona DNS. O instalador solicita o token e o armazena em `/opt/cognilux/infra/secrets/hostinger-api-token`, legível apenas por root. O Traefik usa DNS-01 para emitir e renovar o certificado; substitua o token antes de expirar. Se o DNS for hospedado por outro provedor, a integração deverá ser adaptada.

O Traefik publica HTTPS das aplicações nos IPs públicos e a entrada privada exclusivamente no IP Tailscale, na porta 443. Configure as políticas Tailscale para limitar os usuários autorizados. O serviço `cognilux-private-traefik.service` aguarda o IP Tailscale ao iniciar o VPS; se a tailnet estiver indisponível ou o IP mudar, o Traefik pode não iniciar, inclusive para as aplicações públicas. Verifique o serviço e ajuste `config.env` e o DNS caso o endereço mude. A recuperação após reinicialização precisa ser testada no servidor de destino.

Acesse `https://portainer.cognilux.cloud` conectado à tailnet. No Portainer, conclua a configuração inicial do administrador. Para registrar os Agents automaticamente:

1. No Portainer, crie um access token de administrador temporário em **My account → Access tokens**.
2. No VPS, salve-o sem eco no terminal:

   ```bash
   sudo bash -c 'umask 077; read -rs -p "Token do Portainer: " token; printf "%s" "$token" > /opt/cognilux/infra/secrets/portainer-api-token; unset token; echo'
   ```

3. Na raiz do checkout, execute `sudo python3 deploy/registrar-agents.py`. O script cria ou verifica os ambientes `staging` e `production`, mas não substitui um ambiente existente com outra configuração.
4. Apague o arquivo `/opt/cognilux/infra/secrets/portainer-api-token` e revogue o token no Portainer. Confirme no painel que ambos os Agents estão online e exibem os containers corretos.

O Traefik fornece o HTTPS no domínio privado; o Portainer mantém sua porta 9443 disponível somente em loopback. O Netdata permanece no loopback, na porta 19999; pode ser acessado por túnel SSH até que um acesso privado específico seja configurado. Agents e Portainer compartilham um segredo e uma rede interna; o Docker principal e o Portainer ainda são componentes privilegiados.

## Backup e recuperação

O backup da infraestrutura abaixo não inclui os bancos das importações. Faça também um dump de cada ambiente, usando o Compose e o daemon rootless correspondentes: `docker compose -p dp-staging -f /opt/cognilux/rootless/staging/compose.yaml exec -T db pg_dump -U dp -d dp -Fc > dp-staging.dump`. O arquivo contém dados pessoais e deve ser protegido e copiado para fora do servidor. Para ensaiar a restauração, crie uma base separada com `createdb -U dp dp_restore_test` dentro do container do banco e alimente `pg_restore -U dp -d dp_restore_test` com o dump; confira os dados antes de remover a base de teste. Repita para produção com seu próprio daemon e Compose. A restauração do banco de produção exige planejamento e não deve substituir uma base existente sem backup.

Faça backups regulares externos e criptografados. O comando abaixo faz uma cópia **offline** da configuração em `/opt/cognilux`, dos segredos, dos certificados do Traefik e do banco de dados do Portainer:

```bash
sudo ./deploy/scripts/backup.sh --offline /root/cognilux-backups
```

Ele para temporariamente Traefik e Portainer, interrompendo os acessos aos sites e ao painel, e tenta reiniciá-los ao terminar. O arquivo resultante contém segredos e dados administrativos: criptografe-o, copie-o para fora do VPS e controle o acesso. Os volumes e dados de aplicações futuras, imagens Docker, configuração do host, chaves SSH, DNS e conta Tailscale **não** estão incluídos; planeje backups próprios para eles. A restauração completa ainda não foi testada em um VPS limpo.

No VPS existente, que ainda não possui `/opt/cognilux/config.env`, o backup pode usar o `deploy/config.env` do checkout. Preencha-o primeiro com os domínios e parâmetros reais desse servidor; o script adicionará uma cópia ao arquivo de backup sem modificar a configuração ativa. Esse recurso permite preservar o estado atual antes de planejar a migração para a nova estrutura.

Para recuperar em outro servidor, use um backup confiável e proceda em uma janela de manutenção:

1. Prepare um VPS novo com este procedimento, usando os mesmos domínios, configurações compatíveis e as imagens disponíveis no registry. Revise os arquivos versionados antes de executá-los.
2. Faça backup do estado atual do servidor de destino, se houver algo a preservar. O comando seguinte **substitui** os volumes do Portainer e dos certificados, além do segredo dos Agents e da senha de staging. Ele interrompe os sites e o painel temporariamente:

   ```bash
   sudo ./deploy/scripts/restore-state.sh --replace-state /caminho/para/cognilux-BACKUP.tar.gz
   ```

   O script aceita apenas os mesmos domínios do backup, verifica os arquivos e não sobrescreve o `config.env` ou os Compose do novo servidor. Se falhar depois de parar os serviços, eles permanecem parados para evitar iniciar dados parciais; investigue e repita a restauração ou recupere o backup anterior.
3. Configure os DNS públicos para o novo IP e autorize o novo VPS no Tailscale. Publique a imagem necessária em cada daemon, execute `verify.sh` e teste o acesso autenticado e o processamento de PDFs no navegador. Restaure separadamente qualquer dado persistente das aplicações.

Não há garantia de consistência para backups realizados sem parar os serviços. Execute um ensaio de restauração em ambiente isolado antes de depender deste procedimento.

## Verificação local

```bash
./deploy/tests/validate.sh
./deploy/tests/traefik.sh
./deploy/tests/state.sh
```

O primeiro valida scripts, variáveis e arquivos Compose; o segundo cria containers e uma rede temporários e verifica rotas do Traefik e autenticação básica, usando um certificado autossinado. O terceiro cria um daemon Docker temporário **privilegiado** e isolado, com serviços e dados fictícios, para testar backup e restauração dos volumes e segredos. Todos requerem Docker local; o terceiro baixa imagens e pacotes. Eles não validam uma instalação rootless completa, a recuperação após reboot, DNS público, Tailscale, a emissão real do Let's Encrypt ou a recuperação de dados reais em um VPS novo.
