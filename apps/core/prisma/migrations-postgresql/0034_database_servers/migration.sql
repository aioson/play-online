-- bancos-gerenciados Phase 4 (CAP-bgr-servidores, RULE-bgr-10, RULE-bgr-12,
-- RULE-bgr-23) — Postgres.
--
-- Same additive shape as the MySQL twin: `database_servers` (the servers the
-- panel knows, the admin credential encrypted) and `database_server_jobs` (one
-- helper operation per row, `active_key` UNIQUE while it runs).
--
-- Reverse (manual):
--   DROP TABLE "database_server_jobs";
--   DROP TABLE "database_servers";

CREATE TABLE "database_servers" (
  "id" BIGSERIAL NOT NULL,
  "server_key" VARCHAR(32) NOT NULL,
  "engine" VARCHAR(16) NOT NULL,
  "package_name" VARCHAR(64),
  "state" VARCHAR(16) NOT NULL,
  "version" VARCHAR(64),
  "port" INTEGER NOT NULL,
  "unit" VARCHAR(96),
  "data_dir" VARCHAR(255),
  "admin_user" VARCHAR(64),
  "admin_secret_encrypted" TEXT,
  "admin_secret_iv" VARCHAR(32),
  "admin_secret_auth_tag" VARCHAR(32),
  "maxmemory_mb" INTEGER,
  "installed_at" TIMESTAMP(3),
  "removed_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "database_servers_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "database_servers_server_key_key" ON "database_servers"("server_key");

CREATE TABLE "database_server_jobs" (
  "id" BIGSERIAL NOT NULL,
  "server_key" VARCHAR(32) NOT NULL,
  "operation" VARCHAR(16) NOT NULL,
  "state" VARCHAR(16) NOT NULL,
  "step" VARCHAR(16),
  "detail" VARCHAR(512),
  "error_class" VARCHAR(64),
  "active_key" VARCHAR(32),
  "helper_run" VARCHAR(64),
  "requested_by" VARCHAR(128) NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  "finished_at" TIMESTAMP(3),
  CONSTRAINT "database_server_jobs_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "database_server_jobs_active_key_key" ON "database_server_jobs"("active_key");

CREATE INDEX "database_server_jobs_server_key_created_at_idx" ON "database_server_jobs"("server_key", "created_at");
