# Persistir importações de ponto

## Why

O DP precisa retomar a revisão de espelhos entre sessões e comparar períodos sobrepostos com segurança. O histórico estruturado será a fonte para a publicação mensal dos indicadores.

## What Changes

- Acrescentar importações compartilhadas por empresa, com autenticação, prévia local e salvamento explícito em rascunho.
- Conciliar vínculos, jornadas e posições de saldo, exibindo registros novos, iguais, divergentes e identidades a resolver.
- Introduzir URLs próprias para importações e para as duas análises existentes.

## Capabilities

### New Capabilities

- `importacoes-de-ponto` — importação, conciliação e retomada de rascunhos por empresa.

### Modified Capabilities

## Impact

Vue Router no frontend, API Node.js com Fastify e PostgreSQL via Docker Compose. Os relatórios locais seguem disponíveis. A finalização, a atualização atômica dos agregados e o dashboard são entregas da próxima change.
