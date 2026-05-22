-- CreateTable
CREATE TABLE `installations` (
    `id` BIGINT NOT NULL DEFAULT 1,
    `aioson_play_id` VARCHAR(36) NOT NULL,
    `owner_user_id` VARCHAR(64) NOT NULL,
    `owner_email` VARCHAR(320) NOT NULL,
    `vps_hostname` VARCHAR(255) NOT NULL,
    `version` VARCHAR(32) NOT NULL,
    `installed_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `installations_aioson_play_id_key`(`aioson_play_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `apps` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `slug` VARCHAR(64) NOT NULL,
    `version` VARCHAR(32) NOT NULL,
    `manifest_schema_version` VARCHAR(8) NOT NULL,
    `install_dir` VARCHAR(512) NOT NULL,
    `manifest_snapshot` JSON NOT NULL,
    `status` ENUM('installing', 'running', 'stopped', 'error', 'uninstalling') NOT NULL DEFAULT 'installing',
    `installed_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `last_started_at` DATETIME(3) NULL,
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `apps_slug_key`(`slug`),
    INDEX `apps_status_idx`(`status`),
    INDEX `apps_updated_at_idx`(`updated_at` DESC),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `app_ports` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `app_id` BIGINT NOT NULL,
    `process_name` VARCHAR(64) NOT NULL DEFAULT 'default',
    `port` INTEGER NOT NULL,
    `kind` ENUM('marketplace') NOT NULL DEFAULT 'marketplace',
    `bound_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `app_ports_port_key`(`port`),
    INDEX `app_ports_kind_idx`(`kind`),
    UNIQUE INDEX `app_ports_app_id_process_name_key`(`app_id`, `process_name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `app_runtimes` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `app_id` BIGINT NOT NULL,
    `pm2_process_id` VARCHAR(64) NULL,
    `last_seen` DATETIME(3) NULL,
    `restart_count_60s` INTEGER NOT NULL DEFAULT 0,
    `crash_state` ENUM('ok', 'crash_loop', 'stopped') NOT NULL DEFAULT 'ok',
    `last_crash_error` TEXT NULL,
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `app_runtimes_app_id_key`(`app_id`),
    INDEX `app_runtimes_crash_state_idx`(`crash_state`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `install_audit_log` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `app_id` BIGINT NULL,
    `app_slug` VARCHAR(64) NOT NULL,
    `action` ENUM('install', 'uninstall', 'start', 'stop', 'restart', 'update', 'env_change', 'status_change', 'crash_loop_triggered') NOT NULL,
    `actor_user_id` VARCHAR(64) NOT NULL,
    `result` ENUM('success', 'partial', 'fail') NOT NULL,
    `error_message` TEXT NULL,
    `metadata` JSON NULL,
    `timestamp` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `install_audit_log_app_id_idx`(`app_id`),
    INDEX `install_audit_log_timestamp_idx`(`timestamp` DESC),
    INDEX `install_audit_log_action_timestamp_idx`(`action`, `timestamp` DESC),
    INDEX `install_audit_log_app_slug_timestamp_idx`(`app_slug`, `timestamp` DESC),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `app_ports` ADD CONSTRAINT `app_ports_app_id_fkey` FOREIGN KEY (`app_id`) REFERENCES `apps`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `app_runtimes` ADD CONSTRAINT `app_runtimes_app_id_fkey` FOREIGN KEY (`app_id`) REFERENCES `apps`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `install_audit_log` ADD CONSTRAINT `install_audit_log_app_id_fkey` FOREIGN KEY (`app_id`) REFERENCES `apps`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

