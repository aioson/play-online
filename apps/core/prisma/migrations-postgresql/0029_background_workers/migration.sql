-- play-vivo (CAP-pv-app-workers, RULE-pv-07, AC-pv-37, AC-pv-38, AC-pv-26) — Postgres.
--
-- Same additive shape as the MySQL twin: one new table, one row per declared
-- worker, cascading with the app.
--
-- Reverse (manual):
--   DROP TABLE "background_workers";
CREATE TABLE "background_workers" (
    "id" BIGSERIAL NOT NULL,
    "app_id" BIGINT NOT NULL,
    "name" VARCHAR(64) NOT NULL,
    "command" VARCHAR(512) NOT NULL,
    "memory" VARCHAR(8) NOT NULL DEFAULT '256M',
    "source" VARCHAR(16) NOT NULL DEFAULT 'workers',
    "declared_order" INTEGER NOT NULL DEFAULT 0,
    "desired_state" VARCHAR(16) NOT NULL DEFAULT 'running',
    "state" VARCHAR(16) NOT NULL DEFAULT 'stopped',
    "state_reason" VARCHAR(32),
    "state_changed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "background_workers_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "background_workers_app_id_name_key" ON "background_workers"("app_id", "name");

ALTER TABLE "background_workers" ADD CONSTRAINT "background_workers_app_id_fkey" FOREIGN KEY ("app_id") REFERENCES "apps"("id") ON DELETE CASCADE ON UPDATE CASCADE;
