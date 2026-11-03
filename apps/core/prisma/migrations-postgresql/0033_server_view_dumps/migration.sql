-- bancos-gerenciados Phase 3 (CAP-bgr-visao-servidor, CAP-bgr-dump,
-- RULE-bgr-08, RULE-bgr-19, AC-bgr-15, AC-bgr-17, AC-bgr-18) — Postgres.
--
-- Same additive shape as the MySQL twin: `standalone_databases` (databases
-- the server view created with no app, UNIQUE per server and name) and
-- `database_dumps` (each dump under `<root>/dumps`, kept 7 days).
--
-- Reverse (manual):
--   DROP TABLE "database_dumps";
--   DROP TABLE "standalone_databases";

CREATE TABLE "standalone_databases" (
  "id" BIGSERIAL NOT NULL,
  "server_key" VARCHAR(64) NOT NULL,
  "name" VARCHAR(64) NOT NULL,
  "created_by" VARCHAR(128) NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "standalone_databases_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "standalone_databases_server_key_name_key" ON "standalone_databases"("server_key", "name");

CREATE TABLE "database_dumps" (
  "id" BIGSERIAL NOT NULL,
  "server_key" VARCHAR(64) NOT NULL,
  "target_kind" VARCHAR(16) NOT NULL,
  "target" VARCHAR(128) NOT NULL,
  "app_slug" VARCHAR(64),
  "reason" VARCHAR(24) NOT NULL,
  "file_name" VARCHAR(255) NOT NULL,
  "size_bytes" BIGINT NOT NULL,
  "created_by" VARCHAR(128) NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "removed_at" TIMESTAMP(3),
  CONSTRAINT "database_dumps_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "database_dumps_created_at_idx" ON "database_dumps"("created_at");
