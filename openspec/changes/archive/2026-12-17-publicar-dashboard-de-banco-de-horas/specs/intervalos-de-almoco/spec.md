# Spec Delta

## MODIFIED Requirements

### Requirement: Leitura local com origem verificável

O sistema SHALL analisar o PDF na API e associar cada linha à pessoa, à data, à página e às batidas da coluna Pontos, na ordem em que aparecem.

#### Scenario: Importação de relatório com texto

- **WHEN** o usuário seleciona um PDF no layout reconhecido
- **THEN** o PDF é enviado à API, processado em memória e não é armazenado; a consulta exibe a origem e as batidas de cada linha
- **AND** horários da escala e das colunas de totais ficam fora da sequência de batidas
