-- banco-do-app (CAP-bda-provision, CAP-bda-wizard-step, RULE-bda-02,
-- AC-bda-01, AC-bda-03, AC-bda-15).
--
-- Additive only: one new table, two nullable columns on `install_sessions`, a
-- new wizard step and three new audit values. Nothing is backfilled — an app
-- without a row in `app_databases` was installed before this feature (or needs
-- no database), and the app page falls back to what the app's `.env` says.
--
-- `app_databases` never holds a password. The Play keeps only what it needs to
-- show the database and to drop what it created: the database and user names.
-- CASCADE on the app: the uninstall drops the database first and the row goes
-- with the app, so nothing is left pointing at a database that no longer exists.
--
-- The `step` enum is rewritten with `database` after `envs`, the order of the
-- schema; MySQL maps the existing rows by name.
--
-- Reverse (manual):
--   DROP TABLE `app_databases`;
--   ALTER TABLE `install_sessions` DROP COLUMN `database_plan`, DROP COLUMN `database_engine`;
--   (the enum values can stay: no row outside this feature carries them)
CREATE TABLE `app_databases` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `app_id` BIGINT NOT NULL,
  `kind` VARCHAR(16) NOT NULL,
  `engine` VARCHAR(16) NOT NULL,
  `database_name` VARCHAR(128) NOT NULL,
  `username` VARCHAR(128) NOT NULL,
  `host` VARCHAR(255) NOT NULL,
  `port` INTEGER NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  UNIQUE INDEX `app_databases_app_id_key` (`app_id`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `app_databases`
  ADD CONSTRAINT `app_databases_app_id_fkey`
  FOREIGN KEY (`app_id`) REFERENCES `apps`(`id`)
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `install_sessions`
  ADD COLUMN `database_plan` VARCHAR(16) NULL,
  ADD COLUMN `database_engine` VARCHAR(16) NULL;

ALTER TABLE `install_sessions` MODIFY COLUMN `step` ENUM(
  'url',
  'envs',
  'database',
  'auth',
  'review',
  'installing',
  'done',
  'cancelled',
  'error'
) NOT NULL DEFAULT 'url';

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
  'app_database_remove'
) NOT NULL;
