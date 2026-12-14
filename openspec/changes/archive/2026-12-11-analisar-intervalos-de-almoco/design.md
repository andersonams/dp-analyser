# Desenho da análise local

## Context

O repositório contém um espelho de ponto com texto extraível e 52 páginas. A conferência preliminar encontrou 25 datas por página. Duas modalidades de leitura pelo mesmo extrator coincidiram nas 1.300 linhas. Esse levantamento serve como referência inicial para o aceite.

## Goals / Non-Goals

O leitor atenderá ao layout do arquivo fornecido. O processamento ocorrerá em memória no navegador. O escopo inicial termina na consulta do relatório e de suas pendências.

## Decisions
- Empacotar o frontend com um Dockerfile e definir o serviço de desenvolvimento em compose.yaml. Publicar a porta do Vite para acesso pelo navegador. Excluir os PDFs de ponto do contexto de build com .dockerignore.

- Construir a interface com componentes Vue 3 em TypeScript e usar Tailwind CSS nos filtros, na tabela e nos avisos de revisão. Usar Vite no desenvolvimento e para gerar os arquivos estáticos, com o plugin oficial `@tailwindcss/vite` para compilar os estilos.
- Manter as regras de análise em TypeScript independentes dos componentes. Usar Vitest para testar a classificação e Playwright para conferir o fluxo completo no navegador.

- Usar PDF.js para obter texto e posição de cada trecho. Resolver a coluna pelos cabeçalhos da página e agrupar pela linha da data. Uma busca por todos os horários da página incluiria escala e totais.
- Validar a identidade pelo cabeçalho da própria página e usar a matrícula quando disponível. Manter a página como origem e tratar identificações conflitantes como falha. A matrícula está vazia em 37 páginas do arquivo inicial.
- Verificar a cobertura de páginas e datas pelo período lido. Datas ausentes ou repetidas e trechos indecifráveis geram diagnóstico. Registrar a evidência disponível e preservar a ordem original das batidas. Uma célula com conteúdo inesperado exige conferência.
- Separar a leitura da classificação. A regra das duas batidas centrais exige quatro horários válidos e estritamente crescentes na jornada comum. Encaminhar quantidade inesperada, ordem duvidosa ou observação ambígua para revisão. A classificação usa minutos inteiros.
- Manter os diagnósticos de página separados das contagens por linha, pois o número de linhas de uma página ilegível pode ser desconhecido. A consulta vincula cada pendência ao motivo e à página original quando disponível.
- Usar Poppler como segundo extrator durante o aceite. Comparar nome do cabeçalho, página, data e sequência integral de batidas, incluindo células vazias. Gerar o comparativo localmente a partir do PDF original. A leitura independente permanece fora do fluxo do usuário.

## Risks / Trade-offs

- Dois extratores podem coincidir no mesmo erro de associação. Conferir visualmente todas as divergências e uma amostra das concordâncias no início, meio e fim, cobrindo as três faixas, batidas incompletas, observações e vazios.
- Um layout alterado pode deslocar horários para outra coluna. Exercitar páginas modificadas e exigir um diagnóstico sempre que a associação for incerta.
- O total de 1.300 linhas vale para este arquivo de referência. Para outros períodos no mesmo layout, derivar a cobertura esperada do documento.
