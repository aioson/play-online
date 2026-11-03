-- bancos-gerenciados Phase 2 (CAP-bgr-modo-protegido, CAP-bgr-consultas-salvas,
-- RULE-bgr-04, AC-bgr-08, AC-bgr-13).
--
-- Additive only: two new tables.
--
-- `workbench_write_grants` is the write seal opened by one panel session on
-- one target (a database, a Redis prefix, the server view) for 10 minutes. The
-- session is kept as the sha256 of the `x-actor-user` header the core
-- receives, never the session id itself; "Voltar ao protegido" sets
-- `revoked_at`. A row past `expires_at` is protected again by itself.
--
-- `saved_queries` is the library of the workbench, one per installation.
-- `name_key` is the lowercased name, UNIQUE, so two names that differ only by
-- case are the same name. `sql_text` is MEDIUMTEXT so it holds the 1 MB
-- command limit (TEXT stops at 64 KB); Prisma reads it as a plain String.
--
-- Reverse (manual):
--   DROP TABLE `saved_queries`;
--   DROP TABLE `workbench_write_grants`;
CREATE TABLE `workbench_write_grants` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `session_hash` CHAR(64) NOT NULL,
  `target_kind` VARCHAR(16) NOT NULL,
  `target_key` VARCHAR(160) NOT NULL,
  `actor_user_id` VARCHAR(128) NOT NULL,
  `granted_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `expires_at` DATETIME(3) NOT NULL,
  `revoked_at` DATETIME(3) NULL,

  INDEX `workbench_write_grants_session_hash_target_kind_target_key_idx`(`session_hash`, `target_kind`, `target_key`),
  INDEX `workbench_write_grants_expires_at_idx`(`expires_at`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `saved_queries` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(60) NOT NULL,
  `name_key` VARCHAR(60) NOT NULL,
  `database_key` VARCHAR(96) NOT NULL,
  `sql_text` MEDIUMTEXT NOT NULL,
  `created_by` VARCHAR(128) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,

  UNIQUE INDEX `saved_queries_name_key_key`(`name_key`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
