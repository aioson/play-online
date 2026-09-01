-- Refoundation Phase 1 (play-online-refoundation) — drift repair (Postgres).
--
-- O trabalho do portal (commit 94c646b) adicionou estas cinco colunas ao model
-- App em schema.prisma sem gerar migration. Qualquer banco construído a partir
-- das migrations commitadas fica sem elas e toda leitura de App falha.
-- Aditiva: as linhas existentes assumem os defaults do schema.

ALTER TABLE "apps"
  ADD COLUMN "is_site_app" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "widget_enabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "display_order" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "display_icon" VARCHAR(64),
  ADD COLUMN "display_color" VARCHAR(7);
