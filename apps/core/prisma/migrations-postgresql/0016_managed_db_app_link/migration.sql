-- Refoundation Phase 4 (CAP-refound-managed-db, AC-refound-06) — Postgres.
-- O banco gerenciado passa a servir os apps dos dois canais: app_id liga o
-- registro ao App. Aditiva e nullable.

ALTER TABLE "database_services"
  ADD COLUMN "app_id" BIGINT;

CREATE INDEX "database_services_app_id_idx" ON "database_services"("app_id");

-- SET NULL, não CASCADE: desinstalar o app não pode apagar silenciosamente o
-- registro do banco, senão o container e o volume Docker ficam órfãos sem
-- nenhuma superfície para removê-los.
ALTER TABLE "database_services"
  ADD CONSTRAINT "database_services_app_id_fkey"
  FOREIGN KEY ("app_id") REFERENCES "apps"("id") ON DELETE SET NULL ON UPDATE CASCADE;
