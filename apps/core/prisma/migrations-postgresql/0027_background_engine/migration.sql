-- play-vivo (CAP-pv-run-engine, CAP-pv-heartbeat, RULE-pv-01, RULE-pv-11,
-- RULE-pv-12, AC-pv-08, AC-pv-09, AC-pv-14, AC-pv-45) — Postgres.
--
-- Same additive shape as the MySQL twin: three new tables and one new audit
-- value. `background_schedules` cascades with the app; `background_runs`
-- keeps the history with `app_id` / `schedule_id` set to NULL; `dedup_key`
-- is UNIQUE so one occurrence never becomes two runs (RULE-pv-11).
--
-- `ALTER TYPE ... ADD VALUE` on its own statement, as `0026_app_databases`
-- already does: nothing below writes an audit row.
--
-- Reverse (manual):
--   DROP TABLE "background_runs";
--   DROP TABLE "background_schedules";
--   DROP TABLE "heartbeat_beats";

CREATE TABLE "background_schedules" (
    "id" BIGSERIAL NOT NULL,
    "schedule_key" VARCHAR(160) NOT NULL,
    "app_id" BIGINT,
    "origin" VARCHAR(16) NOT NULL,
    "name" VARCHAR(64) NOT NULL,
    "route" VARCHAR(512),
    "method" VARCHAR(8) NOT NULL DEFAULT 'POST',
    "cron" VARCHAR(128) NOT NULL,
    "every" VARCHAR(16),
    "timezone" VARCHAR(64) NOT NULL,
    "timeout_seconds" INTEGER NOT NULL DEFAULT 60,
    "missed_policy" VARCHAR(16) NOT NULL DEFAULT 'catch_up_once',
    "overlap_policy" VARCHAR(16) NOT NULL DEFAULT 'skip',
    "paused" BOOLEAN NOT NULL DEFAULT false,
    "paused_reason" VARCHAR(32),
    "declared_order" INTEGER NOT NULL DEFAULT 0,
    "last_scheduled_for" TIMESTAMP(3),
    "next_run_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "background_schedules_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "background_schedules_schedule_key_key" ON "background_schedules"("schedule_key");
CREATE INDEX "background_schedules_app_id_idx" ON "background_schedules"("app_id");
CREATE INDEX "background_schedules_paused_next_run_at_idx" ON "background_schedules"("paused", "next_run_at");

CREATE TABLE "background_runs" (
    "id" BIGSERIAL NOT NULL,
    "schedule_id" BIGINT,
    "app_id" BIGINT,
    "app_slug" VARCHAR(64),
    "origin" VARCHAR(16) NOT NULL,
    "name" VARCHAR(64) NOT NULL,
    "triggered_by" VARCHAR(16) NOT NULL,
    "status" VARCHAR(16) NOT NULL,
    "dedup_key" VARCHAR(160),
    "scheduled_for" TIMESTAMP(3) NOT NULL,
    "attempt" INTEGER NOT NULL DEFAULT 1,
    "max_attempts" INTEGER NOT NULL DEFAULT 4,
    "timeout_seconds" INTEGER NOT NULL DEFAULT 60,
    "started_at" TIMESTAMP(3),
    "finished_at" TIMESTAMP(3),
    "duration_ms" INTEGER,
    "next_attempt_at" TIMESTAMP(3),
    "failure_reason" VARCHAR(32),
    "http_status" INTEGER,
    "output" TEXT,
    "output_truncated" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "background_runs_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "background_runs_dedup_key_key" ON "background_runs"("dedup_key");
CREATE INDEX "background_runs_status_next_attempt_at_idx" ON "background_runs"("status", "next_attempt_at");
CREATE INDEX "background_runs_schedule_id_status_idx" ON "background_runs"("schedule_id", "status");
CREATE INDEX "background_runs_app_id_created_at_idx" ON "background_runs"("app_id", "created_at" DESC);
CREATE INDEX "background_runs_created_at_idx" ON "background_runs"("created_at" DESC);

CREATE TABLE "heartbeat_beats" (
    "id" BIGSERIAL NOT NULL,
    "source" VARCHAR(16) NOT NULL,
    "ok" BOOLEAN NOT NULL DEFAULT true,
    "reason" VARCHAR(32),
    "received_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "response_ms" INTEGER,
    "due" INTEGER NOT NULL DEFAULT 0,
    "recovered" INTEGER NOT NULL DEFAULT 0,
    "skipped" INTEGER NOT NULL DEFAULT 0,
    "installation_state" VARCHAR(16),

    CONSTRAINT "heartbeat_beats_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "heartbeat_beats_received_at_idx" ON "heartbeat_beats"("received_at" DESC);
CREATE INDEX "heartbeat_beats_source_received_at_idx" ON "heartbeat_beats"("source", "received_at");

ALTER TABLE "background_schedules" ADD CONSTRAINT "background_schedules_app_id_fkey" FOREIGN KEY ("app_id") REFERENCES "apps"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "background_runs" ADD CONSTRAINT "background_runs_schedule_id_fkey" FOREIGN KEY ("schedule_id") REFERENCES "background_schedules"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "background_runs" ADD CONSTRAINT "background_runs_app_id_fkey" FOREIGN KEY ("app_id") REFERENCES "apps"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'background_owner_action';
