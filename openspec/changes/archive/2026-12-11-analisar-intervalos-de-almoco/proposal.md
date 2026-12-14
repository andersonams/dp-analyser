# Analisar intervalos de almoço no espelho de ponto

## Why

O DP recebe o espelho de ponto em PDF e precisa identificar, por pessoa e dia, os intervalos registrados. Um erro de associação entre coluna, data ou funcionário pode produzir um resultado plausível e incorreto.

## What Changes

- Ler localmente o PDF no formato de ALMOÇO.pdf e apresentar as batidas com a página de origem.
- Classificar intervalos de jornadas comuns com quatro batidas e permitir a consulta das três faixas de duração.
- Exibir as pendências com a causa e identificar qualquer cobertura parcial do documento.
- Validar o primeiro leitor por comparação independente e conferência visual no relatório de referência.

## Capabilities

### New Capabilities

- `intervalos-de-almoco` — consulta e conferência dos intervalos registrados no espelho de ponto.

### Modified Capabilities

## Impact

Primeira interface web do projeto. O navegador processa o arquivo selecionado. Uma ferramenta independente auxilia o aceite local. O fluxo dispensa backend, OCR e serviço de IA.
