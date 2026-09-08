-- play-online-cloud Phase 1 (CAP-cloud-catalog-free-account, AC-cloud-04) —
-- Postgres.
--
-- Same additive shape as the MySQL twin: one nullable column on `apps`. Every
-- app installed before this migration keeps `NULL`, which reads as "the
-- install did not know how the catalog priced this app" — never as free.
--
-- `catalog_pricing` is the `free`/`paid` marking the catalog listing carried
-- at install time. It is a snapshot for the record, not an entitlement: the
-- right to a paid app lives in the aioson.com and is asked for on every
-- consult (RULE-cloud-01).
--
-- VARCHAR instead of an enum on purpose — the vocabulary belongs to the
-- aioson.com catalog, so a value the listing adds later lands here as data
-- instead of as a migration in two providers.

ALTER TABLE "apps"
  ADD COLUMN "catalog_pricing" VARCHAR(8);
