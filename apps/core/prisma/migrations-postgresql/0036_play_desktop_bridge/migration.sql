-- play-desktop-vps-bridge Phase 2 (CAP-pdvb-do-play-channel) — Postgres.
--
-- Same additive shape as the MySQL twin: `play` in "AppInstallSource",
-- `apps.project_key` (unique) and `apps.project_label`, and the platform
-- addresses on `installations`, all NULL by default.
--
-- Reverse (manual): an enum value cannot be dropped in Postgres without
-- recreating the type; the columns go with
--   DROP INDEX "apps_project_key_key";
--   ALTER TABLE "apps" DROP COLUMN "project_key", DROP COLUMN "project_label";
--   ALTER TABLE "installations" DROP COLUMN "panel_host", DROP COLUMN "auth_host", DROP COLUMN "portal_host";
ALTER TYPE "AppInstallSource" ADD VALUE IF NOT EXISTS 'play';
ALTER TABLE "apps" ADD COLUMN "project_key" VARCHAR(80), ADD COLUMN "project_label" VARCHAR(120);
CREATE UNIQUE INDEX "apps_project_key_key" ON "apps"("project_key");
ALTER TABLE "installations" ADD COLUMN "panel_host" VARCHAR(255), ADD COLUMN "auth_host" VARCHAR(255), ADD COLUMN "portal_host" VARCHAR(255);
