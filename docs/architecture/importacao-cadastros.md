# Importação de cadastros

A importação pontual é acessada pelo Painel Administrativo em **Importar Cadastros**. Ela recebe um workbook `.xlsx` exportado do Google Sheets e apresenta uma prévia antes de gravar qualquer dado.

## Preparar a planilha

No Google Sheets, baixe a planilha como **Microsoft Excel (.xlsx)**. O arquivo deve conter as abas:

- `CLIENTES`
- `GRUPOS_WPP`
- `VINC_CLI_GRU`
- `FRIGORIFICOS`

O tamanho máximo é 5 MB. Abas de usuários, configurações, estados e cidades não são importadas.

## Revisão e gravação

- Clientes são associados por empresa e nome normalizado. Nomes repetidos na planilha ou correspondências existentes exigem decisão do administrador.
- Grupos precisam corresponder a um grupo sincronizado no cache do WhatsApp. A importação habilita e
  ativa o grupo automaticamente antes de criar os vínculos. A planilha não contém o ID externo necessário
  para criar um grupo ausente do cache.
- Frigoríficos dependem de uma cidade e UF já cadastradas em **Configurações → Localização**.
- Vínculos cliente–grupo usam os IDs da aba `CLIENTES`; divergências de nome são avisadas, mas não descartam um vínculo cujo ID seja válido.
- Registros existentes nunca são atualizados automaticamente. Linhas inválidas e itens ignorados ficam fora da carga.
- O arquivo é analisado em memória e não é armazenado. O sistema registra empresa, usuário, nome, hash
  e resumo do lote. O mesmo arquivo pode ser reprocessado de forma idempotente para concluir cadastros,
  ativações e vínculos que estavam pendentes.

A migração `20261219030000_importacao_cadastros` precisa estar aplicada antes de habilitar a tela em produção.
