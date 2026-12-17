# Publicar dashboard de banco de horas

## Why

O DP confere espelhos semanalmente e precisa acompanhar o banco mensal durante o mês. A última coleta finalizada deve estar disponível para consulta logo que a finalização for confirmada.

## What Changes

- Finalizar a revisão e publicar fatos vigentes e indicadores pré-agregados em uma transação.
- Exibir a evolução por vínculo e empresa em meses civis, com data de cobertura, origem e versão.
- Permitir a substituição auditável de dados corrigidos e a repetição segura de uma finalização.
- Processar e validar espelhos na API, sem persistir o PDF, com prévia estruturada e revisão obrigatória.
- Classificar vínculos como Obra ou Incorporação, com confirmação de divergências, filtros e exportação por tipo.
- Substituir a tela antiga de banco de horas pelo dashboard, análise individual e planilha de dados publicados.

## Capabilities

### New Capabilities

- `dashboard-de-banco-de-horas` — publicação e consulta mensal dos indicadores de banco de horas.

### Modified Capabilities

- `importacoes-de-ponto` — leitura na API, classificação, revisão e diagnóstico.
- `intervalos-de-almoco` — leitura e análise do PDF na API.
- `relatorio-banco-de-horas` — revisão na importação e emissão pelo dashboard.

## Impact

Nova operação na API de importações, migrações PostgreSQL, ação na revisão e rota Vue para o dashboard. A análise de almoço passa a processar PDFs na API; configuração de regras de jornada e painéis de entrada/saída permanecem fora do escopo.
