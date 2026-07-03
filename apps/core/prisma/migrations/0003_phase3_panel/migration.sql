-- Phase 3 (panel-ui-core) — slice 28.
-- Adds OwnerSession table + extends AuditAction enum by 5 panel_* values.
-- Cross-DB pair: prisma/migrations-postgresql/0003_phase3_panel/migration.sql.

-- AlterEnum: extend AuditAction with 5 Phase 3 actions.
-- MariaDB rewrites the column via MODIFY with the full value list.
ALTER TABLE `install_audit_log`
  MODIFY COLUMN `action` ENUM(
    'install',
    'uninstall',
    'start',
    'stop',
    'restart',
    'update',
    'env_change',
    'status_change',
    'crash_loop_triggered',
    'domain_bind',
    'domain_unbind',
    'cert_issued',
    'cert_failed',
    'cert_renewed',
    'cert_abandoned',
    'panel_first_run',
    'panel_login',
    'panel_login_rejected',
    'panel_logout',
    'panel_session_expired'
  ) NOT NULL;

-- CreateTable
CREATE TABLE `owner_sessions` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `session_id` VARCHAR(64) NOT NULL,
    `owner_user_id` VARCHAR(64) NOT NULL,
    `bearer_encrypted` TEXT NOT NULL,
    `bearer_iv` VARCHAR(32) NOT NULL,
    `bearer_auth_tag` VARCHAR(32) NOT NULL,
    `expires_at` DATETIME(3) NOT NULL,
    `last_seen` DATETIME(3) NULL,
    `revoked_at` DATETIME(3) NULL,
    `user_agent` VARCHAR(255) NULL,
    `ip_address` VARCHAR(45) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `owner_sessions_session_id_key`(`session_id`),
    INDEX `owner_sessions_owner_user_id_idx`(`owner_user_id`),
    INDEX `owner_sessions_expires_at_idx`(`expires_at`),
    INDEX `owner_sessions_revoked_at_idx`(`revoked_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
