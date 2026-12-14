# Conferência do arquivo de referência

A comparação automatizada com `pdftotext -layout` cobre nome, página, data e sequência de batidas das 52 páginas e 1.300 linhas. Resultado: nenhuma divergência; distribuição de 727, 27, 22, 8 e 516 linhas com zero a quatro batidas, respectivamente. O teste está em `tests/reference.test.ts` e requer Poppler e o PDF de referência local.

Conferência visual de uma amostra das concordâncias, por renderização das páginas 1, 26 e 52:

- Página 1: 16/11 (59 min), 25/11 (60 min), 17/11 (114 min); 20/11 sem batidas e com observação; 04/12 com uma batida e observação; 09/12 com três batidas. Os valores e as posições coincidem com a extração.
- Página 26: 16/11 (48 min), 23/11 (64 min); 18/11 sem batidas com observação e 21/11 vazio. Coincidem com o documento.
- Página 52: 16/11 (60 min), 20/11 sem batidas com observação e 21/11 vazio. Coincidem com o documento.

Não houve divergências a examinar na comparação automatizada. A inspeção visual é uma amostra e não substitui a conferência das pendências no documento original.
