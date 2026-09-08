-- play-online-cloud Phase 4 (CAP-cloud-hosting-provision, AC-cloud-09).
-- Initial DDL of the tenant directory: references only, never tenant content
-- (RULE-cloud-08). MariaDB/MySQL; the hosting directory has no Postgres
-- variant in this slice.

-- CreateTable
CREATE TABLE `tenants` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `account_id` VARCHAR(64) NOT NULL,
    `account_email` VARCHAR(320) NOT NULL,
    `slug` VARCHAR(64) NOT NULL,
    `status` ENUM('provisioning', 'active', 'suspended', 'removing', 'failed') NOT NULL DEFAULT 'provisioning',
    `aioson_play_id` VARCHAR(36) NULL,
    `container_ref` VARCHAR(128) NULL,
    `db_container_ref` VARCHAR(128) NULL,
    `data_volume` VARCHAR(128) NULL,
    `db_volume` VARCHAR(128) NULL,
    `probe_token_hash` VARCHAR(64) NULL,
    `last_error` TEXT NULL,
    `last_reconciled_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    -- One Play per account per operator: the constraint that makes a second
    -- "Criar meu Play" find the existing instance instead of building another
    -- (RULE-cloud-12, BR-cloud-16). Enforced by the database, not only by the
    -- provisioner, so two concurrent clicks cannot both win.
    UNIQUE INDEX `tenants_account_id_key`(`account_id`),
    UNIQUE INDEX `tenants_slug_key`(`slug`),
    INDEX `tenants_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `tenant_hosts` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `tenant_id` BIGINT NOT NULL,
    `hostname` VARCHAR(253) NOT NULL,
    `kind` ENUM('subdomain', 'custom') NOT NULL DEFAULT 'subdomain',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    -- Global uniqueness: the edge answers `ask` from this table, so a hostname
    -- belongs to exactly one tenant and an unknown host never reaches anyone
    -- (RULE-cloud-13, BR-cloud-12).
    UNIQUE INDEX `tenant_hosts_hostname_key`(`hostname`),
    INDEX `tenant_hosts_tenant_id_idx`(`tenant_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `tenant_hosts` ADD CONSTRAINT `tenant_hosts_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
