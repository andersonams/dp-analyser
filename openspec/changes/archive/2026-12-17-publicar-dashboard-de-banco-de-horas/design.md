## Context

O PostgreSQL já guarda fatos por empresa, vínculo, tipo e data, versões imutáveis, origens e decisões. O serviço de importações distingue divergências, candidatos de leitura e diagnósticos. Esses dados permitem identificar qual versão o DP aceitou. A hora de upload e a data de corte são campos com significados distintos.

## Goals / Non-Goals

Publicar indicadores mensais com atualização semanal e vínculo com a evidência. Uma publicação parcial é válida e identificada como tal. O fechamento administrativo definitivo de uma competência é uma operação futura.

## Decisions

- Registrar publicação por empresa, importação e revisão com chave única, autor, horário, versão da fórmula, fatos efetivos e publicações substituídas. Na migração, manter importações existentes como rascunhos até finalização explícita.
- Serializar publicações concorrentes na empresa, conferir a revisão e a base atual, reutilizar decisões vigentes e o critério de pendências da revisão. Uma rejeição mantém a versão vigente, se existir. Promover fatos e substituir agregados afetados na mesma transação. Repetição de publicação confirmada retorna seu identificador.
- Separar data máxima de corte da empresa e último corte de cada vínculo. Mostrar quem tem dados defasados; identificar a base de cobertura. Sem publicação no mês, exibir estado vazio. Uma importação tardia pode alterar o histórico sem recuar o corte mais recente.
- Trabalhar com minutos inteiros assinados. Saldo atual é a última posição observada por vínculo no mês. Mostrar separadamente a variação desde o corte anterior e desde o fechamento comparável do mês anterior. Usar como base mensal uma posição publicada que represente o encerramento do mês anterior ou o saldo inicial elegível do espelho; se só houver prévia, mostrar o corte disponível e o motivo da falta de comparação mensal.
- Crescimento do saldo = variação mensal / saldo inicial × 100 quando a base for positiva e o saldo continuar positivo ou zero. Para base zero/negativa ou troca de sinal, informar os minutos e a mudança de situação. Variação sobre a carga = variação mensal / minutos previstos no intervalo coberto × 100 se a carga for conhecida e positiva.
- No consolidado, somar saldos positivos e negativos por separado. Comparar a mesma população com bases válidas nos dois cortes e dividir as somas de numeradores e denominadores elegíveis para cada taxa. Persistir população, excluídos, numerador e denominador. Identificar vínculos com último corte anterior ao corte exibido.
- Disponibilizar consulta por empresa e competência no escopo de acesso vigente. Cards e série histórica consultam os agregados persistidos. Detalhes podem consultar linhagem e fontes. Cada resposta identifica a versão publicada para manter os detalhes consistentes com a consulta.

## Risks / Trade-offs

- Um relatório semanal que cruza a virada do mês pode não fornecer saldo no último dia. Explicitar a lacuna evita atribuir movimento ao mês errado.
- Correções podem modificar denominadores, cortes anteriores e bases do mês seguinte. Recalcular o conjunto dependente a partir dos fatos vigentes e testar correções fora de ordem.

## Complementos implementados

- A API lê o PDF em memória, calcula seu hash e produz dados estruturados e diagnósticos; não grava o PDF. A prévia estruturada é vinculada à empresa e ao autor, expira após um dia e é removida na próxima criação de prévia. O salvamento usa os dados da prévia da API, não os enviados pelo navegador.
- O tipo Obra ou Incorporação é escolhido na importação. Divergências de classificação são apresentadas antes de salvar e novamente quando a base publicada mudar. O dashboard oferece filtro por tipo, padrão Todos.
- A revisão de banco de horas é obrigatória para publicar, com confirmação individual e ação em lote para ocorrências com justificativa. Avisos de leitura são revisados separadamente; uma página sem pessoa identificada impede a publicação.
- A variação mensal usa um fechamento comparável publicado ou saldo inicial elegível do espelho; inconsistências com o total do período ou com outro fechamento tornam a comparação indisponível. O total do período serve para conferência, não é somado aos saldos de importações.
- O dashboard oferece página individual, origem, busca, ordenação e paginação; a exportação usa dados publicados e cria abas por tipo, independentemente do filtro da tela. O endereço antigo de banco de horas direciona ao dashboard.
