-- licenca-por-workspace Phase 1 (CAP-lpw-workspace-binding, AC-lpw-09,
-- AC-lpw-11, AC-lpw-14) — Postgres.
--
-- Same additive shape as the MySQL twin: one nullable column and three new
-- values on the audit enum. Nothing is backfilled — a row that stays with
-- `project_id NULL` is an instalação without a workspace, which is what every
-- row was before this feature.
--
-- The column exists because the vínculo had nowhere to live: `linkWorkspaceAction`
-- was writing the shortcut `ws:<projectId>` over `vps_hostname`, so choosing a
-- workspace erased the machine's own identification (RULE-lpw-07) and the
-- aioson.com never learned about the link at all.
--
-- `ALTER TYPE ... ADD VALUE` on its own statements, as `0015_panel_security`,
-- `0019_app_auth_binding` and `0023_provisioning_audit` already do: Postgres
-- refuses a new enum value used in the same transaction that created it, and
-- nothing below writes an audit row.

ALTER TABLE "installations" ADD COLUMN "project_id" VARCHAR(64);

ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'panel_workspace_linked';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'panel_workspace_link_failed';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'panel_session_revoked';
