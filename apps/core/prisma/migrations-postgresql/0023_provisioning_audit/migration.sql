-- play-online-cloud Phase 2 (CAP-cloud-headless-first-run, AC-cloud-05;
-- CAP-cloud-free-quota, AC-cloud-13) — Postgres.
--
-- Numbering note: the implementation plan calls this migration `0021`, but the
-- Phase 1 lanes landed `0021_portal_config` and
-- `0022_install_session_catalog_pricing` before this one. Two folders sharing a
-- numeric prefix would make the migration order depend on the rest of the name,
-- so this keeps the series monotonic at `0023`. Content is exactly what the
-- plan specifies.
--
-- Same additive shape as the MySQL twin: three new values on the audit enum,
-- no column and no row touched.
--
-- `ALTER TYPE ... ADD VALUE` on its own statements, as `0015_panel_security`
-- and `0019_app_auth_binding` already do: Postgres refuses a new enum value
-- used in the same transaction that created it, and nothing below writes an
-- audit row.
--
-- The headless first run happens with nobody watching a screen: the operator
-- passes `--provision-token` to the installer and the instalação is claimed on
-- the customer's behalf. The trail is the only witness, so it has to say it
-- precisely — `panel_provisioned` for the claim that worked,
-- `panel_provision_rejected` for the token that was reused, expired or invalid
-- and therefore created nothing and opened no session. `install_denied_quota`
-- is the free-app quota refusing an install before the wizard starts.

ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'panel_provisioned';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'panel_provision_rejected';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'install_denied_quota';
