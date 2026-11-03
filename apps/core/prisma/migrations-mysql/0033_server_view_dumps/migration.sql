-- bancos-gerenciados Phase 3 (CAP-bgr-visao-servidor, CAP-bgr-dump,
-- RULE-bgr-08, RULE-bgr-19, AC-bgr-15, AC-bgr-17, AC-bgr-18).
--
-- Additive only: two new tables.
--
-- `standalone_databases` records the databases the server view created with
-- no app. A database of an app never has a row here: it leaves only with the
-- app's uninstall (RULE-bgr-19). UNIQUE per server and name.
--
-- `database_dumps` records each dump the Play wrote under `<root>/dumps`:
-- before a removal of data, or for "Baixar dump" (`reason = 'download'`,
-- downloadable for 15 minutes). Kept 7 days; the retention task deletes the
-- file and sets `removed_at`.
--
-- Reverse (manual):
--   DROP TABLE `database_dumps`;
--   DROP TABLE `standalone_databases`;
CREATE TABLE `standalone_databases` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `server_key` VARCHAR(64) NOT NULL,
  `name` VARCHAR(64) NOT NULL,
  `created_by` VARCHAR(128) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  UNIQUE INDEX `standalone_databases_server_key_name_key`(`server_key`, `name`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `database_dumps` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `server_key` VARCHAR(64) NOT NULL,
  `target_kind` VARCHAR(16) NOT NULL,
  `target` VARCHAR(128) NOT NULL,
  `app_slug` VARCHAR(64) NULL,
  `reason` VARCHAR(24) NOT NULL,
  `file_name` VARCHAR(255) NOT NULL,
  `size_bytes` BIGINT NOT NULL,
  `created_by` VARCHAR(128) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `removed_at` DATETIME(3) NULL,

  INDEX `database_dumps_created_at_idx`(`created_at`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
