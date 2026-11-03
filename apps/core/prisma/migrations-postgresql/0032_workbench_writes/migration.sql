-- bancos-gerenciados Phase 2 (CAP-bgr-modo-protegido, CAP-bgr-consultas-salvas,
-- RULE-bgr-04, AC-bgr-08, AC-bgr-13) — Postgres.
--
-- Same additive shape as the MySQL twin: `workbench_write_grants` (the write
-- seal of one session on one target, 10 minutes, the session as a sha256) and
-- `saved_queries` (the workbench library, `name_key` UNIQUE and lowercased).
--
-- Reverse (manual):
--   DROP TABLE "saved_queries";
--   DROP TABLE "workbench_write_grants";

CREATE TABLE "workbench_write_grants" (
  "id" BIGSERIAL NOT NULL,
  "session_hash" CHAR(64) NOT NULL,
  "target_kind" VARCHAR(16) NOT NULL,
  "target_key" VARCHAR(160) NOT NULL,
  "actor_user_id" VARCHAR(128) NOT NULL,
  "granted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "revoked_at" TIMESTAMP(3),
  CONSTRAINT "workbench_write_grants_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "workbench_write_grants_session_hash_target_kind_target_key_idx" ON "workbench_write_grants"("session_hash", "target_kind", "target_key");

CREATE INDEX "workbench_write_grants_expires_at_idx" ON "workbench_write_grants"("expires_at");

CREATE TABLE "saved_queries" (
  "id" BIGSERIAL NOT NULL,
  "name" VARCHAR(60) NOT NULL,
  "name_key" VARCHAR(60) NOT NULL,
  "database_key" VARCHAR(96) NOT NULL,
  "sql_text" TEXT NOT NULL,
  "created_by" VARCHAR(128) NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "saved_queries_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "saved_queries_name_key_key" ON "saved_queries"("name_key");
