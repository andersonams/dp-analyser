## 1. Finalização

- [x] 1.1 Criar migrações para publicações, fatos vigentes, origem e agregados versionados. Testar migração de banco com rascunhos existentes e confirmar ausência de publicação implícita.
- [x] 1.2 Implementar a operação de finalização por empresa com verificação de revisão, pendências e decisões. Testar aceitações, rejeições, isolamento entre empresas e tentativa sobre base desatualizada.
- [x] 1.3 Gravar publicação e agregados em transação. Testar chamadas concorrentes, retry após timeout e rollback após falha entre as gravações.

## 2. Indicadores e cobertura

- [x] 2.1 Calcular os saldos, variações e taxas por vínculo e empresa. Testar o exemplo +06h/+08h/+11h, saldos negativos, base zero, vínculos sem fechamento anterior e carga desconhecida.
- [x] 2.2 Recalcular competências e cortes dependentes após sobreposição ou correção. Testar semana atravessando o mês, ano novo, mês parcial e correção que afeta o mês seguinte.
- [x] 2.3 Expor cards e séries a partir dos agregados e detalhe com origem. Verificar leitura sem agrupamento de fatos brutos nos endpoints do dashboard e correspondência da versão entre indicador e detalhe.

## 3. Fluxo do DP

- [x] 3.1 Exibir Finalizar análise com impedimentos e retorno da publicação e criar rota do dashboard com competência, cobertura, indicadores por empresa/vínculo e explicação para valores indisponíveis.
- [x] 3.2 Validar no navegador que o rascunho da segunda semana preserva a primeira publicação e que o sucesso da finalização já exibe os novos números. Conferir drill-down até a página do espelho, estado vazio e permanência de dados válidos após falha.

## 4. Complementos implementados

- [x] 4.1 Centralizar leitura, extração e validação dos espelhos na API, processando o PDF em memória sem armazená-lo e salvando rascunhos a partir da prévia da API.
- [x] 4.2 Registrar tipo Obra ou Incorporação, avisar divergências e oferecer filtro no dashboard.
- [x] 4.3 Exigir conferência de banco de horas e revisão de avisos, com ações em lote e proteção contra páginas sem identificação.
- [x] 4.4 Disponibilizar análise individual, busca, ordenação, paginação e exportação dos saldos publicados por tipo, incluindo variações disponíveis.
- [x] 4.5 Substituir a tela antiga de banco de horas pelo dashboard e redirecionar seu endereço anterior.
