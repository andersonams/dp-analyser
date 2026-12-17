## Execução de Tarefas (OpenSpec)

Ao executar `/opsx:apply`, `openspec apply` ou a skill `openspec-apply-change`:

1. **Loop Contínuo Obrigatório:** Execute todas as tarefas pendentes no `tasks.md` sequencialmente em um único fluxo contínuo até atingir 100% de conclusão.
2. **Proibido Relatório Parcial:** NÃO encerre o turno e NÃO envie mensagens de status intermediárias após concluir uma tarefa individual ou fazer um grupo de testes passar.
3. **Atualização Silenciosa de Progresso:** Ao finalizar cada item, apenas marque `[x]` no `tasks.md` e inicie imediatamente a próxima tarefa no mesmo turno.
4. **Critérios de Parada:** Só interrompa a execução para falar com o usuário quando:
   - Todas as tarefas (`N/N`) estiverem implementadas, verificadas e marcadas como `[x]`.
   - Houver uma **decisão pendente** ou **algum conflito/ambiguidade identificado na implementação**, conforme previsto nas regras de interrupção da própria skill `openspec-apply-change` (como contradições na especificação, requisitos pouco claros ou erros bloqueantes que não possam ser resolvidos autonomamente).