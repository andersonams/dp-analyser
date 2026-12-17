# Publicar dashboard de banco de horas

## Why

O DP confere espelhos semanalmente e precisa acompanhar o banco mensal durante o mês. A última coleta finalizada deve estar disponível para consulta logo que a finalização for confirmada.

## What Changes

- Finalizar a revisão e publicar fatos vigentes e indicadores pré-agregados em uma transação.
- Exibir a evolução por vínculo e empresa em meses civis, com data de cobertura, origem e versão.
- Permitir a substituição auditável de dados corrigidos e a repetição segura de uma finalização.

## Capabilities

### New Capabilities

- `dashboard-de-banco-de-horas` — publicação e consulta mensal dos indicadores de banco de horas.

### Modified Capabilities

## Impact

Nova operação na API de importações, migrações PostgreSQL, ação na revisão e rota Vue para o dashboard. A configuração de regras de jornada e os painéis de almoço e entrada/saída pertencem às próximas entregas.
