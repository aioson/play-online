-- play-desktop-vps-bridge Phase 2 (CAP-pdvb-do-play-channel, CAP-pdvb-domains,
-- CAP-pdvb-panel-access).
--
-- Additive only.
--
-- `apps.install_source` gains `play`: an app published by the Play desktop
-- through the "Do Play" channel. `apps.project_key` (`draft:{uuid}`, unique)
-- ties the app to its Play project — the same key on the same VPS is a new
-- version of the same app — and `apps.project_label` is the label the Play
-- shows. Both NULL for the Catálogo and the Repositório.
--
-- `installations.panel_host`, `auth_host` and `portal_host` are the addresses
-- of the platform, NULL until the person chooses each one: a VPS installed by
-- the Play takes no domain before it is asked for.
--
-- Reverse (manual):
--   ALTER TABLE `apps` DROP INDEX `apps_project_key_key`, DROP COLUMN `project_key`, DROP COLUMN `project_label`;
--   ALTER TABLE `apps` MODIFY `install_source` ENUM('marketplace', 'github') NOT NULL DEFAULT 'marketplace';
--   ALTER TABLE `installations` DROP COLUMN `panel_host`, DROP COLUMN `auth_host`, DROP COLUMN `portal_host`;
ALTER TABLE `apps` MODIFY `install_source` ENUM('marketplace', 'github', 'play') NOT NULL DEFAULT 'marketplace';
ALTER TABLE `apps` ADD COLUMN `project_key` VARCHAR(80) NULL, ADD COLUMN `project_label` VARCHAR(120) NULL;
CREATE UNIQUE INDEX `apps_project_key_key` ON `apps`(`project_key`);
ALTER TABLE `installations` ADD COLUMN `panel_host` VARCHAR(255) NULL, ADD COLUMN `auth_host` VARCHAR(255) NULL, ADD COLUMN `portal_host` VARCHAR(255) NULL;
