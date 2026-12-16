## 1. Persistência e acesso

- [x] 1.1 Adicionar API Fastify/TypeScript e PostgreSQL aos ambientes Compose e configurar migrações e volume. Verificar inicialização do zero, persistência após reinício e restauração em base separada.
- [x] 1.2 Implementar autenticação, provisionamento e autorização por empresa. Testar sessão expirada, acesso legítimo e tentativas de listar, criar, ler ou revisar rascunhos de outra empresa pela API.
- [x] 1.3 Modelar vínculos, fontes, versões de jornadas e saldos, decisões e diagnósticos. Testar unicidade por empresa, vínculo e chave temporal e preservação do sinal do saldo e das datas de origem.

## 2. Importação e conciliação

- [x] 2.1 Reutilizar leitores para gerar a prévia estruturada e salvar o lote atomicamente. Verificar batidas, escala disponível, justificativas, posição de saldo, página, corte e erros com os artefatos locais.
- [x] 2.2 Implementar retomada por hash e comparação semântica. Testar upload simultâneo, retry após timeout, PDF regenerado, separação entre empresas e rollback de falha parcial.
- [x] 2.3 Implementar conciliação explícita de vínculos e revisão versionada. Testar homônimos, matrícula ausente, edição concorrente e invalidação de confirmação sobre dado alterado.
- [x] 2.4 Testar sobreposição 01–05/12 e 01–10/12 com quatro dias iguais, cinco novos e um divergente, arquivo menor, omissão de pessoa, batida substituída por vazio e divergência de saldo no mesmo corte.

## 3. Fluxo do DP

- [x] 3.1 Introduzir Vue Router com URLs de relatórios, lista e detalhe de importações. Verificar acesso direto, refresh, histórico do navegador e funcionamento dos relatórios locais sem salvar dados.
- [x] 3.2 Exibir empresa de destino, prévia, resumo por situação, antes/depois, origem e decisões. Testar em navegador o salvamento explícito e a retomada por outra sessão autorizada, inclusive após reenvio do mesmo espelho.
