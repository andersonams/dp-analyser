## Context

App.vue alterna LunchAnalysis e BankHours em memória. Os leitores em src/lib/pdf.ts, analysis.ts e bank.ts já extraem informações por página. O Compose atual inicia o frontend e o deploy tem ambientes distintos. A nova rota deve explicitar quando os dados saem do navegador.

## Goals / Non-Goals

Persistir dados estruturados revisáveis. A retenção do binário original e a publicação mensal são decisões separadas. Rascunhos só contêm propostas de alteração.

## Decisions

- Manter Vue, Tailwind e os leitores locais. Usar Vue Router com rotas de almoço, banco e importações, incluindo detalhe por ID e fallback de SPA. Preservar o estado útil das análises na navegação. Enviar os dados apenas ao salvar, com a empresa de destino visível. Recusar mistura de empregadores sem conciliação/autorização.
- Uma API Fastify em TypeScript valida esquema, datas, horários, origem, integridade e limites de cada lote. Autenticar com sessão no servidor, cookie protegido e controle de origem para mutações. Verificar associação usuário–empresa em toda operação e resolver IDs no escopo autorizado. Provisionar acesso inicial mediante configuração segura.
- No PostgreSQL, separar importação (empresa, hash dos bytes, período, autor, estado, versão do leitor), vínculo estável, jornada por vínculo/data, saldo por vínculo/corte e versões imutáveis dos fatos. Relacionar cada versão a suas origens e cada decisão ao usuário, revisão e instante. Registrar escalas, batidas em ordem, observações, sinais e valores desconhecidos explicitamente. Persistir horas em minutos e datas civis locais.
- Distinguir hash do arquivo e equivalência de conteúdo. Calcular a impressão do conteúdo no servidor sobre campos normalizados; conferir conteúdo e manter batidas, ordem, justificativa e ausências significativas. Excluir página e metadados gráficos dessa comparação. Conferir a consistência do conteúdo recebido em retries, pois o cliente fornece o hash dos bytes. Preservar diferenças decorrentes de nova versão do leitor para revisão explícita.
- Aplicar restrições únicas no banco e inserção transacional para importação e versões, com retry seguro. Falhas revertem o lote. Conciliar primeiro com a versão de referência conhecida; múltiplas versões pendentes ficam visíveis como conflito. Nunca eleger a última gravação como dado oficial. Salvar decisões com controle de versão otimista.
- A próxima change promoverá revisões a fatos vigentes e gravará agregados numa única transação de finalização idempotente. Os identificadores de versão e de origem permitem verificar se a base mudou antes de publicar.

## Risks / Trade-offs

- Homônimos e ausência de matrícula exigem conciliação explícita. Evitar associação automática baseada apenas no nome.
- Escalas e justificativas desconhecidas precisam permanecer distinguíveis de folga ou célula vazia.
- Banco persistente altera a operação do deploy. Usar migrações, volume por ambiente, acesso interno e restauração testada antes da entrada em produção.
