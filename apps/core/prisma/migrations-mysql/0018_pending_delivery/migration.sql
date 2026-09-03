-- project-deploy-channel Phase 2 (CAP-pdc-push-signal, AC-pdc-03, AC-pdc-04).
--
-- The work the dev delivered and the owner has not published yet. `deploy_logs`
-- is a post-fact record and `webhook_events` is a receipt; neither one answers
-- "what is waiting to go out".
--
-- Rows accumulate: a new delivery never replaces nor discards one still
-- unpublished (RULE-pdc-02). Publishing in production is the only act that
-- consumes them, and it consumes at the outcome, never at the trigger
-- (RULE-pdc-01) — which is why consumption stamps `published_at` instead of
-- deleting the row. Pending means `published_at IS NULL`.
--
-- The UNIQUE on (`app_id`, `delivery_id`) is the same deduplication
-- `webhook_events` already applies to (`webhook_endpoint_id`, `delivery_id`):
-- the repeated delivery is refused by the database, not by a comparison in
-- memory (AC-pdc-04).

CREATE TABLE `pending_deliveries` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `app_id` BIGINT NOT NULL,
  `delivery_id` VARCHAR(128) NOT NULL,
  `commit_hash` VARCHAR(40) NOT NULL,
  `commit_msg` VARCHAR(255) NULL,
  `commit_author` VARCHAR(190) NOT NULL,
  `branch` VARCHAR(128) NOT NULL,
  `requires_migrate` BOOLEAN NOT NULL DEFAULT false,
  `artifact_url` VARCHAR(512) NULL,
  `artifact_sha256` VARCHAR(64) NULL,
  `received_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `published_at` DATETIME(3) NULL,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE UNIQUE INDEX `pending_deliveries_app_id_delivery_id_key` ON `pending_deliveries`(`app_id`, `delivery_id`);
CREATE INDEX `pending_deliveries_app_id_received_at_idx` ON `pending_deliveries`(`app_id`, `received_at`);
CREATE INDEX `pending_deliveries_app_id_published_at_idx` ON `pending_deliveries`(`app_id`, `published_at`);

-- CASCADE, not SET NULL: the pendency has no meaning without the app.
-- Uninstalling takes whatever was waiting for publication with it; the trail of
-- what happened stays in the audit log, which keeps the row with `app_id = NULL`.
ALTER TABLE `pending_deliveries`
  ADD CONSTRAINT `pending_deliveries_app_id_fkey`
  FOREIGN KEY (`app_id`) REFERENCES `apps`(`id`)
  ON DELETE CASCADE ON UPDATE CASCADE;
