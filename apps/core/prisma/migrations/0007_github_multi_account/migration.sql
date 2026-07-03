-- Phase 8: GitHub multi-account support
-- Change from singleton (id=1) to auto-increment multi-row.

-- Drop the old singleton row if it exists (safe — re-auth required)
DELETE FROM `github_connections` WHERE 1=1;

-- Alter table to support multiple accounts
ALTER TABLE `github_connections` MODIFY COLUMN `id` BIGINT NOT NULL AUTO_INCREMENT;
ALTER TABLE `github_connections` ADD COLUMN `is_active` BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE `github_connections` ADD UNIQUE INDEX `github_connections_github_login_key`(`github_login`);
