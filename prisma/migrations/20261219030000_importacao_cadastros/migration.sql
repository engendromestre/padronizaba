CREATE TABLE "importacoes_cadastros" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "arquivoNome" TEXT NOT NULL,
    "arquivoSha256" TEXT NOT NULL,
    "resumo" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "importacoes_cadastros_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "importacoes_cadastros_empresaId_arquivoSha256_key"
ON "importacoes_cadastros"("empresaId", "arquivoSha256");

ALTER TABLE "importacoes_cadastros"
ADD CONSTRAINT "importacoes_cadastros_empresaId_fkey"
FOREIGN KEY ("empresaId") REFERENCES "empresas"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "importacoes_cadastros"
ADD CONSTRAINT "importacoes_cadastros_usuarioId_fkey"
FOREIGN KEY ("usuarioId") REFERENCES "users"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;
