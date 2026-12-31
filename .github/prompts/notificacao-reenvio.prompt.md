---
agent: agent
description: Status e reenvio da notificação do registro de abate
---

# Status e reenvio da notificação do registro de abate

## Como trabalhar
1. Confirme que a branch atual é `feature/notificacao-reenvio`. Se não for, pare.
2. Leia o código antes de alterar e siga os padrões do projeto.
3. Apresente um plano curto e **espere minha aprovação**.
4. Implemente por etapas, rodando lint, verificação de tipos e testes em cada uma.
5. Não faça push, merge nem `git flow feature finish`. Não altere o deploy.
6. Nunca chame o n8n ou o WhatsApp reais. Use simulação nos testes e no desenvolvimento.

## Onde olhar
- `src/app/api/consultas/route.ts`: dispara `N8N_WEBHOOK_URL` sem aguardar nem conferir a resposta.
- `src/app/api/internal/consultas/[id]/route.ts` e `src/lib/internal-auth`: API usada pelo n8n.
- `prisma/schema.prisma`: modelo `WhatsAppLog`, hoje sem nenhuma gravação.
- `src/app/(dashboard)/dashboard` e `src/app/(dashboard)/consulta/[id]/page.tsx`: exibem o status.
- Central de sincronização: localize o componente. É a fila offline (aparelho -> servidor),
  diferente da notificação (servidor -> WhatsApp e planilha). Não misture os conceitos.

## Requisitos

### Servidor
- Função única de disparo: grava `PENDING`, chama o webhook com timeout e grava
  `FAILED` com o erro se a resposta não for 2xx ou se a URL não estiver configurada.
  Uma falha no disparo não pode impedir o salvamento do registro.
- Status por grupo. Se necessário, adicione o grupo ao `WhatsAppLog` com migração Prisma.
- `POST /api/internal/consultas/[id]/status`: protegida pela chave interna, recebe
  `SENT` ou `FAILED` por grupo, com `messageId` ou `erro`. Deve ser idempotente.
- `POST /api/consultas/[id]/reenviar`: respeita empresa e perfil (consultor só os próprios).
  Recusa cancelados, bloqueia envio duplicado simultâneo, reenvia só os grupos que
  falharam e exige confirmação para registro já `SENT`.
- Registrar na auditoria quem reenviou e quando.

### Interface (mobile first)
- Estados: Sem informação (sem log, registros antigos), Enviando, Enviado, Falhou.
- `PENDING` há mais de 5 minutos é exibido como Falhou.
- Botão "Reenviar" no cartão com falha e na tela de detalhes.
- Botão "Reenviar falhas (N)" no painel, só para Admin e Super Admin, com confirmação
  listando os registros, envio sequencial com intervalo e resumo ao final.
  Nunca inclui `SENT`, `PENDING` em andamento ou registros sem histórico.
- Aviso de sucesso ou erro após cada ação.
- Central de sincronização: confirmar quando a fila offline for enviada e permitir
  tentar de novo o que falhar. Antes, investigue se há defeito e me informe.

### n8n
Documente em `docs/architecture/notificacao-n8n.md` (sem chaves nem senhas):
- chamada HTTP de retorno de status após o nó do WhatsApp, com caminho de erro;
- troca de "Append Row" por "Append or update row", usando `ID CONSULTA`.

## Pronto quando
- Testes unitários e e2e cobrem sucesso, falha, reenvio, permissões e lote.
- Migração aplica em banco limpo.
- Resumo final lista arquivos alterados, pendências e passos manuais no n8n.