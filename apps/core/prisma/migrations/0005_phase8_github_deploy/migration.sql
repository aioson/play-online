-- Phase 8: GitHub Deploy Flow
-- Adds install source tracking, git metadata, deploy history, and SSH key pair.

-- New enum values for AuditAction
ALTER TABLE `install_audit_log` MODIFY COLUMN `action` ENUM(
  'install', 'uninstall', 'start', 'stop', 'restart', 'update',
  'env_change', 'status_change', 'crash_loop_triggered',
  'domain_bind', 'domain_unbind', 'cert_issued', 'cert_failed', 'cert_renewed', 'cert_abandoned',
  'panel_first_run', 'panel_login', 'panel_login_rejected', 'panel_logout', 'panel_session_expired',
  'wizard_started', 'wizard_completed', 'wizard_cancelled',
  'deploy_triggered', 'deploy_success', 'deploy_failed'
) NOT NULL;

-- Add install source + git fields to apps
ALTER TABLE `apps` ADD COLUMN `install_source` ENUM('marketplace', 'github') NOT NULL DEFAULT 'marketplace';
ALTER TABLE `apps` ADD COLUMN `git_repo_url` VARCHAR(512) NULL;
ALTER TABLE `apps` ADD COLUMN `git_branch` VARCHAR(128) NULL DEFAULT 'main';
ALTER TABLE `apps` ADD COLUMN `git_last_commit` VARCHAR(40) NULL;

-- Deploy history
CREATE TABLE `deploy_logs` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `app_id` BIGINT NOT NULL,
    `commit_hash` VARCHAR(40) NOT NULL,
    `commit_msg` VARCHAR(255) NULL,
    `trigger` VARCHAR(16) NOT NULL,
    `status` VARCHAR(16) NOT NULL,
    `started_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `finished_at` DATETIME(3) NULL,
    `error_step` VARCHAR(32) NULL,
    `error_msg` TEXT NULL,
    `duration_ms` INTEGER NULL,

    INDEX `deploy_logs_app_id_started_at_idx`(`app_id`, `started_at` DESC),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `deploy_logs` ADD CONSTRAINT `deploy_logs_app_id_fkey` FOREIGN KEY (`app_id`) REFERENCES `apps`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- SSH key pair (singleton)
CREATE TABLE `ssh_key_pair` (
    `id` BIGINT NOT NULL DEFAULT 1,
    `public_key` TEXT NOT NULL,
    `fingerprint` VARCHAR(64) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
