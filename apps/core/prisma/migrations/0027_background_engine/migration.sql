-- play-vivo (CAP-pv-run-engine, CAP-pv-heartbeat, RULE-pv-01, RULE-pv-11,
-- RULE-pv-12, AC-pv-08, AC-pv-09, AC-pv-14, AC-pv-45).
--
-- Additive only: three new tables and one new audit value. Nothing existing
-- changes — `cert_jobs` and `pending_ai_revocations` keep their rows and their
-- times; the system tasks only start running through the engine.
--
-- `background_schedules` cascades with the app (a schedule without its app
-- has nothing to call). `background_runs` keeps the history: `app_id` and
-- `schedule_id` go to NULL and `app_slug` / `name` were copied at creation.
-- `dedup_key` is UNIQUE so one occurrence (schedule + UTC minute) never
-- becomes two runs, even with two beats arriving together (RULE-pv-11).
--
-- Reverse (manual):
--   DROP TABLE `background_runs`;
--   DROP TABLE `background_schedules`;
--   DROP TABLE `heartbeat_beats`;
--   (the audit value can stay: no row outside this feature carries it)
CREATE TABLE `background_schedules` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `schedule_key` VARCHAR(160) NOT NULL,
    `app_id` BIGINT NULL,
    `origin` VARCHAR(16) NOT NULL,
    `name` VARCHAR(64) NOT NULL,
    `route` VARCHAR(512) NULL,
    `method` VARCHAR(8) NOT NULL DEFAULT 'POST',
    `cron` VARCHAR(128) NOT NULL,
    `every` VARCHAR(16) NULL,
    `timezone` VARCHAR(64) NOT NULL,
    `timeout_seconds` INTEGER NOT NULL DEFAULT 60,
    `missed_policy` VARCHAR(16) NOT NULL DEFAULT 'catch_up_once',
    `overlap_policy` VARCHAR(16) NOT NULL DEFAULT 'skip',
    `paused` BOOLEAN NOT NULL DEFAULT false,
    `paused_reason` VARCHAR(32) NULL,
    `declared_order` INTEGER NOT NULL DEFAULT 0,
    `last_scheduled_for` DATETIME(3) NULL,
    `next_run_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `background_schedules_schedule_key_key`(`schedule_key`),
    INDEX `background_schedules_app_id_idx`(`app_id`),
    INDEX `background_schedules_paused_next_run_at_idx`(`paused`, `next_run_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `background_runs` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `schedule_id` BIGINT NULL,
    `app_id` BIGINT NULL,
    `app_slug` VARCHAR(64) NULL,
    `origin` VARCHAR(16) NOT NULL,
    `name` VARCHAR(64) NOT NULL,
    `triggered_by` VARCHAR(16) NOT NULL,
    `status` VARCHAR(16) NOT NULL,
    `dedup_key` VARCHAR(160) NULL,
    `scheduled_for` DATETIME(3) NOT NULL,
    `attempt` INTEGER NOT NULL DEFAULT 1,
    `max_attempts` INTEGER NOT NULL DEFAULT 4,
    `timeout_seconds` INTEGER NOT NULL DEFAULT 60,
    `started_at` DATETIME(3) NULL,
    `finished_at` DATETIME(3) NULL,
    `duration_ms` INTEGER NULL,
    `next_attempt_at` DATETIME(3) NULL,
    `failure_reason` VARCHAR(32) NULL,
    `http_status` INTEGER NULL,
    `output` TEXT NULL,
    `output_truncated` BOOLEAN NOT NULL DEFAULT false,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `background_runs_dedup_key_key`(`dedup_key`),
    INDEX `background_runs_status_next_attempt_at_idx`(`status`, `next_attempt_at`),
    INDEX `background_runs_schedule_id_status_idx`(`schedule_id`, `status`),
    INDEX `background_runs_app_id_created_at_idx`(`app_id`, `created_at` DESC),
    INDEX `background_runs_created_at_idx`(`created_at` DESC),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `heartbeat_beats` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `source` VARCHAR(16) NOT NULL,
    `ok` BOOLEAN NOT NULL DEFAULT true,
    `reason` VARCHAR(32) NULL,
    `received_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `response_ms` INTEGER NULL,
    `due` INTEGER NOT NULL DEFAULT 0,
    `recovered` INTEGER NOT NULL DEFAULT 0,
    `skipped` INTEGER NOT NULL DEFAULT 0,
    `installation_state` VARCHAR(16) NULL,

    INDEX `heartbeat_beats_received_at_idx`(`received_at` DESC),
    INDEX `heartbeat_beats_source_received_at_idx`(`source`, `received_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `background_schedules` ADD CONSTRAINT `background_schedules_app_id_fkey` FOREIGN KEY (`app_id`) REFERENCES `apps`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `background_runs` ADD CONSTRAINT `background_runs_schedule_id_fkey` FOREIGN KEY (`schedule_id`) REFERENCES `background_schedules`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `background_runs` ADD CONSTRAINT `background_runs_app_id_fkey` FOREIGN KEY (`app_id`) REFERENCES `apps`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `install_audit_log` MODIFY COLUMN `action` ENUM(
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
  'panel_session_expired',
  'wizard_started',
  'wizard_completed',
  'wizard_cancelled',
  'deploy_triggered',
  'deploy_success',
  'deploy_failed',
  'docker_runtime_enable',
  'docker_runtime_check',
  'paas_project_create',
  'paas_service_create',
  'paas_database_create',
  'paas_database_destructive_action',
  'paas_database_backup',
  'paas_deployment_create',
  'paas_webhook_deploy',
  'panel_2fa_enrolled',
  'panel_2fa_disabled',
  'panel_login_throttled',
  'auth_service_restart',
  'auth_service_recover',
  'auth_binding_created',
  'auth_binding_failed',
  'auth_origin_synced',
  'panel_provisioned',
  'panel_provision_rejected',
  'install_denied_quota',
  'panel_workspace_linked',
  'panel_workspace_link_failed',
  'panel_session_revoked',
  'ai_credential_revoked',
  'ai_credential_revoke_failed',
  'ai_credential_revoke_abandoned',
  'ai_platform_reconnected',
  'app_database_create',
  'app_database_migrate',
  'app_database_remove',
  'background_owner_action'
) NOT NULL;
