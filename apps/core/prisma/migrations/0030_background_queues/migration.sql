-- play-vivo (CAP-pv-app-queues, RULE-pv-13, AC-pv-33, AC-pv-35, AC-pv-26).
--
-- Additive only: two new tables. `background_queues` holds one row per queue
-- the app's manifest declares, with its consumer (`route` + path or `worker`
-- + name) and the owner's pause. `background_queue_items` holds what the app
-- published: `waiting`, `leased` until `lease_expires_at`, or `dead` after 3
-- retries; an acknowledged item is deleted. Both go with the app (Cascade);
-- items also go with their queue.
--
-- Reverse (manual):
--   DROP TABLE `background_queue_items`;
--   DROP TABLE `background_queues`;
CREATE TABLE `background_queues` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `app_id` BIGINT NOT NULL,
    `name` VARCHAR(64) NOT NULL,
    `consumer_kind` VARCHAR(8) NOT NULL,
    `consumer_target` VARCHAR(512) NOT NULL,
    `declared_order` INTEGER NOT NULL DEFAULT 0,
    `paused` BOOLEAN NOT NULL DEFAULT false,
    `paused_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `background_queues_app_id_name_key`(`app_id`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `background_queue_items` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `queue_id` BIGINT NOT NULL,
    `app_id` BIGINT NOT NULL,
    `payload` MEDIUMTEXT NOT NULL,
    `status` VARCHAR(16) NOT NULL DEFAULT 'waiting',
    `attempts` INTEGER NOT NULL DEFAULT 0,
    `next_attempt_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `lease_token` VARCHAR(64) NULL,
    `lease_expires_at` DATETIME(3) NULL,
    `last_error` VARCHAR(1024) NULL,
    `failed_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `background_queue_items_queue_id_status_next_attempt_at_idx`(`queue_id`, `status`, `next_attempt_at`),
    INDEX `background_queue_items_app_id_idx`(`app_id`),
    INDEX `background_queue_items_status_lease_expires_at_idx`(`status`, `lease_expires_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `background_queues` ADD CONSTRAINT `background_queues_app_id_fkey` FOREIGN KEY (`app_id`) REFERENCES `apps`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `background_queue_items` ADD CONSTRAINT `background_queue_items_queue_id_fkey` FOREIGN KEY (`queue_id`) REFERENCES `background_queues`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `background_queue_items` ADD CONSTRAINT `background_queue_items_app_id_fkey` FOREIGN KEY (`app_id`) REFERENCES `apps`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
