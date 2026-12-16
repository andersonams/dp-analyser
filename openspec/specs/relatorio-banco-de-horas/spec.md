# relatorio-banco-de-horas Specification

## Purpose

Permitir ao DP revisar ausências de marcação de almoço e emitir o relatório de banco de horas com os saldos originais do espelho.

## Requirements

### Requirement: Revisão diária em tela própria

O sistema SHALL oferecer uma tela de banco de horas separada da análise de almoço, receber o espelho localmente e indicar funcionário, data, página, batidas, justificativa disponível e motivo de cada pendência.

#### Scenario: Jornada com batidas

- **WHEN** há quatro marcações de uma jornada comum ou três correspondentes à entrada, a uma batida de almoço e à saída
- **THEN** a linha dispensa confirmação por ausência de almoço

#### Scenario: Entrada e saída ou uma batida isolada

- **WHEN** a jornada apresenta somente entrada e saída ou uma única batida no total
- **THEN** o sistema sinaliza a linha para conferência

#### Scenario: Dia sem batidas

- **WHEN** uma linha legível está vazia em um dia de trabalho e o espelho não registra justificativa
- **THEN** o sistema sinaliza o dia
- **AND** folgas identificadas e dias vazios com justificativa reconhecida dispensam confirmação

### Requirement: Confirmação individual

O sistema SHALL oferecer apenas a ação de confirmação da situação, rotulada “Manter saldo original”, para cada pendência. A confirmação preserva batidas e saldo e resolve somente aquela ocorrência.

#### Scenario: Saída antecipada conferida

- **WHEN** o DP confirma uma linha sinalizada após conferir a saída antecipada
- **THEN** a linha aparece como confirmada e deixa de contar entre as pendências abertas
- **AND** o relatório continua bloqueado enquanto restar outra pendência aberta

### Requirement: Emissão da planilha

O sistema SHALL liberar Gerar planilha quando todas as ocorrências do arquivo atual estiverem resolvidas e os dados necessários forem legíveis e conciliados. Deve gerar planilha XLSX compatível com LibreOffice com as colunas do modelo e os dados do espelho, incluindo o saldo assinado do rodapé por pessoa.

#### Scenario: Saldo do rodapé diferente do total

- **WHEN** o total do período é 00:00, o rodapé mostra -01:35 e a revisão terminou
- **THEN** a célula BH da respectiva pessoa contém -01:35 na planilha gerada

#### Scenario: Falha na conciliação

- **WHEN** faltar saldo, houver leitura incerta de uma linha necessária ou houver pessoas duplicadas ou períodos divergentes no espelho
- **THEN** o sistema informa a causa e bloqueia a emissão do demonstrativo incorreto

#### Scenario: Novo arquivo

- **WHEN** o DP substitui o espelho em revisão
- **THEN** a tela descarta as confirmações anteriores e determina a disponibilidade da emissão pelos resultados do novo arquivo
