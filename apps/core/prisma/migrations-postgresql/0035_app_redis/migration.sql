-- bancos-gerenciados Phase 6 (CAP-bgr-redis-app, RULE-bgr-13) — Postgres.
--
-- Same additive shape as the MySQL twin: `app_redis` (the app's Redis user and
-- prefix, or the host of an external Redis; CASCADE with the app; no password)
-- and the nullable `install_sessions.redis_plan`.
--
-- Reverse (manual):
--   DROP TABLE "app_redis";
--   ALTER TABLE "install_sessions" DROP COLUMN "redis_plan";
CREATE TABLE "app_redis" (
  "id" BIGSERIAL NOT NULL,
  "app_id" BIGINT NOT NULL,
  "kind" VARCHAR(16) NOT NULL,
  "prefix" VARCHAR(80) NOT NULL,
  "username" VARCHAR(64) NOT NULL,
  "host" VARCHAR(255),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "app_redis_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "app_redis_app_id_key" ON "app_redis"("app_id");

ALTER TABLE "app_redis"
  ADD CONSTRAINT "app_redis_app_id_fkey"
  FOREIGN KEY ("app_id") REFERENCES "apps"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "install_sessions" ADD COLUMN "redis_plan" VARCHAR(16);
