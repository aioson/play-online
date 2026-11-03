-- bancos-gerenciados Phase 1 (CAP-bgr-bancada-sql, RULE-bgr-07, RULE-bgr-26,
-- AC-bgr-11, AC-bgr-38, AC-bgr-46).
--
-- Additive only: the 22 audit values of the whole feature (F15) and one new
-- table. Every value lands here, in the first migration, so the audit trail of
-- each later phase never waits for an enum rewrite.
--
-- `workbench_credentials` keeps the workbench's own user of a database that
-- has no user limited to it (the `app_<slug>` of the Repository channel,
-- created with the Play's credential): the workbench never connects with the
-- Play's or the administrator's credential (RULE-bgr-26). The password is
-- AES-256-GCM under the core's secret, like `database_credentials`. No FK:
-- the row names a server and a database, and goes with the database.
--
-- Reverse (manual):
--   DROP TABLE `workbench_credentials`;
--   (the enum values can stay: no row outside this feature carries them)
CREATE TABLE `workbench_credentials` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `server_key` VARCHAR(64) NOT NULL,
  `database_name` VARCHAR(128) NOT NULL,
  `username` VARCHAR(64) NOT NULL,
  `secret_encrypted` TEXT NOT NULL,
  `secret_iv` VARCHAR(32) NOT NULL,
  `secret_auth_tag` VARCHAR(32) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  UNIQUE INDEX `workbench_credentials_server_key_database_name_key`(`server_key`, `database_name`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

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
  'background_owner_action',
  'db_write_unlock',
  'db_workbench_write',
  'db_workbench_ddl',
  'db_workbench_cells_apply',
  'db_export',
  'db_dump_create',
  'db_database_create',
  'db_database_drop',
  'db_user_create',
  'db_user_change',
  'db_user_drop',
  'redis_ttl_change',
  'redis_key_delete',
  'redis_console_write',
  'redis_flush',
  'db_server_install',
  'db_server_restart',
  'db_server_uninstall',
  'db_server_password_change',
  'db_server_maxmemory_change',
  'app_redis_create',
  'app_redis_remove'
) NOT NULL;
