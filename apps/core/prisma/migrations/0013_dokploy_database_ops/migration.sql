-- Dokploy-inspired PaaS phase 7: destructive database safety and manual backups.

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
  'paas_webhook_deploy'
) NOT NULL;

CREATE TABLE `backup_jobs` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `database_service_id` BIGINT NOT NULL,
  `status` ENUM('running', 'succeeded', 'failed') NOT NULL DEFAULT 'running',
  `artifact_path` VARCHAR(512) NULL,
  `error_message` TEXT NULL,
  `started_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `finished_at` DATETIME(3) NULL,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE INDEX `backup_jobs_database_service_id_started_at_idx` ON `backup_jobs`(`database_service_id`, `started_at`);
CREATE INDEX `backup_jobs_status_idx` ON `backup_jobs`(`status`);

ALTER TABLE `backup_jobs`
  ADD CONSTRAINT `backup_jobs_database_service_id_fkey`
  FOREIGN KEY (`database_service_id`) REFERENCES `database_services`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
