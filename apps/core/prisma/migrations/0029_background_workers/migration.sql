-- play-vivo (CAP-pv-app-workers, RULE-pv-07, AC-pv-37, AC-pv-38, AC-pv-26).
--
-- Additive only: one new table. Each row is a worker the app's manifest
-- declares (`workers`, or `runtime.worker` of a 2.0 manifest). It goes with
-- the app (Cascade); `desired_state` keeps the owner's "keep stopped" across
-- updates and `state` / `state_reason` record what the supervisor saw
-- (`crash_loop` after 5 restarts in 60 s).
--
-- Reverse (manual):
--   DROP TABLE `background_workers`;
CREATE TABLE `background_workers` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `app_id` BIGINT NOT NULL,
    `name` VARCHAR(64) NOT NULL,
    `command` VARCHAR(512) NOT NULL,
    `memory` VARCHAR(8) NOT NULL DEFAULT '256M',
    `source` VARCHAR(16) NOT NULL DEFAULT 'workers',
    `declared_order` INTEGER NOT NULL DEFAULT 0,
    `desired_state` VARCHAR(16) NOT NULL DEFAULT 'running',
    `state` VARCHAR(16) NOT NULL DEFAULT 'stopped',
    `state_reason` VARCHAR(32) NULL,
    `state_changed_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `background_workers_app_id_name_key`(`app_id`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `background_workers` ADD CONSTRAINT `background_workers_app_id_fkey` FOREIGN KEY (`app_id`) REFERENCES `apps`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
