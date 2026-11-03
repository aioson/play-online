-- play-vivo (CAP-pv-app-queues, RULE-pv-13, AC-pv-33, AC-pv-35, AC-pv-26) — Postgres.
--
-- Same additive shape as the MySQL twin: one row per declared queue and one
-- row per published item, both cascading with the app (items also with their
-- queue).
--
-- Reverse (manual):
--   DROP TABLE "background_queue_items";
--   DROP TABLE "background_queues";
CREATE TABLE "background_queues" (
    "id" BIGSERIAL NOT NULL,
    "app_id" BIGINT NOT NULL,
    "name" VARCHAR(64) NOT NULL,
    "consumer_kind" VARCHAR(8) NOT NULL,
    "consumer_target" VARCHAR(512) NOT NULL,
    "declared_order" INTEGER NOT NULL DEFAULT 0,
    "paused" BOOLEAN NOT NULL DEFAULT false,
    "paused_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "background_queues_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "background_queue_items" (
    "id" BIGSERIAL NOT NULL,
    "queue_id" BIGINT NOT NULL,
    "app_id" BIGINT NOT NULL,
    "payload" TEXT NOT NULL,
    "status" VARCHAR(16) NOT NULL DEFAULT 'waiting',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "next_attempt_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lease_token" VARCHAR(64),
    "lease_expires_at" TIMESTAMP(3),
    "last_error" VARCHAR(1024),
    "failed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "background_queue_items_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "background_queues_app_id_name_key" ON "background_queues"("app_id", "name");

CREATE INDEX "background_queue_items_queue_id_status_next_attempt_at_idx" ON "background_queue_items"("queue_id", "status", "next_attempt_at");

CREATE INDEX "background_queue_items_app_id_idx" ON "background_queue_items"("app_id");

CREATE INDEX "background_queue_items_status_lease_expires_at_idx" ON "background_queue_items"("status", "lease_expires_at");

ALTER TABLE "background_queues" ADD CONSTRAINT "background_queues_app_id_fkey" FOREIGN KEY ("app_id") REFERENCES "apps"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "background_queue_items" ADD CONSTRAINT "background_queue_items_queue_id_fkey" FOREIGN KEY ("queue_id") REFERENCES "background_queues"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "background_queue_items" ADD CONSTRAINT "background_queue_items_app_id_fkey" FOREIGN KEY ("app_id") REFERENCES "apps"("id") ON DELETE CASCADE ON UPDATE CASCADE;
