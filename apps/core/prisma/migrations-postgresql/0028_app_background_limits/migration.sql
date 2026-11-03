-- play-vivo (CAP-pv-app-limits, RULE-pv-08, BR-pv-13, AC-pv-40, AC-pv-41).
--
-- Additive only: three columns with defaults on `apps`. Every app installed
-- before this migration gets the default limits — 10 schedules, a 1-minute
-- minimum interval and 2 simultaneous runs — so nothing it runs today pauses.
--
-- Reverse (manual):
--   ALTER TABLE "apps" DROP COLUMN "bg_max_schedules", DROP COLUMN "bg_min_interval_minutes", DROP COLUMN "bg_max_concurrent_runs";
ALTER TABLE "apps" ADD COLUMN "bg_max_schedules" INTEGER NOT NULL DEFAULT 10;

ALTER TABLE "apps" ADD COLUMN "bg_min_interval_minutes" INTEGER NOT NULL DEFAULT 1;

ALTER TABLE "apps" ADD COLUMN "bg_max_concurrent_runs" INTEGER NOT NULL DEFAULT 2;
