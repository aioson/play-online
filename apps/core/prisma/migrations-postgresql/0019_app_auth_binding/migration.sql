-- auth-servico-embarcado Phase 3 (CAP-ase-app-binding, AC-ase-10, AC-ase-11,
-- AC-ase-13) — Postgres.
--
-- Same additive shape as the MySQL twin: two nullable columns on `apps` and
-- five new values on the audit enum. `NULL` in both columns is what every app
-- installed before this migration keeps, and it reads as "never went through
-- the binding step".
--
-- `ALTER TYPE ... ADD VALUE` comes first and on its own statements, which is
-- the same order `0015_panel_security` already uses: Postgres refuses a new
-- enum value used in the same transaction that created it, and none of the DDL
-- below writes an audit row.

ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'auth_service_restart';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'auth_service_recover';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'auth_binding_created';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'auth_binding_failed';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'auth_origin_synced';

-- `embedded` is not an absence: it is the app that declares
-- `requires_auth_embedded` and deliberately keeps the Phase 6 embedded
-- contract instead of getting a binding (RULE-ase-06).
CREATE TYPE "AuthBindingStatus" AS ENUM ('active', 'failed', 'origin_pending', 'embedded');

ALTER TABLE "apps"
  ADD COLUMN "auth_binding_id" VARCHAR(64),
  ADD COLUMN "auth_binding_status" "AuthBindingStatus";
