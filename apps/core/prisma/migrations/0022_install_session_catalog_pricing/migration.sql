-- play-online-cloud Phase 1 integration (CAP-cloud-catalog-free-account,
-- AC-cloud-04, IF-cloud-02).
--
-- `installWizard.create` accepts `pricing` and `install()` writes
-- `apps.catalog_pricing` (0020), but the value travels through the wizard
-- session and `install_sessions` had no column for it, so the store dropped it
-- silently and every Catálogo install landed with `catalog_pricing = NULL`.
--
-- Additive only: a nullable column, no default. NULL keeps meaning "this
-- session did not come from the Catálogo" — never "free". Like the twin on
-- `apps`, this is a record of how the catalog priced the app, never a local
-- entitlement decision (RULE-cloud-01).

ALTER TABLE `install_sessions` ADD COLUMN `catalog_pricing` VARCHAR(8) NULL;
