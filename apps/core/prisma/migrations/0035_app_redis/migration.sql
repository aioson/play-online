-- bancos-gerenciados Phase 6 (CAP-bgr-redis-app, RULE-bgr-13, BR-bgr-08,
-- BR-bgr-22, AC-bgr-30, AC-bgr-31, AC-bgr-45).
--
-- Additive only: one new table and one nullable column.
--
-- `app_redis` is the app's Redis: `managed` — a user named after the slug on
-- the two Redis servers the Play installed (cache and queue), reaching only
-- `{slug}:*`; `external` — the URL the owner gave on an install form that
-- installs no servers (the host only is kept, never the URL). One per app,
-- removed with it (CASCADE). No password is ever stored here: it lives in the
-- app's `.env` alone.
--
-- `install_sessions.redis_plan` is the plan `prepare` decided for the wizard
-- (`managed`, `install`, `external`), NULL for a build without Redis.
--
-- Reverse (manual):
--   DROP TABLE `app_redis`;
--   ALTER TABLE `install_sessions` DROP COLUMN `redis_plan`;
CREATE TABLE `app_redis` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `app_id` BIGINT NOT NULL,
  `kind` VARCHAR(16) NOT NULL,
  `prefix` VARCHAR(80) NOT NULL,
  `username` VARCHAR(64) NOT NULL,
  `host` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  UNIQUE INDEX `app_redis_app_id_key` (`app_id`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `app_redis`
  ADD CONSTRAINT `app_redis_app_id_fkey`
  FOREIGN KEY (`app_id`) REFERENCES `apps`(`id`)
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `install_sessions` ADD COLUMN `redis_plan` VARCHAR(16) NULL;
