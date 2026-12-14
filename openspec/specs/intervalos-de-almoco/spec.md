# intervalos-de-almoco Specification

## Purpose

Permitir ao DP consultar intervalos de almoço registrados por funcionário e data e localizar no espelho de ponto qualquer dado que exija conferência.

## Requirements

### Requirement: Leitura local com origem verificável

O sistema SHALL analisar o PDF no navegador e associar cada linha à pessoa, à data, à página e às batidas da coluna Pontos, na ordem em que aparecem.

#### Scenario: Importação de relatório com texto

- **WHEN** o usuário seleciona um PDF no layout reconhecido
- **THEN** a análise ocorre sem transmitir o documento ou os dados de ponto e a consulta exibe a origem e as batidas de cada linha
- **AND** horários da escala e das colunas de totais ficam fora da sequência de batidas

### Requirement: Duração em jornadas comuns

O sistema SHALL calcular, em minutos, a diferença entre a terceira e a segunda batida de uma jornada comum com quatro batidas válidas em ordem cronológica, quando pessoa, data e interpretação das batidas forem inequívocas.

#### Scenario: Classificação dos três limites

- **WHEN** três jornadas elegíveis apresentam batidas centrais de 12:01 e 13:00, de 12:00 e 13:00, e de 12:54 e 14:48, respectivamente
- **THEN** a consulta apresenta 59 min como menos de 1h, 60 min como exatamente 1h e 114 min como mais de 1h

### Requirement: Revisão de jornadas ambíguas

O sistema SHALL indicar Revisar e apresentar motivo, batidas legíveis e página quando a linha foi lida mas a jornada exige interpretação. A duração fica em aberto.

#### Scenario: Três batidas legíveis

- **WHEN** a linha apresenta 06:55, 15:25 e 16:25
- **THEN** o relatório indica três batidas como motivo de revisão e exclui a linha das três faixas de duração

#### Scenario: Observação que torna a pausa ambígua

- **WHEN** há quatro batidas e uma observação impede determinar se a pausa corresponde ao almoço
- **THEN** o relatório mostra a observação para conferência e deixa o intervalo pendente

### Requirement: Reconhecimento de célula vazia

O sistema SHALL apresentar Sem batidas registradas e duração em aberto quando a linha e a célula de pontos forem reconhecidas e a célula estiver vazia.

#### Scenario: Data com coluna de pontos vazia

- **WHEN** o leitor localiza pessoa, data e coluna e confirma que a célula está vazia
- **THEN** o dia aparece como Sem batidas registradas e fica fora dos totais de intervalos calculados

### Requirement: Falhas de leitura visíveis

O sistema SHALL sinalizar campo, linha, página ou documento cuja leitura seja incerta, informar a causa e manter em aberto os resultados afetados. O relatório SHALL identificar cobertura parcial quando houver dados legíveis e falhas de leitura.

#### Scenario: Página ilegível entre páginas válidas

- **WHEN** uma página está sem texto extraível ou seu layout não é reconhecido
- **THEN** o relatório identifica a página e o motivo, mantém os dados válidos das demais páginas e indica análise parcial

#### Scenario: Associação incerta

- **WHEN** há dúvida sobre a identificação do funcionário, a data ou a posição da coluna Pontos
- **THEN** o sistema sinaliza falha de leitura no trecho afetado e indica o que precisa ser conferido

#### Scenario: Arquivo integralmente incompatível

- **WHEN** nenhuma página pode ser interpretada
- **THEN** o sistema apresenta falha de leitura do arquivo com motivo, sem apresentar uma contagem de zero intervalos como resultado válido

### Requirement: Consulta por classificação

O sistema SHALL permitir filtrar as três faixas de duração e as pendências, mostrar os registros por funcionário e data e informar quantas linhas foram calculadas, ficaram para revisão ou tiveram célula vazia, além das falhas identificadas.

#### Scenario: Consulta dos intervalos menores que uma hora

- **WHEN** o usuário seleciona menos de 1h em um relatório parcial
- **THEN** aparecem apenas os registros calculados abaixo de 60 minutos e a indicação de cobertura parcial continua visível
