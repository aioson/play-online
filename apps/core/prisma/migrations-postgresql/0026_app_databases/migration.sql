-- banco-do-app (CAP-bda-provision, CAP-bda-wizard-step, RULE-bda-02,
-- AC-bda-01, AC-bda-03, AC-bda-15) — Postgres.
--
-- Same additive shape as the MySQL twin: one new table, two nullable columns
-- on `install_sessions`, a new wizard step and three new audit values. Nothing
-- is backfilled, and `app_databases` never holds a password.
--
-- `ALTER TYPE ... ADD VALUE` on its own statements, as `0015_panel_security`
-- through `0025_ai_platform_revocation` already do: Postgres refuses a new enum
-- value used in the same transaction that created it, and nothing below writes
-- a session step or an audit row.
--
-- Reverse (manual):
--   DROP TABLE "app_databases";
--   ALTER TABLE "install_sessions" DROP COLUMN "database_plan", DROP COLUMN "database_engine";

CREATE TABLE "app_databases" (
  "id" BIGSERIAL NOT NULL,
  "app_id" BIGINT NOT NULL,
  "kind" VARCHAR(16) NOT NULL,
  "engine" VARCHAR(16) NOT NULL,
  "database_name" VARCHAR(128) NOT NULL,
  "username" VARCHAR(128) NOT NULL,
  "host" VARCHAR(255) NOT NULL,
  "port" INTEGER NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "app_databases_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "app_databases_app_id_key" ON "app_databases"("app_id");

ALTER TABLE "app_databases"
  ADD CONSTRAINT "app_databases_app_id_fkey"
  FOREIGN KEY ("app_id") REFERENCES "apps"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "install_sessions" ADD COLUMN "database_plan" VARCHAR(16);

ALTER TABLE "install_sessions" ADD COLUMN "database_engine" VARCHAR(16);

ALTER TYPE "WizardStep" ADD VALUE IF NOT EXISTS 'database' AFTER 'envs';

ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'app_database_create';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'app_database_migrate';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'app_database_remove';
