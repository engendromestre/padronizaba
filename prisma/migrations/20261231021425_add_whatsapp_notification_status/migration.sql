CREATE TYPE "WhatsAppLogStatus" AS ENUM ('PENDING', 'SENT', 'FAILED');

ALTER TABLE "whatsapp_logs"
  ADD COLUMN "grupoId" TEXT,
  ADD COLUMN "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ALTER COLUMN "sentAt" DROP NOT NULL,
  ALTER COLUMN "sentAt" DROP DEFAULT;

ALTER TABLE "whatsapp_logs"
  ADD COLUMN "status_new" "WhatsAppLogStatus";

UPDATE "whatsapp_logs"
SET "status_new" = CASE
  WHEN "status" = 'SENT' THEN 'SENT'::"WhatsAppLogStatus"
  WHEN "status" = 'FAILED' THEN 'FAILED'::"WhatsAppLogStatus"
  ELSE 'PENDING'::"WhatsAppLogStatus"
END;

ALTER TABLE "whatsapp_logs"
  ALTER COLUMN "status_new" SET NOT NULL,
  ALTER COLUMN "status_new" SET DEFAULT 'PENDING';

ALTER TABLE "whatsapp_logs" DROP COLUMN "status";
ALTER TABLE "whatsapp_logs" RENAME COLUMN "status_new" TO "status";

ALTER TABLE "whatsapp_logs"
  ADD CONSTRAINT "whatsapp_logs_grupoId_fkey"
  FOREIGN KEY ("grupoId") REFERENCES "grupos_whatsapp"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE UNIQUE INDEX "whatsapp_logs_consultaId_grupoId_key"
  ON "whatsapp_logs"("consultaId", "grupoId");
CREATE INDEX "whatsapp_logs_status_updatedAt_idx"
  ON "whatsapp_logs"("status", "updatedAt");
