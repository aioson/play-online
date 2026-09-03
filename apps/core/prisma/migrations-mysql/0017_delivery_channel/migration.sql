-- project-deploy-channel Phase 1 (CAP-pdc-project-registration, AC-pdc-01).
--
-- Marks that the owner turned the delivery channel on for this app, and when.
-- Enabling is the installation owner's deliberate act (RULE-pdc-11): no push
-- writes these columns, and no external actor creates the link.
--
-- Additive, defaulting to false, so every already installed app stays exactly
-- as it is today — including the `install_source = 'marketplace'` ones, which
-- are never offered the channel (RULE-pdc-10).

ALTER TABLE `apps`
  ADD COLUMN `delivery_channel_enabled` BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN `delivery_channel_enabled_at` DATETIME(3) NULL;
