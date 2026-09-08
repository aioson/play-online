-- play-online-cloud Phase 1 (CAP-cloud-catalog-free-account, AC-cloud-04).
--
-- Additive only: one nullable column on `apps`. Every app installed before
-- this migration keeps `NULL`, which reads as "the install did not know how
-- the catalog priced this app" — never as free, and never as an app without
-- an owner behind it.
--
-- `catalog_pricing` is the `free`/`paid` marking the catalog listing carried
-- at install time, travelling from the card through the wizard session into
-- the app row. It is a snapshot for the record, not an entitlement: the right
-- to a paid app lives in the aioson.com and is asked for on every consult
-- (RULE-cloud-01), so no read of this column may ever stand in for that
-- question.
--
-- VARCHAR instead of an enum on purpose. The vocabulary belongs to the
-- aioson.com catalog, not to this database: a value the listing adds later
-- must land here as data, and widening an enum in two providers is a
-- migration the panel would be waiting on.

ALTER TABLE `apps`
  ADD COLUMN `catalog_pricing` VARCHAR(8) NULL;
