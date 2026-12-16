# importacoes-de-ponto Specification

## Purpose

Permitir ao DP salvar e retomar espelhos estruturados e conciliar sobreposições sem duplicar jornadas.

## Requirements

### Requirement: Importação explícita e retomada por empresa

O sistema SHALL oferecer navegação direta para as análises locais e para importações. Após uma prévia local, o DP poderá salvar os dados estruturados em rascunho e consultá-los novamente, com período, origem, página, versão do leitor e diagnósticos. O acesso não exige login até que a autenticação global seja implementada.

#### Scenario: Salvar e retomar

- **WHEN** o DP salva o espelho e abre novamente a URL do rascunho
- **THEN** ele vê os dados e as decisões já salvos, sem reenviar o PDF

#### Scenario: Acesso sem login

- **WHEN** uma pessoa acessa a aplicação sem uma sessão de login
- **THEN** pode consultar e revisar os rascunhos das empresas disponíveis, e as novas decisões são registradas com uma identidade técnica

#### Scenario: Análise local

- **WHEN** o DP abre diretamente a rota de almoço ou banco e usa o relatório local
- **THEN** as análises existentes continuam disponíveis sem transmissão automática do PDF ou de seus dados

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
