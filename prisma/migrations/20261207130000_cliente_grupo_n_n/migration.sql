ALTER TABLE "grupos_whatsapp"
  ADD COLUMN "estado" TEXT,
  ADD COLUMN "responsavel" TEXT,
  ADD COLUMN "cobranca" TEXT,
  ADD COLUMN "precoKgCab" DOUBLE PRECISION,
  ADD COLUMN "taxaMinima" DOUBLE PRECISION,
  ADD COLUMN "cpfCnpjResponsavel" TEXT,
  ADD COLUMN "dadosNf" TEXT,
  ADD COLUMN "condPagto" TEXT;

CREATE TABLE "cliente_grupos" (
  "id" TEXT NOT NULL,
  "clienteId" TEXT NOT NULL,
  "grupoId" TEXT NOT NULL,
  "isentoComplementoTaxaMin" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "cliente_grupos_pkey" PRIMARY KEY ("id")
);

INSERT INTO "cliente_grupos" ("id", "clienteId", "grupoId", "isentoComplementoTaxaMin", "createdAt")
SELECT md5('cliente_grupo:' || "clienteId" || ':' || "id"),
       "clienteId",
       "id",
       false,
       "createdAt"
FROM "grupos_whatsapp"
WHERE "clienteId" IS NOT NULL;

CREATE UNIQUE INDEX "cliente_grupos_clienteId_grupoId_key"
  ON "cliente_grupos"("clienteId", "grupoId");
CREATE INDEX "cliente_grupos_grupoId_idx" ON "cliente_grupos"("grupoId");

ALTER TABLE "cliente_grupos"
  ADD CONSTRAINT "cliente_grupos_clienteId_fkey"
    FOREIGN KEY ("clienteId") REFERENCES "clientes"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "cliente_grupos_grupoId_fkey"
    FOREIGN KEY ("grupoId") REFERENCES "grupos_whatsapp"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "grupos_whatsapp" DROP CONSTRAINT "grupos_whatsapp_clienteId_fkey";
ALTER TABLE "grupos_whatsapp" DROP COLUMN "clienteId";
