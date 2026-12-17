# Spec Delta

## MODIFIED Requirements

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


## ADDED Requirements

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
