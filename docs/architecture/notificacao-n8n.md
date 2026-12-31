# Integração n8n da notificação do registro de abate

## Disparo

O servidor chama `N8N_WEBHOOK_URL` com timeout e envia:

```json
{
  "consultaId": "ID_DA_CONSULTA",
  "grupos": [
    {
      "id": "ID_INTERNO_DO_GRUPO",
      "nomeGrupo": "Nome",
      "groupIdWhatsapp": "ID_NO_WHATSAPP"
    }
  ]
}
```

O servidor cria um `WhatsAppLog` por grupo com status `PENDING`. Uma resposta HTTP 2xx deixa o grupo em `PENDING` até o n8n devolver o resultado. Falha HTTP ou timeout grava `FAILED`.

Não configure esta integração para chamar instâncias reais durante testes. Use um webhook simulador e uma chave interna fictícia.

## Retorno de status

Após o nó do WhatsApp, o n8n deve chamar:

```text
POST /api/internal/consultas/{consultaId}/status
x-internal-api-key: {INTERNAL_SYNC_API_KEY}
Content-Type: application/json
```

No sucesso:

```json
{
  "status": "SENT",
  "grupoId": "ID_INTERNO_DO_GRUPO",
  "messageId": "ID_DA_MENSAGEM"
}
```

No caminho de erro do nó do WhatsApp:

```json
{
  "status": "FAILED",
  "grupoId": "ID_INTERNO_DO_GRUPO",
  "erro": "Descrição segura do erro"
}
```

`groupIdWhatsapp` pode ser usado no lugar de `grupoId`. O retorno é idempotente.

O nó de retorno deve ficar em uma branch separada para sucesso e erro. O caminho de erro deve executar o `FAILED` antes de finalizar ou repetir a execução.

## Planilha

Troque o nó **Append Row** por **Append or update row**. Use a coluna `ID CONSULTA` como chave de busca e atualização. Não use nome do cliente, data ou índice da linha como chave.

## Segurança

- Nunca coloque `N8N_WEBHOOK_URL`, `INTERNAL_SYNC_API_KEY` ou credenciais em código ou documentação versionada.
- Configure os valores como variáveis de ambiente.
- Não compartilhe a chave interna no payload da planilha.
