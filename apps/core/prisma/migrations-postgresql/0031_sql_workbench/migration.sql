-- bancos-gerenciados Phase 1 (CAP-bgr-bancada-sql, RULE-bgr-07, RULE-bgr-26,
-- AC-bgr-11, AC-bgr-38, AC-bgr-46) — Postgres.
--
-- Same additive shape as the MySQL twin: the 22 audit values of the feature
-- and `workbench_credentials`. `ALTER TYPE ... ADD VALUE` on its own
-- statements, as `0026_app_databases` and `0027_background_engine` do:
-- nothing below writes an audit row.
--
-- Reverse (manual):
--   DROP TABLE "workbench_credentials";

CREATE TABLE "workbench_credentials" (
  "id" BIGSERIAL NOT NULL,
  "server_key" VARCHAR(64) NOT NULL,
  "database_name" VARCHAR(128) NOT NULL,
  "username" VARCHAR(64) NOT NULL,
  "secret_encrypted" TEXT NOT NULL,
  "secret_iv" VARCHAR(32) NOT NULL,
  "secret_auth_tag" VARCHAR(32) NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "workbench_credentials_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "workbench_credentials_server_key_database_name_key" ON "workbench_credentials"("server_key", "database_name");

ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'db_write_unlock';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'db_workbench_write';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'db_workbench_ddl';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'db_workbench_cells_apply';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'db_export';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'db_dump_create';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'db_database_create';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'db_database_drop';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'db_user_create';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'db_user_change';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'db_user_drop';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'redis_ttl_change';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'redis_key_delete';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'redis_console_write';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'redis_flush';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'db_server_install';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'db_server_restart';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'db_server_uninstall';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'db_server_password_change';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'db_server_maxmemory_change';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'app_redis_create';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'app_redis_remove';
