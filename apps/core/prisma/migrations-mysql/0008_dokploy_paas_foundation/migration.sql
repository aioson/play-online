-- Dokploy-inspired PaaS foundation: runtime state + Project/Environment/Service taxonomy.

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
  'paas_service_create'
) NOT NULL;

CREATE TABLE `projects` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `slug` VARCHAR(64) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `description` TEXT NULL,
  `status` ENUM('active', 'archived') NOT NULL DEFAULT 'active',
  `default_environment_id` BIGINT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `archived_at` DATETIME(3) NULL,

  PRIMARY KEY (`id`),
  UNIQUE INDEX `projects_slug_key` (`slug`),
  INDEX `projects_status_idx` (`status`)
);

CREATE TABLE `environments` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `project_id` BIGINT NOT NULL,
  `slug` VARCHAR(64) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `kind` ENUM('production', 'staging', 'development', 'custom') NOT NULL DEFAULT 'production',
  `status` ENUM('active', 'archived') NOT NULL DEFAULT 'active',
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `archived_at` DATETIME(3) NULL,

  PRIMARY KEY (`id`),
  UNIQUE INDEX `environments_project_id_slug_key` (`project_id`, `slug`),
  INDEX `environments_project_id_idx` (`project_id`),
  INDEX `environments_status_idx` (`status`)
);

CREATE TABLE `services` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `environment_id` BIGINT NOT NULL,
  `slug` VARCHAR(64) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `type` ENUM('application', 'database', 'internal') NOT NULL,
  `runtime` ENUM('pm2', 'docker', 'external') NOT NULL,
  `status` ENUM('draft', 'queued', 'building', 'running', 'stopped', 'failed', 'degraded', 'archived') NOT NULL DEFAULT 'draft',
  `source_kind` ENUM('aioson_marketplace', 'github', 'generic_git', 'dockerfile', 'internal') NULL,
  `app_id` BIGINT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `archived_at` DATETIME(3) NULL,

  PRIMARY KEY (`id`),
  UNIQUE INDEX `services_environment_id_slug_key` (`environment_id`, `slug`),
  UNIQUE INDEX `services_app_id_key` (`app_id`),
  INDEX `services_environment_id_idx` (`environment_id`),
  INDEX `services_type_runtime_idx` (`type`, `runtime`),
  INDEX `services_status_idx` (`status`)
);

CREATE TABLE `runtime_states` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `runtime` ENUM('pm2', 'docker') NOT NULL,
  `status` ENUM('missing', 'installing', 'healthy', 'unhealthy', 'unsupported', 'disabled') NOT NULL DEFAULT 'missing',
  `version` VARCHAR(64) NULL,
  `enabled_at` DATETIME(3) NULL,
  `disabled_at` DATETIME(3) NULL,
  `last_checked_at` DATETIME(3) NULL,
  `last_error` TEXT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  PRIMARY KEY (`id`),
  UNIQUE INDEX `runtime_states_runtime_key` (`runtime`),
  INDEX `runtime_states_status_idx` (`status`)
);

CREATE TABLE `runtime_health_checks` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `runtime_state_id` BIGINT NOT NULL,
  `component` ENUM('daemon', 'socket_permissions', 'internal_network', 'volume_root', 'proxy_reachability') NOT NULL,
  `status` ENUM('healthy', 'unhealthy', 'unknown') NOT NULL,
  `detail` TEXT NULL,
  `checked_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  PRIMARY KEY (`id`),
  INDEX `runtime_health_checks_runtime_state_id_component_idx` (`runtime_state_id`, `component`),
  INDEX `runtime_health_checks_checked_at_idx` (`checked_at` DESC)
);

ALTER TABLE `environments`
  ADD CONSTRAINT `environments_project_id_fkey`
  FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `projects`
  ADD CONSTRAINT `projects_default_environment_id_fkey`
  FOREIGN KEY (`default_environment_id`) REFERENCES `environments`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `services`
  ADD CONSTRAINT `services_environment_id_fkey`
  FOREIGN KEY (`environment_id`) REFERENCES `environments`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `services`
  ADD CONSTRAINT `services_app_id_fkey`
  FOREIGN KEY (`app_id`) REFERENCES `apps`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `runtime_health_checks`
  ADD CONSTRAINT `runtime_health_checks_runtime_state_id_fkey`
  FOREIGN KEY (`runtime_state_id`) REFERENCES `runtime_states`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO `projects` (`slug`, `name`, `status`, `created_at`, `updated_at`)
SELECT 'default', 'Default Project', 'active', CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)
WHERE NOT EXISTS (SELECT 1 FROM `projects` WHERE `slug` = 'default');

INSERT INTO `environments` (`project_id`, `slug`, `name`, `kind`, `status`, `created_at`, `updated_at`)
SELECT p.`id`, 'production', 'Production', 'production', 'active', CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)
FROM `projects` p
WHERE p.`slug` = 'default'
  AND NOT EXISTS (
    SELECT 1 FROM `environments` e WHERE e.`project_id` = p.`id` AND e.`slug` = 'production'
  );

UPDATE `projects` p
JOIN `environments` e ON e.`project_id` = p.`id` AND e.`slug` = 'production'
SET p.`default_environment_id` = e.`id`
WHERE p.`slug` = 'default' AND p.`default_environment_id` IS NULL;

INSERT INTO `runtime_states` (`runtime`, `status`, `created_at`, `updated_at`)
SELECT 'pm2', 'healthy', CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)
WHERE NOT EXISTS (SELECT 1 FROM `runtime_states` WHERE `runtime` = 'pm2');

INSERT INTO `runtime_states` (`runtime`, `status`, `created_at`, `updated_at`)
SELECT 'docker', 'missing', CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)
WHERE NOT EXISTS (SELECT 1 FROM `runtime_states` WHERE `runtime` = 'docker');

INSERT INTO `services` (
  `environment_id`,
  `slug`,
  `name`,
  `type`,
  `runtime`,
  `status`,
  `source_kind`,
  `app_id`,
  `created_at`,
  `updated_at`
)
SELECT
  e.`id`,
  a.`slug`,
  a.`slug`,
  'application',
  'pm2',
  CASE
    WHEN a.`status` = 'running' THEN 'running'
    WHEN a.`status` = 'stopped' THEN 'stopped'
    WHEN a.`status` = 'error' THEN 'failed'
    WHEN a.`status` = 'installing' THEN 'building'
    ELSE 'archived'
  END,
  CASE
    WHEN a.`install_source` = 'github' THEN 'github'
    ELSE 'aioson_marketplace'
  END,
  a.`id`,
  a.`installed_at`,
  a.`updated_at`
FROM `apps` a
JOIN `projects` p ON p.`slug` = 'default'
JOIN `environments` e ON e.`project_id` = p.`id` AND e.`slug` = 'production'
WHERE NOT EXISTS (SELECT 1 FROM `services` s WHERE s.`app_id` = a.`id`);
