# Intervalos de almoço

Aplicação para análise de espelhos de ponto em PDF. A API processa o arquivo em memória e o descarta após a leitura.

## Desenvolvimento local

Execute `docker compose up --build` e acesse http://localhost:5173. Node.js não é necessário no host quando o Docker e o Docker Compose estão disponíveis.

O código é compartilhado com o contêiner durante o desenvolvimento, e o Vite atualiza a aplicação quando os arquivos mudam. Após alterar as dependências, execute `docker compose up -d --build -V` para recriar o volume de `node_modules` com as dependências da nova imagem.

O PDF selecionado é processado em memória pela API e não é armazenado como arquivo. O leitor reconhece o layout do espelho de ponto de referência; confira os diagnósticos e as pendências antes de usar os resultados.

Para desenvolvimento local: `npm ci`, `npm run dev`, `npm run build` e `npx vitest run tests`.

Alguns testes usam PDFs de referência privados em `artefacts/` e o utilitário `pdftotext` (Poppler). Os documentos não são incluídos no repositório; para executar esses testes, disponibilize os arquivos de referência localmente.

Para testar a imagem de produção localmente, execute `docker compose -f compose.production.yaml up --build` e acesse http://localhost:8080. A porta fica disponível apenas no próprio host; para publicar no VPS, a stack deverá ser integrada ao proxy reverso.

## Infraestrutura

A instalação atual usa um único VPS da Hostinger, com 1 vCPU, 4 GB de RAM e 50 GB de armazenamento. O Traefik encaminha as requisições para as aplicações e para o Portainer. O Docker principal executa os serviços de infraestrutura; dois daemons Docker **rootless**, associados a usuários diferentes, executam as aplicações de staging e produção.

Os ambientes têm containers, imagens, volumes e redes de aplicação separados, mas compartilham o mesmo VPS, kernel e recursos. Eles não são máquinas virtuais nem oferecem isolamento equivalente ao de servidores separados. A concorrência entre as aplicações pode afetar ambos os ambientes.

### Acesso às aplicações e ao Portainer

O diagrama mostra como cada tipo de usuário chega ao serviço desejado. Há uma única instância do Traefik, com entradas separadas para o IP público e o IP Tailscale.

```mermaid
flowchart LR
    visitor["Usuário na Internet"]
    admin["Administrador<br/>conectado ao Tailscale"]

    subgraph vps["Um único VPS Hostinger"]
        proxy["Traefik<br/>proxy reverso"]
        prod["Aplicação<br/>production"]
        stage["Aplicação<br/>staging"]
        portainer["Portainer<br/>painel administrativo"]
    end

    visitor -->|"HTTPS · IP público"| proxy
    admin -->|"HTTPS · IP Tailscale"| proxy
    proxy -->|"dp.cognilux.cloud"| prod
    proxy -->|"dp-staging.cognilux.cloud"| stage
    proxy -->|"portainer.cognilux.cloud<br/>entrada privada"| portainer
```

Staging exige autenticação básica. A rota do Portainer aceita conexões na entrada vinculada ao IP Tailscale; a conta do Portainer também exige autenticação.

### Organização dos ambientes e gerenciamento

O Portainer mostra dois ambientes. Cada Agent se conecta ao socket do daemon correspondente para gerenciar as stacks daquele ambiente. As setas indicam comunicação ou gerenciamento; os retângulos delimitam onde os componentes são executados.

```mermaid
flowchart LR
    subgraph vps["Um único VPS — recursos e kernel compartilhados"]
        subgraph infra["Docker principal: infraestrutura"]
            portainer["Portainer<br/>instância única"]
            agentS["Agent staging"]
            agentP["Agent production"]
        end
        subgraph staging["Docker rootless: staging"]
            daemonS["Daemon staging"]
            appsS["Stacks de aplicações<br/>staging"]
        end
        subgraph production["Docker rootless: production"]
            daemonP["Daemon production"]
            appsP["Stacks de aplicações<br/>production"]
        end

        portainer -->|"rede interna"| agentS
        portainer -->|"rede interna"| agentP
        agentS -->|"socket Docker"| daemonS
        agentP -->|"socket Docker"| daemonP
        daemonS -->|"gerencia"| appsS
        daemonP -->|"gerencia"| appsP
    end
```

Cada daemon pode hospedar mais aplicações em suas próprias stacks Compose, respeitando os recursos disponíveis no VPS. O Netdata também executa no Docker principal e fica disponível no loopback do servidor.

### Endereços e acesso

| Serviço | Endereço | Acesso |
| --- | --- | --- |
| Aplicação de produção | [dp.cognilux.cloud](https://dp.cognilux.cloud) | Internet, via HTTPS |
| Aplicação de staging | [dp-staging.cognilux.cloud](https://dp-staging.cognilux.cloud) | Internet, via HTTPS e autenticação básica |
| Portainer | [portainer.cognilux.cloud](https://portainer.cognilux.cloud) | HTTPS pela tailnet; exige autenticação no Portainer |
| Netdata | `127.0.0.1:19999` no VPS | Loopback do servidor; acesso remoto por túnel SSH |

O DNS público de `portainer.cognilux.cloud` retorna o IP Tailscale do VPS, atualmente `100.73.83.70`. O nome e esse IP podem ser consultados publicamente, mas a rota administrativa do Traefik está vinculada ao IP da rede privada. O acesso depende da conexão e das políticas da tailnet. Não é usado Tailscale Serve para o Portainer.

O Traefik obtém os certificados das aplicações públicas por HTTP-01. Para o Portainer, usa **DNS-01**: com o token da API da Hostinger, cria um TXT temporário na zona DNS para a validação e tenta removê-lo após o desafio. A emissão e a renovação são automáticas enquanto o token e o acesso ao DNS permanecerem válidos. O token é armazenado no VPS em `/opt/cognilux/infra/secrets/hostinger-api-token`; não o inclua no repositório e substitua-o antes de expirar.

### Implantação e operação

A pasta [deploy](deploy/README.md) reúne a configuração de infraestrutura, os Compose dos ambientes, scripts de publicação, validação e backup, além das instruções para preparar um VPS novo. A configuração ativa do servidor existente fica em `/opt/cognilux`; os arquivos de `deploy/` descrevem o procedimento para uma instalação nova e não foram aplicados integralmente ao servidor atual. Não execute o provisionamento de VPS novo sobre a instalação existente.

Os certificados e os dados do Portainer persistem em volumes Docker. O procedimento de backup descrito em [deploy/README.md](deploy/README.md) inclui configuração, segredos e esses volumes, mas não cobre automaticamente imagens, dados de futuras aplicações ou toda a configuração do host. Guarde backups criptografados fora do VPS e teste a restauração.

O Traefik depende do IP Tailscale configurado para abrir a entrada privada. Um serviço systemd tenta iniciá-lo após o Tailscale ficar disponível; se o IP mudar ou a rede não estiver disponível, até as aplicações públicas podem ser afetadas. O procedimento de reinicialização completa ainda precisa ser validado. A alteração da configuração de DNS, do token ou dos endereços deve ser acompanhada de uma verificação dos serviços.
