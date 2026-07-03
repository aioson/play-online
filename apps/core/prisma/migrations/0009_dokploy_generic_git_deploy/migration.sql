-- Dokploy-inspired PaaS phase 3: generic Git deploy persistence.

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
  'paas_deployment_create'
) NOT NULL;

CREATE TABLE `git_repository_sources` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `service_id` BIGINT NOT NULL,
  `source_kind` ENUM('aioson_marketplace', 'github', 'generic_git', 'dockerfile', 'internal') NOT NULL,
  `repository_url` VARCHAR(512) NOT NULL,
  `repository_owner` VARCHAR(120) NULL,
  `repository_name` VARCHAR(120) NULL,
  `branch` VARCHAR(128) NOT NULL DEFAULT 'main',
  `last_commit_sha` VARCHAR(40) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `build_configs` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `service_id` BIGINT NOT NULL,
  `build_type` ENUM('auto', 'dockerfile') NOT NULL DEFAULT 'auto',
  `dockerfile_path` VARCHAR(256) NOT NULL DEFAULT 'Dockerfile',
  `build_command` VARCHAR(512) NULL,
  `start_command` VARCHAR(512) NULL,
  `output_directory` VARCHAR(256) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `deployment_jobs` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `service_id` BIGINT NOT NULL,
  `status` ENUM('queued', 'running', 'succeeded', 'failed', 'canceled') NOT NULL DEFAULT 'queued',
  `trigger` ENUM('manual', 'webhook', 'retry') NOT NULL DEFAULT 'manual',
  `source_kind` ENUM('aioson_marketplace', 'github', 'generic_git', 'dockerfile', 'internal') NOT NULL,
  `build_type` ENUM('auto', 'dockerfile') NOT NULL,
  `branch` VARCHAR(128) NOT NULL,
  `commit_sha` VARCHAR(40) NOT NULL,
  `image_ref` VARCHAR(512) NULL,
  `container_ref` VARCHAR(128) NULL,
  `error_message` TEXT NULL,
  `queued_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `started_at` DATETIME(3) NULL,
  `finished_at` DATETIME(3) NULL,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `deployment_log_lines` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `deployment_job_id` BIGINT NOT NULL,
  `sequence` INTEGER NOT NULL,
  `stream` ENUM('system', 'stdout', 'stderr') NOT NULL DEFAULT 'system',
  `message` TEXT NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE UNIQUE INDEX `git_repository_sources_service_id_key` ON `git_repository_sources`(`service_id`);
CREATE INDEX `git_repository_sources_source_kind_idx` ON `git_repository_sources`(`source_kind`);
CREATE INDEX `git_repository_sources_branch_idx` ON `git_repository_sources`(`branch`);

CREATE UNIQUE INDEX `build_configs_service_id_key` ON `build_configs`(`service_id`);
CREATE INDEX `build_configs_build_type_idx` ON `build_configs`(`build_type`);

CREATE INDEX `deployment_jobs_service_id_queued_at_idx` ON `deployment_jobs`(`service_id`, `queued_at`);
CREATE INDEX `deployment_jobs_status_idx` ON `deployment_jobs`(`status`);
CREATE INDEX `deployment_jobs_commit_sha_idx` ON `deployment_jobs`(`commit_sha`);

CREATE UNIQUE INDEX `deployment_log_lines_deployment_job_id_sequence_key` ON `deployment_log_lines`(`deployment_job_id`, `sequence`);
CREATE INDEX `deployment_log_lines_deployment_job_id_idx` ON `deployment_log_lines`(`deployment_job_id`);

ALTER TABLE `git_repository_sources`
  ADD CONSTRAINT `git_repository_sources_service_id_fkey`
  FOREIGN KEY (`service_id`) REFERENCES `services`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `build_configs`
  ADD CONSTRAINT `build_configs_service_id_fkey`
  FOREIGN KEY (`service_id`) REFERENCES `services`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `deployment_jobs`
  ADD CONSTRAINT `deployment_jobs_service_id_fkey`
  FOREIGN KEY (`service_id`) REFERENCES `services`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `deployment_log_lines`
  ADD CONSTRAINT `deployment_log_lines_deployment_job_id_fkey`
  FOREIGN KEY (`deployment_job_id`) REFERENCES `deployment_jobs`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
