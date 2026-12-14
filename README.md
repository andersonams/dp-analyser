# Intervalos de almoço

Execute `docker compose up --build` e acesse http://localhost:5173. Node.js não é necessário no host quando o Docker e o Docker Compose estão disponíveis.

O código é compartilhado com o contêiner durante o desenvolvimento, e o Vite atualiza a aplicação quando os arquivos mudam. Após alterar as dependências, execute `docker compose up -d --build -V` para recriar o volume de `node_modules` com as dependências da nova imagem.

O PDF selecionado é processado na memória do navegador. O leitor reconhece o layout do espelho de ponto de referência; confira os diagnósticos e as pendências antes de usar os resultados.

Para desenvolvimento local: `npm ci`, `npm run dev`, `npm run build` e `npx vitest run tests`.

Alguns testes usam PDFs de referência privados em `artefacts/` e o utilitário `pdftotext` (Poppler). Os documentos não são incluídos no repositório; para executar esses testes, disponibilize os arquivos de referência localmente.

Para testar a imagem de produção localmente, execute `docker compose -f compose.production.yaml up --build` e acesse http://localhost:8080. A porta fica disponível apenas no próprio host; para publicar no VPS, a stack deverá ser integrada ao proxy reverso.
