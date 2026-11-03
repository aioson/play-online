-- gateway-ia-central Phase 2 (CAP-gic-revocation, CAP-gic-owner-state,
-- RULE-gic-09, AC-gic-16, AC-gic-23, AC-gic-24).
--
-- Additive only: one new table, two nullable columns and four new values on
-- the audit enum. Nothing is backfilled — an app with `ai_platform_state NULL`
-- is an app installed before this feature, and the card reads it as "Sem
-- credencial" until the owner reconnects.
--
-- `pending_ai_revocations` is the promise RULE-gic-09 makes when the gateway is
-- down at uninstall time: the uninstall finishes, and the credential is kept
-- (encrypted with the core's own secret) so a worker can keep revoking it for
-- up to 24 hours. It is the only place the core keeps a credential outside an
-- app's `.env`, and only until the gateway confirms.
--
-- Reverse (manual):
--   DROP TABLE `pending_ai_revocations`;
--   ALTER TABLE `apps` DROP COLUMN `ai_platform_state`;
--   ALTER TABLE `install_sessions` DROP COLUMN `ai_platform_state`;
--   (the enum values can stay: no row outside this feature carries them)
CREATE TABLE `pending_ai_revocations` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `app_slug` VARCHAR(64) NOT NULL,
  `gateway_url` VARCHAR(512) NOT NULL,
  `credential_encrypted` TEXT NOT NULL,
  `credential_iv` VARCHAR(32) NOT NULL,
  `credential_auth_tag` VARCHAR(32) NOT NULL,
  `attempts` INTEGER NOT NULL DEFAULT 0,
  `first_failed_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `next_attempt_at` DATETIME(3) NOT NULL,
  `last_error` TEXT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  INDEX `pending_ai_revocations_next_attempt_at_idx` (`next_attempt_at`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `apps` ADD COLUMN `ai_platform_state` VARCHAR(32) NULL;

ALTER TABLE `install_sessions` ADD COLUMN `ai_platform_state` VARCHAR(32) NULL;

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
  'ai_platform_reconnected'
) NOT NULL;
