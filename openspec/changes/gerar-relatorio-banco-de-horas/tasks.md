## 1. Leitura e sinalização

- [x] 1.1 Criar a tela de BH na navegação e compartilhar a leitura local. Verificar acesso às duas telas e executar a regressão da análise de almoço, usando os PDFs em artefacts.
- [x] 1.2 Extrair pessoa, período, saldo do rodapé, escala/carga e justificativa. Testar as 45 páginas e 225 datas do espelho e o contraste entre -01:35 e 00:00 na primeira página.
- [x] 1.3 Implementar a regra diária com testes para quatro batidas, uma batida de almoço entre entrada e saída, duas batidas externas, uma isolada, zero injustificada, zero justificada e folga.

## 2. Revisão e conciliação

- [x] 2.1 Exibir as evidências e Manter saldo original por linha. Testar confirmações individuais, reabertura com outro arquivo, zero pendências iniciais e bloqueio enquanto houver revisão pendente.
- [x] 2.2 Validar pessoas e períodos do espelho. Testar ordem diferente, nomes duplicados, saldo ausente e página ilegível, conferindo o bloqueio e o diagnóstico.

## 3. Planilha e aceite

- [x] 3.1 Gerar planilha XLSX com as colunas do modelo e linhas do espelho após a liberação. Ler o resultado com leitor independente e comparar cada saldo assinado com o rodapé da pessoa correspondente.
- [x] 3.2 Exercitar o fluxo completo em navegador com os dois artefatos de referência, oferecendo apenas o espelho como entrada na tela. Conferir título, ordem, demais colunas e abertura da planilha no LibreOffice.
