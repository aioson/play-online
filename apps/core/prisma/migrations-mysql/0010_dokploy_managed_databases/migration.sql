-- Dokploy-inspired PaaS phase 4: managed database services.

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
  'paas_deployment_create'
) NOT NULL;

CREATE TABLE `database_services` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `service_id` BIGINT NOT NULL,
  `engine` ENUM('postgres', 'mysql', 'mariadb') NOT NULL,
  `database_name` VARCHAR(64) NOT NULL,
  `username` VARCHAR(64) NOT NULL,
  `internal_hostname` VARCHAR(128) NOT NULL,
  `internal_port` INTEGER NOT NULL,
  `volume_name` VARCHAR(128) NOT NULL,
  `container_ref` VARCHAR(128) NULL,
  `public_port` INTEGER NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `database_credentials` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `database_service_id` BIGINT NOT NULL,
  `kind` ENUM('primary') NOT NULL DEFAULT 'primary',
  `secret_name` VARCHAR(64) NOT NULL,
  `secret_encrypted` TEXT NOT NULL,
  `secret_iv` VARCHAR(32) NOT NULL,
  `secret_auth_tag` VARCHAR(32) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `rotated_at` DATETIME(3) NULL,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `service_network_bindings` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `application_service_id` BIGINT NOT NULL,
  `database_service_id` BIGINT NOT NULL,
  `database_record_id` BIGINT NOT NULL,
  `internal_hostname` VARCHAR(128) NOT NULL,
  `env_var_name` VARCHAR(64) NOT NULL DEFAULT 'DATABASE_URL',
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE UNIQUE INDEX `database_services_service_id_key` ON `database_services`(`service_id`);
CREATE INDEX `database_services_engine_idx` ON `database_services`(`engine`);
CREATE INDEX `database_services_internal_hostname_idx` ON `database_services`(`internal_hostname`);

CREATE UNIQUE INDEX `database_credentials_database_service_id_kind_key` ON `database_credentials`(`database_service_id`, `kind`);
CREATE INDEX `database_credentials_database_service_id_idx` ON `database_credentials`(`database_service_id`);

CREATE UNIQUE INDEX `service_network_bindings_app_db_key` ON `service_network_bindings`(`application_service_id`, `database_service_id`);
CREATE INDEX `service_network_bindings_database_service_id_idx` ON `service_network_bindings`(`database_service_id`);
CREATE INDEX `service_network_bindings_database_record_id_idx` ON `service_network_bindings`(`database_record_id`);

ALTER TABLE `database_services`
  ADD CONSTRAINT `database_services_service_id_fkey`
  FOREIGN KEY (`service_id`) REFERENCES `services`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `database_credentials`
  ADD CONSTRAINT `database_credentials_database_service_id_fkey`
  FOREIGN KEY (`database_service_id`) REFERENCES `database_services`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `service_network_bindings`
  ADD CONSTRAINT `service_network_bindings_application_service_id_fkey`
  FOREIGN KEY (`application_service_id`) REFERENCES `services`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `service_network_bindings`
  ADD CONSTRAINT `service_network_bindings_database_service_id_fkey`
  FOREIGN KEY (`database_service_id`) REFERENCES `services`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `service_network_bindings`
  ADD CONSTRAINT `service_network_bindings_database_record_id_fkey`
  FOREIGN KEY (`database_record_id`) REFERENCES `database_services`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
