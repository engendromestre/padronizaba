# Cadastro integrado do cliente

## Objetivo

Oferecer um ponto único para consultar e manter o cadastro do cliente, sem juntar
as entidades nem tornar fazendas ou grupos obrigatórios.

## Visão geral do sistema

```mermaid
flowchart TD
  Admin[Administração] --> Convite[Convite por e-mail]
  Convite --> Ativacao[Ativação da conta]
  Ativacao --> Login[Login]
  Consultor[Consultor] --> Login
  ClienteUsuario[Usuário cliente] --> Login

  Login --> Acesso[Permissões por perfil, empresa e cliente]
  Acesso --> Painel[Painel e consultas autorizadas]
  Acesso --> Cadastros[Configurações e cadastros]
  Acesso --> NovaConsulta[Nova consulta de abate]

  Cadastros --> ClienteCadastro[Cadastro do cliente]
  ClienteCadastro --> ClienteDetalhe[Detalhes do cliente]
  ClienteDetalhe --> Fazenda[Fazendas associadas<br/>opcionais]
  ClienteDetalhe --> VinculoGrupo[Vínculo com grupos de WhatsApp<br/>opcional]
  Evolution[Evolution API] -->|Sincroniza catálogo de grupos| CatalogoGrupos[Grupos disponíveis]
  CatalogoGrupos --> VinculoGrupo
  Cadastros --> CadastrosBase[Empresas, usuários, frigoríficos,<br/>categorias e localidades]

  NovaConsulta --> Listas[Clientes, fazendas, frigoríficos,<br/>categorias e grupos vinculados]
  Listas -->|Com conexão| APIListas[APIs do sistema]
  APIListas --> Cache[Cache local das listas]
  Listas -->|Sem conexão| Cache
  NovaConsulta --> Envio{Conexão disponível?}
  Envio -->|Sim| APIConsulta[API valida e grava a consulta]
  Envio -->|Não| Fila[Consulta salva no aparelho<br/>e aguardando sincronização]
  Fila --> Reconexao[Conexão restaurada]
  Reconexao --> Sync[Fila sincronizada pela API<br/>com proteção contra duplicidade]
  Sync --> Banco
  APIConsulta --> Banco[(Banco de dados)]

  Banco -->|Consulta gravada| Webhook[Webhook da consulta]
  Webhook --> N8N[N8N processa as notificações<br/>para os grupos relacionados]
  Banco --> Painel

  classDef external fill:#fff3e0,stroke:#e08b26,color:#482800;
  class Evolution,N8N external;
```

## Fluxo de interface

- Na listagem de clientes, a ação **Visualizar** abre os detalhes do cliente.
- Os detalhes mostram cadastro, fazendas associadas e grupos de WhatsApp.
- Fazendas podem ser criadas ou editadas dentro do contexto do cliente. O campo
  Cliente fica pré-selecionado e bloqueado nesse fluxo. Estado e cidade são
  opcionais.
- Grupos são vinculados/desvinculados no mesmo contexto, usando a curadoria da
  Evolution já existente.
- Dados cadastrais continuam sendo alterados pelo formulário existente.
- As telas independentes de fazendas e curadoria de grupos continuam disponíveis.

## Persistência e APIs

- Fazendas podem não ter cidade associada; estado e cidade são opcionais no cadastro.
- Fazendas continuam usando `/api/fazendas` e `/api/fazendas/[id]`.
- Grupos continuam usando `/api/clientes/[id]/grupos`,
  `/api/clientes/[id]/grupos/[grupoId]` e `/api/evolution/grupos`.
- Autorização, auditoria, validação e regras de tenant permanecem nos endpoints
  existentes; o cliente nunca escolhe outro cliente ao criar fazenda via detalhe.

## Arquivos principais

- `src/app/(dashboard)/config/clientes/_components/ClientesClient.tsx`
- `src/app/(dashboard)/config/clientes/_components/modals/ClienteDetalhesModal.tsx`
- `src/app/(dashboard)/config/clientes/_components/modals/ClienteModal.tsx`
- `src/app/(dashboard)/config/fazendas/_components/modals/FazendaModal.tsx`
- `tests/e2e/config/cliente-detalhes.spec.ts`
