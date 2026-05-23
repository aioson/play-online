-- Phase 2 (caddy-proxy) — slice 16.
-- Adds AppDomain + CertJob tables and extends AuditAction enum by 6 values.
-- Cross-DB pair: prisma/migrations-postgresql/0002_phase2_caddy/migration.sql.

-- AlterEnum: extend AuditAction with 6 Phase 2 actions.
-- In MariaDB an ENUM column is rewritten by re-issuing MODIFY with the full
-- value list. Order matters less than presence — readers compare by string.
ALTER TABLE `install_audit_log`
  MODIFY COLUMN `action` ENUM(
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
    'cert_abandoned'
  ) NOT NULL;

-- CreateTable
CREATE TABLE `app_domains` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `app_id` BIGINT NOT NULL,
    `hostname` VARCHAR(253) NOT NULL,
    `scheme` ENUM('https', 'http') NOT NULL DEFAULT 'https',
    `caddy_route_id` VARCHAR(64) NULL,
    `cert_status` ENUM('pending', 'issued', 'failed', 'http-only-fallback', 'removed') NOT NULL DEFAULT 'pending',
    `cert_issuer` VARCHAR(64) NULL,
    `cert_challenge` ENUM('http-01', 'dns-01') NULL,
    `last_renew_at` DATETIME(3) NULL,
    `expires_at` DATETIME(3) NULL,
    `bound_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `removed_at` DATETIME(3) NULL,
    `updated_at` DATETIME(3) NOT NULL,
    -- Generated column powering the partial UNIQUE index below: mirrors
    -- `hostname` while `removed_at IS NULL`, otherwise NULL. MariaDB skips
    -- NULL keys in UNIQUE indexes, giving us conditional uniqueness across
    -- active domains without losing soft-deleted history. Postgres uses a
    -- native `CREATE UNIQUE INDEX ... WHERE removed_at IS NULL` instead —
    -- see the sibling migration. NEVER read this column at application level;
    -- it is bookkeeping for the UNIQUE constraint only.
    `hostname_active` VARCHAR(253) AS (IF(`removed_at` IS NULL, `hostname`, NULL)) STORED,

    INDEX `app_domains_app_id_idx`(`app_id`),
    INDEX `app_domains_cert_status_idx`(`cert_status`),
    INDEX `app_domains_expires_at_idx`(`expires_at`),
    UNIQUE INDEX `app_domains_hostname_active_key`(`hostname_active`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `cert_jobs` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `app_id` BIGINT NULL,
    `app_domain_id` BIGINT NULL,
    `hostname` VARCHAR(253) NOT NULL,
    `status` ENUM('pending', 'running', 'issued', 'failed', 'abandoned') NOT NULL DEFAULT 'pending',
    `challenge` ENUM('http-01', 'dns-01') NOT NULL,
    `attempts` INTEGER NOT NULL DEFAULT 0,
    `max_attempts` INTEGER NOT NULL DEFAULT 6,
    `last_attempt_at` DATETIME(3) NULL,
    `next_retry_at` DATETIME(3) NULL,
    `last_error` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `cert_jobs_status_next_retry_at_idx`(`status`, `next_retry_at`),
    INDEX `cert_jobs_app_id_idx`(`app_id`),
    INDEX `cert_jobs_app_domain_id_idx`(`app_domain_id`),
    INDEX `cert_jobs_created_at_idx`(`created_at` DESC),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `app_domains`
  ADD CONSTRAINT `app_domains_app_id_fkey`
  FOREIGN KEY (`app_id`) REFERENCES `apps`(`id`)
  ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `cert_jobs`
  ADD CONSTRAINT `cert_jobs_app_id_fkey`
  FOREIGN KEY (`app_id`) REFERENCES `apps`(`id`)
  ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `cert_jobs`
  ADD CONSTRAINT `cert_jobs_app_domain_id_fkey`
  FOREIGN KEY (`app_domain_id`) REFERENCES `app_domains`(`id`)
  ON DELETE SET NULL ON UPDATE CASCADE;
