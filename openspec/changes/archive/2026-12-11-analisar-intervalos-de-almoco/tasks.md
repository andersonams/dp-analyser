# Tarefas

## 1. Leitura e conferência da extração

- [x] 1.1 Configurar Vue 3, TypeScript, Vite e Tailwind CSS, verificar que o build estático carrega a interface com os estilos compilados, preparar a entrada de PDF no navegador com PDF.js e confirmar que a seleção e a leitura ocorrem sem transmitir o arquivo ou seus dados.
- [x] 1.6 Criar Dockerfile, compose.yaml e .dockerignore. Em um ambiente com Docker e Docker Compose, executar `docker compose up --build` e verificar que a interface abre pela porta documentada sem exigir Node.js no host.
- [x] 1.2 Extrair cabeçalho, período, página, datas, batidas e observações por posição. Testar linhas com totais próximos, matrícula vazia e célula de pontos vazia.
- [x] 1.3 Detectar campo incerto, data ausente ou duplicada, texto ilegível e layout incompatível. Testar uma página sem texto e uma coluna deslocada e conferir motivo e alcance do diagnóstico.
- [x] 1.4 Comparar o leitor com Poppler em ALMOÇO.pdf por pessoa, página, data e sequência de batidas. Conferir as 52 páginas e as 1.300 linhas. Como controle adicional, verificar 727 linhas vazias, 27 com uma batida, 22 com duas, 8 com três e 516 com quatro.
- [x] 1.5 Conferir visualmente cada divergência e uma amostra das concordâncias em páginas do início, meio e fim. Incluir observações, células vazias, sequências incompletas e as três faixas de duração. Registrar páginas e resultados e resolver divergências antes do aceite.

## 2. Classificação dos intervalos

- [x] 2.1 Calcular o intervalo em minutos para jornadas elegíveis. Testar com Vitest os casos de 59, 60, 61 e 114 minutos, verificando duração e classificação.
- [x] 2.2 Distinguir revisão, célula vazia e falha de leitura. Testar a sequência de três batidas de 09/12 da página 1, batidas fora de ordem, uma observação ambígua e uma identificação incerta. Verificar que a duração fica em aberto.

## 3. Consulta pelo DP

- [x] 3.1 Construir a consulta em componentes Vue estilizados com Tailwind CSS. Apresentar funcionário, data, página, batidas, duração, classificação e motivo de pendência. Verificar filtros e contagens, inclusive com duas datas da mesma pessoa em faixas diferentes.
- [x] 3.2 Testar com Playwright o fluxo completo com o arquivo de referência e conferir os resultados da página 1 para 16/11, 25/11 e 17/11. Repetir com uma página ilegível entre páginas válidas e com um arquivo totalmente incompatível. Verificar os avisos e a cobertura sob filtros.
