# Relatório de banco de horas

## Why

O DP precisa conferir jornadas com marcações ausentes antes de emitir o demonstrativo de saldos. A conferência pode constatar que uma situação é legítima, como uma saída antecipada.

## What Changes

- Oferecer uma tela própria para importar o espelho, consultar as ocorrências por funcionário e dia e confirmar cada situação.
- Gerar planilha com os dados extraídos do espelho e o saldo original do rodapé depois da revisão.

## Capabilities

### New Capabilities

- `relatorio-banco-de-horas` — revisão das ocorrências e emissão do demonstrativo.

### Modified Capabilities

## Impact

A tela reutiliza a leitura local de PDF da aplicação Vue. A emissão acrescenta escrita de planilha XLSX no navegador e segue as colunas do modelo fornecido pelo DP.
