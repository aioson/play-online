-- Phase 4 (install-wizard): install_sessions + install_session_logs + AuditAction +3 values.
-- Written by hand following the pattern of 0001_init, 0002_phase2_caddy, 0003_phase3_panel.

-- 1. Expand AuditAction enum with wizard_* values.
ALTER TABLE `install_audit_log`
  MODIFY COLUMN `action` ENUM(
    'install','uninstall','start','stop','restart','update',
    'env_change','status_change','crash_loop_triggered',
    'domain_bind','domain_unbind',
    'cert_issued','cert_failed','cert_renewed','cert_abandoned',
    'panel_first_run','panel_login','panel_login_rejected','panel_logout','panel_session_expired',
    'wizard_started','wizard_completed','wizard_cancelled'
  ) NOT NULL;

-- 2. Create install_sessions table.
CREATE TABLE `install_sessions` (
  `id`                      BIGINT       NOT NULL AUTO_INCREMENT,
  `session_id`              VARCHAR(64)  NOT NULL,
  `app_slug`                VARCHAR(64)  NOT NULL,
  `manifest_version`        VARCHAR(32)  NOT NULL,
  `step`                    ENUM('url','envs','auth','review','installing','done','cancelled','error') NOT NULL DEFAULT 'url',
  `hostname`                VARCHAR(253) NULL,
  `dns_status`              VARCHAR(16)  NULL,
  `form_data_encrypted`     TEXT         NULL,
  `form_data_iv`            VARCHAR(32)  NULL,
  `form_data_auth_tag`      VARCHAR(32)  NULL,
  `requires_auth_embedded`  BOOLEAN      NOT NULL DEFAULT false,
  `resource_estimate`       JSON         NULL,
  `owner_user_id`           VARCHAR(64)  NOT NULL,
  `tarball_path`            VARCHAR(512) NULL,
  `tarball_checksum`        VARCHAR(128) NULL,
  `error_message`           TEXT         NULL,
  `error_step`              VARCHAR(32)  NULL,
  `app_id`                  BIGINT       NULL,
  `started_at`              DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `completed_at`            DATETIME(3)  NULL,
  `updated_at`              DATETIME(3)  NOT NULL,

  PRIMARY KEY (`id`),
  UNIQUE INDEX `install_sessions_session_id_key` (`session_id`),
  INDEX `install_sessions_owner_user_id_idx` (`owner_user_id`),
  INDEX `install_sessions_app_slug_step_idx` (`app_slug`, `step`),
  INDEX `install_sessions_step_idx` (`step`),
  INDEX `install_sessions_app_id_idx` (`app_id`),

  CONSTRAINT `install_sessions_app_id_fkey`
    FOREIGN KEY (`app_id`) REFERENCES `apps` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- 3. Create install_session_logs table.
CREATE TABLE `install_session_logs` (
  `id`         BIGINT       NOT NULL AUTO_INCREMENT,
  `session_id` VARCHAR(64)  NOT NULL,
  `seq`        INT          NOT NULL,
  `step`       VARCHAR(32)  NOT NULL,
  `status`     ENUM('progress','done','error','warning') NOT NULL,
  `message`    TEXT         NOT NULL,
  `emitted_at` DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  PRIMARY KEY (`id`),
  INDEX `install_session_logs_session_id_seq_idx` (`session_id`, `seq`),

  CONSTRAINT `install_session_logs_session_id_fkey`
    FOREIGN KEY (`session_id`) REFERENCES `install_sessions` (`session_id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
