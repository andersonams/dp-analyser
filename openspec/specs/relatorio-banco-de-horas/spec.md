# relatorio-banco-de-horas Specification

## Purpose

Permitir ao DP revisar ausências de marcação de almoço e emitir o relatório de banco de horas com os saldos originais do espelho.

## Requirements

### Requirement: Revisão diária em tela própria

O sistema SHALL incluir na revisão da importação uma etapa de banco de horas que indique funcionário, data, página, batidas, justificativa disponível e motivo de cada pendência.

#### Scenario: Jornada com batidas

- **WHEN** há quatro marcações de uma jornada comum ou três correspondentes à entrada, a uma batida de almoço e à saída
- **THEN** a linha dispensa confirmação por ausência de almoço

#### Scenario: Entrada e saída ou uma batida isolada

- **WHEN** a jornada apresenta somente entrada e saída ou uma única batida no total
- **THEN** o sistema sinaliza a linha para conferência

#### Scenario: Dia sem batidas

- **WHEN** uma linha legível está vazia em um dia de trabalho e o espelho não registra justificativa
- **THEN** o sistema sinaliza o dia
- **AND** folgas identificadas dispensam confirmação; ocorrências com justificativa são apresentadas quando requerem conferência

### Requirement: Confirmação individual

O sistema SHALL permitir manter o saldo original individualmente e em lote para ocorrências com justificativa. A confirmação preserva batidas e saldo e resolve apenas as ocorrências selecionadas.

#### Scenario: Saída antecipada conferida

- **WHEN** o DP confirma uma linha sinalizada após conferir a saída antecipada
- **THEN** a linha aparece como confirmada e deixa de contar entre as pendências abertas
- **AND** a publicação continua bloqueada enquanto restar outra pendência aberta

### Requirement: Emissão da planilha

O sistema SHALL gerar no dashboard uma planilha XLSX dos saldos publicados, em abas por tipo, incluindo o saldo assinado do rodapé e as variações disponíveis. A publicação depende da revisão das ocorrências e dos avisos de leitura.

#### Scenario: Saldo do rodapé diferente do total

- **WHEN** o total do período é 00:00, o rodapé mostra -01:35 e a revisão terminou
- **THEN** a célula BH da respectiva pessoa contém -01:35 na planilha gerada

#### Scenario: Falha na conciliação

- **WHEN** houver leitura não resolvida ou uma página sem pessoa identificada no espelho
- **THEN** o sistema informa a causa e bloqueia a publicação enquanto houver pendência impeditiva

#### Scenario: Novo arquivo

- **WHEN** o DP envia uma nova leitura do espelho em revisão
- **THEN** as confirmações relativas à leitura anterior não resolvem automaticamente os avisos ou ocorrências da nova leitura
