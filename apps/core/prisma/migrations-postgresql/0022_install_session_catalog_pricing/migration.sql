-- play-online-cloud Phase 1 integration (CAP-cloud-catalog-free-account,
-- AC-cloud-04, IF-cloud-02) — Postgres.
--
-- Same additive shape as the MySQL twin: the wizard session carries the
-- Catálogo pricing to `apps.catalog_pricing` (0020) and needed a column of its
-- own. Nullable, no default; NULL means "not from the Catálogo", never "free".

ALTER TABLE "install_sessions" ADD COLUMN "catalog_pricing" VARCHAR(8);
