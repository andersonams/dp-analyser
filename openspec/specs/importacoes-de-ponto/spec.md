# importacoes-de-ponto Specification

## Purpose

Permitir ao DP salvar e retomar espelhos estruturados e conciliar sobreposições sem duplicar jornadas.

## Requirements

### Requirement: Importação explícita e retomada por empresa

O sistema SHALL receber o PDF na API, extrair e validar os dados e apresentar prévia para salvar um rascunho com período, origem, página, versão do leitor e diagnósticos. O PDF é processado em memória e não é armazenado. O acesso não exige login até que a autenticação global seja implementada.

#### Scenario: Salvar e retomar

- **WHEN** o DP salva o espelho e abre novamente a URL do rascunho
- **THEN** ele vê os dados e as decisões já salvos, sem reenviar o PDF

#### Scenario: Acesso sem login

- **WHEN** uma pessoa acessa a aplicação sem uma sessão de login
- **THEN** pode consultar e revisar os rascunhos das empresas disponíveis, e as novas decisões são registradas com uma identidade técnica

#### Scenario: Análise local

- **WHEN** o DP envia um espelho para importação ou análise de almoço
- **THEN** a API processa o PDF e retorna dados e diagnósticos; o arquivo não é mantido após o processamento

### Requirement: Identidade e granularidade dos fatos

O sistema SHALL identificar o vínculo dentro da empresa e conservar data, batidas ordenadas, escala disponível e justificativa da jornada. Cada saldo assinado do rodapé deve ficar associado ao vínculo e à data de corte. Dados incertos devem ser identificados.

#### Scenario: Matrícula ausente e identidade duvidosa

- **WHEN** a identidade não pode ser determinada de forma inequívoca
- **THEN** o DP vê a pendência e pode associar o registro a um vínculo ou registrar vínculo distinto, com autor e origem da decisão

### Requirement: Importação idempotente

O sistema SHALL reutilizar a importação do mesmo arquivo na empresa, inclusive em reenvios concorrentes. Arquivos com bytes distintos e fatos equivalentes devem compartilhar os fatos já conhecidos e preservar a origem de cada leitura.

#### Scenario: Duplo envio ou retry após timeout

- **WHEN** duas requisições enviam o mesmo espelho para a mesma empresa
- **THEN** ambas identificam a mesma importação completa, com um único conjunto de dados e decisões de revisão preservadas

#### Scenario: PDF regenerado

- **WHEN** apenas a representação do arquivo ou a ordem das páginas muda e os dados conciliados são equivalentes
- **THEN** o sistema informa que não há alteração de dados e não duplica jornadas nem saldos

### Requirement: Sobreposição e revisão rastreável

O sistema SHALL comparar jornadas por vínculo e data e saldos por vínculo e corte, distinguindo dados novos, iguais, divergentes ou incertos. Deve mostrar antes, depois e origens nas divergências e preservar dados ausentes do novo documento.

#### Scenario: Ampliação de período com correção

- **WHEN** após 01–05/12 chega 01–10/12 para o mesmo vínculo com uma batida alterada no dia 3
- **THEN** o resumo indica quatro dias iguais, cinco novos e um divergente, separadamente do novo saldo de corte
- **AND** a divergência fica pendente e nenhuma decisão anterior é aplicada automaticamente ao valor alterado

#### Scenario: Mesmo corte com saldo diferente

- **WHEN** dois espelhos indicam saldos diferentes para o mesmo vínculo e data de corte
- **THEN** o DP vê ambos os valores assinados para revisão, sem soma nem substituição silenciosa

#### Scenario: Omissão e célula vazia

- **WHEN** o segundo espelho omite um dia ou pessoa e traz outra célula reconhecidamente vazia que antes continha batidas
- **THEN** a omissão preserva o histórico e a célula vazia aparece como divergência explícita

#### Scenario: Revisões simultâneas

- **WHEN** dois usuários salvam decisões incompatíveis para a mesma revisão
- **THEN** a segunda gravação sobre versão desatualizada exige nova conferência e preserva a decisão já salva

### Requirement: Classificação do espelho e dos vínculos

O sistema SHALL exigir o tipo Obra ou Incorporação na importação, registrar a classificação e avisar divergências antes de salvar ou publicar uma alteração de tipo.

#### Scenario: Tipo divergente

- **WHEN** uma pessoa já registrada em Obra aparece em um espelho marcado como Incorporação
- **THEN** o DP vê a divergência e precisa confirmar antes de salvar a mudança

### Requirement: Conferência obrigatória e falhas de leitura

O sistema SHALL exigir a conferência das ocorrências de banco de horas antes da publicação e apresentar separadamente os avisos de leitura, com pessoa e página quando identificadas.

#### Scenario: Confirmação em lote

- **WHEN** há ocorrências pendentes com justificativa
- **THEN** o DP pode manter os saldos originais dessas ocorrências em uma ação conjunta

#### Scenario: Página sem pessoa identificada

- **WHEN** uma página não pode ser associada a uma pessoa
- **THEN** o sistema impede sua aprovação e a publicação até que o arquivo seja corrigido e importado novamente

#### Scenario: Saldo ausente em página identificada

- **WHEN** o saldo do rodapé não foi encontrado em uma página reconhecida
- **THEN** o DP pode aprovar o aviso sabendo que o saldo ausente não será criado e ficará em branco na planilha
