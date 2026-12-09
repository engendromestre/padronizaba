# Índice arquitetural — Padroniza

> Índice rápido. Abra os arquivos apontados antes de mudanças transversais.

## 1. Stack e arquitetura confirmadas
- Next.js 16 App Router, React 19 e TypeScript estrito; Tailwind CSS 4.
- Aplicação full-stack em `src/app`: rotas de páginas em `src/app/**/page.tsx`, componentes e API REST em `src/app/api/**/route.ts`.
- Auth.js/NextAuth beta com provider de credenciais e JWT no modelo `next-auth`.
- Prisma 7 com PostgreSQL; adapter PG e cliente gerado em `src/generated/prisma`.
- Validação com Zod; formulários com React Hook Form e Zod resolver.
- UI com TanStack Table, máscaras Maskito, React Query, Lucide e componentes próprios.
- PWA: service worker em `public/sw.js`, IndexedDB para fila offline e cópia de listas.
- Integrações: Evolution API para grupos WhatsApp, N8N via webhook, SMTP/Nodemailer e IBGE.

## 2. Mapa de diretórios e entradas
- `src/app/(dashboard)/`: shell autenticado, dashboard, consulta e áreas de configuração.
- `src/app/login/`, `src/app/convite/`: autenticação, ativação e recuperação de senha.
- `src/app/api/`: backend HTTP por convenção Next. Entradas principais: auth, consultas, clientes, fazendas, grupos, frigoríficos, categorias e administração.
- `src/components/`: layout compartilhado, tabelas, modais, formulários e navegação.
- `src/lib/`: regras reutilizáveis, autenticação, Prisma, permissões, auditoria, validação, e-mail e integrações.
- `src/lib/schemas/consulta.ts`: contrato da consulta online/offline.
- `src/lib/offline/`: IndexedDB e sincronização PWA.
- `prisma/schema.prisma`: modelo de dados; `prisma/migrations/`: histórico SQL.
- `public/sw.js`: cache de assets e sincronização da fila.
- `tests/unit/`: Vitest; `tests/e2e/`: Playwright; `tests/fixtures/` e `tests/db-helpers.ts`.
- Configuração central: `package.json`, `next.config.ts`, `prisma.config.ts`, `tsconfig.json`, `vitest.config.mts`, `playwright.config.ts`.

## 3. Dependências entre módulos
- Páginas Server Component usam `auth()` e `prisma`; interações usam `fetch("/api/...")`.
- `src/app/api/**/route.ts` usa `auth()`, filtros de `src/lib/permissoes.ts` e Prisma.
- Prisma é encapsulado por `src/lib/prisma.ts`; o modelo ativo fica em `prisma/schema.prisma`.
- Frontend usa Zod/React Hook Form; APIs também usam schemas Zod/validações próprias antes de escrever.
- `NovaConsultaClient` salva online ou no IndexedDB (`offlineDb.ts`) e agenda o service worker.
- O service worker lê a fila IndexedDB e POSTa em `/api/consultas`; o servidor usa `offlineId` para idempotência.
- Evolution sincroniza grupos para cache local e vincula clientes via `ClienteGrupo` N:N.
- Consultas criam relações de parceiros e grupos notificados; integração interna consulta dados via chave API.
- E-mail usa SMTP/Nodemailer; convites e reset usam links com tokens no banco.

## 4. Convenções efetivamente encontradas
- Alias global `@/* -> src/*`; componentes podem ser Server ou Client; `"use client"` é explícito.
- API usa `NextRequest/NextResponse`, parâmetros dinâmicos como `Promise<{ id: string }>`.
- Respostas usam `NextResponse.json`; erros comuns: 400 payload, 401 sessão, 403 perfil/empresa, 404 inexistência, 409 conflito, 500 operação.
- Soft delete predominante via `deletedAt`/`ativo`; removals verificam dependências antes de excluir.
- Perfis: `SUPER_ADMIN`, `ADMIN`, `CONSULTOR`, `CLIENTE`; empresa controla tenant, cliente controla dados próprios.
- Auditoria tenta registrar alterações em `AuditoriaLog`; falha de auditoria não derruba operação principal.
- Zod valida documentos opcionais, nomes, senhas, convite e consulta; documentos são normalizados removendo máscara.
- Tabelas usam `DataTable`/`DataTableMobile`; modais usam componentes em `components/ui`.
- Logs operacionais usam `console.error`/`console.log`; mensagens ao usuário são em português.

## 5. Pontos de atenção da v1
- `ClienteGrupo` é uma mudança recente 1:N -> N:N; migração deve ser revisada e testada em banco real.
- Documento de cliente foi tornado opcional; preservar `null`, duplicatas por documento e `NOT NULL` legado.
- O fluxo offline possui código legado/temporário: tipos `ItemLista = any` e duplicação de leitura IndexedDB no SW.
- Consultas, parceiros, notificações WhatsApp e idempotência offline são áreas críticas; poucos testes unitários.
- E2E cobre login, convite, categorias, fazendas, parceiros, grupos N:N, cliente sem documento e frigoríficos.
- Há cobertura insuficiente de atualizações/deletes, autorização cross-tenant, Evolution, SMTP, N8N e sincronização offline.
- Seed de produção, seed de testes e seed principal possuem credenciais/padrões distintos; nunca usar seed real em banco `_test`.

## 6. Comandos reais
- `npm run dev`: Next em `localhost:3000`.
- `npm run build`: build Next com limite de heap configurado.
- `npm run start`: inicia build na porta 3000.
- `npm run lint`: ESLint.
- `npx tsc --noEmit`: tipos.
- `npx prisma generate`: gera cliente em `src/generated/prisma`.
- `npx prisma migrate deploy`: aplica migrações.
- `npm run seed` / `npm run seed:prod`: seeds definidos.
- `npm run test:unit`: Vitest com `.env.test`.
- `npm run test:e2e`: Playwright; reset seguro exige banco nomeado `_test`.

## 7. Referências adicionais
- Detalhes do fluxo integrado de cadastro: `docs/architecture/cadastro-cliente-integrado.md`.
- Ainda não existem arquivos em `.github/instructions/`; use esse diretório para instruções específicas por área sem duplicar este índice.
- CI em `.github/workflows/ci.yml`; valida lint, tipos, unitários, E2E e build antes do deploy.