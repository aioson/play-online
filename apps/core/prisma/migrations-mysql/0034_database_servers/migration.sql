-- bancos-gerenciados Phase 4 (CAP-bgr-servidores, RULE-bgr-10, RULE-bgr-12,
-- RULE-bgr-23, AC-bgr-20 to AC-bgr-24, AC-bgr-42).
--
-- Additive only: two new tables.
--
-- `database_servers` is each database server the panel knows: the panel's own
-- (`server_key = 'panel'`, registered at boot, never stopped nor removed from
-- the panel) and the ones the root helper installed. The administrator
-- credential is kept encrypted with the core's secret. `state = 'removed'`
-- keeps the row and the data, so reinstalling uses them again.
--
-- `database_server_jobs` is one helper operation on one server. `active_key`
-- holds the server key while the job runs and is NULL afterwards, UNIQUE: a
-- second install of the same server finds the running one.
--
-- Reverse (manual):
--   DROP TABLE `database_server_jobs`;
--   DROP TABLE `database_servers`;
CREATE TABLE `database_servers` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `server_key` VARCHAR(32) NOT NULL,
  `engine` VARCHAR(16) NOT NULL,
  `package_name` VARCHAR(64) NULL,
  `state` VARCHAR(16) NOT NULL,
  `version` VARCHAR(64) NULL,
  `port` INTEGER NOT NULL,
  `unit` VARCHAR(96) NULL,
  `data_dir` VARCHAR(255) NULL,
  `admin_user` VARCHAR(64) NULL,
  `admin_secret_encrypted` TEXT NULL,
  `admin_secret_iv` VARCHAR(32) NULL,
  `admin_secret_auth_tag` VARCHAR(32) NULL,
  `maxmemory_mb` INTEGER NULL,
  `installed_at` DATETIME(3) NULL,
  `removed_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,

  UNIQUE INDEX `database_servers_server_key_key`(`server_key`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `database_server_jobs` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `server_key` VARCHAR(32) NOT NULL,
  `operation` VARCHAR(16) NOT NULL,
  `state` VARCHAR(16) NOT NULL,
  `step` VARCHAR(16) NULL,
  `detail` VARCHAR(512) NULL,
  `error_class` VARCHAR(64) NULL,
  `active_key` VARCHAR(32) NULL,
  `helper_run` VARCHAR(64) NULL,
  `requested_by` VARCHAR(128) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  `finished_at` DATETIME(3) NULL,

  UNIQUE INDEX `database_server_jobs_active_key_key`(`active_key`),
  INDEX `database_server_jobs_server_key_created_at_idx`(`server_key`, `created_at`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
