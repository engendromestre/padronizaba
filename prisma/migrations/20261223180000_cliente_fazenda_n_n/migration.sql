CREATE TABLE "cliente_fazendas" (
  "id" TEXT NOT NULL,
  "clienteId" TEXT NOT NULL,
  "fazendaId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "cliente_fazendas_pkey" PRIMARY KEY ("id")
);

INSERT INTO "cliente_fazendas" ("id", "clienteId", "fazendaId", "createdAt")
SELECT md5('cliente_fazenda:' || "clienteId" || ':' || "id"),
       "clienteId",
       "id",
       "createdAt"
FROM "fazendas";

CREATE UNIQUE INDEX "cliente_fazendas_clienteId_fazendaId_key"
  ON "cliente_fazendas"("clienteId", "fazendaId");
CREATE INDEX "cliente_fazendas_fazendaId_idx" ON "cliente_fazendas"("fazendaId");

ALTER TABLE "cliente_fazendas"
  ADD CONSTRAINT "cliente_fazendas_clienteId_fkey"
    FOREIGN KEY ("clienteId") REFERENCES "clientes"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "cliente_fazendas_fazendaId_fkey"
    FOREIGN KEY ("fazendaId") REFERENCES "fazendas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "fazendas" DROP CONSTRAINT "fazendas_clienteId_fkey";
ALTER TABLE "fazendas" DROP COLUMN "clienteId";
