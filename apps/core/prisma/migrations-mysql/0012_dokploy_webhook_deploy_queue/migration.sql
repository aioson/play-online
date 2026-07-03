-- Dokploy-inspired PaaS phase 6: webhook deploy queue safety.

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
  'paas_deployment_create',
  'paas_webhook_deploy'
) NOT NULL;

CREATE TABLE `webhook_endpoints` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `service_id` BIGINT NOT NULL,
  `secret_encrypted` TEXT NOT NULL,
  `secret_iv` VARCHAR(32) NOT NULL,
  `secret_auth_tag` VARCHAR(32) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `rotated_at` DATETIME(3) NULL,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `webhook_events` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `webhook_endpoint_id` BIGINT NOT NULL,
  `service_id` BIGINT NOT NULL,
  `delivery_id` VARCHAR(128) NOT NULL,
  `status` ENUM('accepted', 'rejected', 'queued') NOT NULL,
  `error_message` TEXT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE UNIQUE INDEX `webhook_endpoints_service_id_key` ON `webhook_endpoints`(`service_id`);
CREATE UNIQUE INDEX `webhook_events_webhook_endpoint_id_delivery_id_key` ON `webhook_events`(`webhook_endpoint_id`, `delivery_id`);
CREATE INDEX `webhook_events_service_id_created_at_idx` ON `webhook_events`(`service_id`, `created_at`);

ALTER TABLE `webhook_endpoints`
  ADD CONSTRAINT `webhook_endpoints_service_id_fkey`
  FOREIGN KEY (`service_id`) REFERENCES `services`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `webhook_events`
  ADD CONSTRAINT `webhook_events_webhook_endpoint_id_fkey`
  FOREIGN KEY (`webhook_endpoint_id`) REFERENCES `webhook_endpoints`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
