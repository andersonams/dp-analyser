# Revisão e emissão do banco de horas

## Context

O par de referência em artefacts contém 45 páginas de ponto, cinco datas por página e um modelo A4 de uma página com 45 linhas e a coluna BH vazia. O modelo impresso não contém campos de formulário. Os 45 nomes foram localizados nos dois documentos. A primeira página demonstra a diferença entre o movimento do período (00:00) e o saldo do rodapé (-01:35).

## Goals / Non-Goals

A análise e os dados da emissão usam o espelho selecionado na tela. O modelo define as colunas. O saldo é um dado de origem. Confirmar documenta a revisão na sessão e preserva o valor.

## Decisions

- Separar a navegação e o estado das duas telas. Compartilhar a extração por página existente em src/lib/analysis.ts e o carregamento do PDF em src/App.vue. Aplicar uma regra própria para pendências do BH.
- Extrair o valor associado ao rótulo Banco de Horas (BH) no rodapé de cada pessoa. Preservar o sinal, inclusive em saldos inferiores a uma hora. Extrair empresa, nome, cargo, admissão e período do espelho e diagnosticar nomes duplicados e períodos divergentes.
- Reconhecer folga pelo calendário ou escala do próprio espelho e ausência justificada pela anotação do dia (por exemplo, Home Office ou confraternização). Texto ambíguo ou situação que não permita reconhecer os papéis das batidas exige conferência. Falhas de extração que comprometam o relatório exigem um arquivo legível.
- Guardar as confirmações por arquivo, pessoa e dia. Derivar a disponibilidade de emissão do número de pendências abertas e dos diagnósticos de leitura e conciliação. Um arquivo válido sem pendências permite emissão imediata.
- Gerar em memória uma planilha XLSX editável, compatível com LibreOffice, com as colunas do modelo e os dados extraídos do espelho. Preservar abreviações presentes na origem.

## Risks / Trade-offs

- Nomes duplicados podem indicar páginas repetidas. Bloquear a emissão e informar o problema.
- Há 119 linhas vazias no arquivo de referência. Classificá-las com a carga prevista e as justificativas do próprio dia evita tratar todo sábado como folga ou toda célula vazia como ausência injustificada.
- Conferir os dados da planilha gerada e sua abertura no LibreOffice.
