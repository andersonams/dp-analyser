# dashboard-de-banco-de-horas Specification

## Purpose

Permitir que o DP acompanhe o saldo mensal até a última coleta semanal finalizada e confira a origem dos indicadores publicados.

## Requirements

### Requirement: Publicação atômica e idempotente

O sistema SHALL finalizar uma revisão apta em seu escopo de empresa e publicar as versões vigentes e todos os agregados afetados em uma única transação. Revisões abertas, pendências impeditivas ou bases conflitantes devem ficar identificadas antes da publicação.

#### Scenario: Rascunho ou falha

- **WHEN** uma nova coleta está em revisão ou a gravação dos agregados falha
- **THEN** o dashboard mantém integralmente a publicação anterior e a nova revisão continua disponível

#### Scenario: Duplo clique ou retry

- **WHEN** a mesma revisão é finalizada duas vezes, inclusive em paralelo ou após timeout
- **THEN** ambas as tentativas identificam a mesma publicação e cada fato contribui uma vez

#### Scenario: Revisão desatualizada

- **WHEN** outra publicação alterou uma versão utilizada como base para a decisão do DP
- **THEN** o sistema identifica o conflito e exige nova conferência antes de efetivar essa revisão

### Requirement: Competência civil e cobertura

O dashboard SHALL organizar jornadas pela data civil e posições de saldo pela data de corte, em meses do primeiro ao último dia. Deve exibir a última data de coleta publicada no mês e identificar cobertura parcial por vínculo.

#### Scenario: Coletas semanais

- **WHEN** a coleta até 05/12 está publicada e o DP finaliza uma coleta até 12/12
- **THEN** dezembro passa a mostrar dados até 12/12, considerando uma vez cada dia sobreposto

#### Scenario: Semana que atravessa o mês

- **WHEN** o espelho cobre 29/11 a 05/12 e só informa saldo em 05/12
- **THEN** as jornadas são distribuídas entre novembro e dezembro e o saldo pertence ao corte de dezembro, sem inferir um fechamento em 30/11

### Requirement: Indicadores pré-agregados com base explícita

O sistema SHALL persistir os indicadores por vínculo e empresa, incluindo posição, variações disponíveis, percentuais, cobertura e totais positivos e negativos separados. Cards e gráficos devem ler esses agregados. O detalhe deve indicar os vínculos, datas e fontes das versões publicadas.

#### Scenario: Semanas e meses com bases diferentes

- **WHEN** um vínculo tem saldo de +06h no fechamento de novembro, +08h em 05/12 e +11h em 12/12
- **THEN** dezembro mostra saldo de +11h, variação mensal de +05h e variação desde a coleta anterior de +03h

#### Scenario: Dados insuficientes

- **WHEN** falta uma base comparável ou a carga prevista é desconhecida
- **THEN** o painel mostra os indicadores calculáveis, o motivo da indisponibilidade dos demais e a população considerada no consolidado

#### Scenario: Histórico corrigido

- **WHEN** uma publicação corrige um saldo em corte anterior à última coleta
- **THEN** são recalculados os indicadores dependentes, inclusive no mês seguinte quando aplicável, preservando a origem anterior e a data mais recente de cobertura
