-- Refoundation Phase 1 (play-online-refoundation) — drift repair.
--
-- The portal work (commit 94c646b) added these five columns to the `App` model
-- in schema.prisma but never generated a migration for them. Any database built
-- from the committed migrations therefore lacks them, and every read of App
-- (the panel dashboard included) fails with P2022 "column does not exist".
-- Additive only: existing rows take the schema defaults.

ALTER TABLE `apps`
  ADD COLUMN `is_site_app` BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN `widget_enabled` BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN `display_order` INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN `display_icon` VARCHAR(64) NULL,
  ADD COLUMN `display_color` VARCHAR(7) NULL;
