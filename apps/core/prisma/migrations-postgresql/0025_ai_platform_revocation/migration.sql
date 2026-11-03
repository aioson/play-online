-- gateway-ia-central Phase 2 (CAP-gic-revocation, CAP-gic-owner-state,
-- RULE-gic-09, AC-gic-16, AC-gic-23, AC-gic-24) — Postgres.
--
-- Same additive shape as the MySQL twin: one new table, two nullable columns
-- and four new values on the audit enum. Nothing is backfilled.
--
-- `ALTER TYPE ... ADD VALUE` on its own statements, as `0015_panel_security`,
-- `0019_app_auth_binding`, `0023_provisioning_audit` and
-- `0024_installation_workspace_link` already do: Postgres refuses a new enum
-- value used in the same transaction that created it, and nothing below
-- writes an audit row.
--
-- Reverse (manual):
--   DROP TABLE "pending_ai_revocations";
--   ALTER TABLE "apps" DROP COLUMN "ai_platform_state";
--   ALTER TABLE "install_sessions" DROP COLUMN "ai_platform_state";

CREATE TABLE "pending_ai_revocations" (
  "id" BIGSERIAL NOT NULL,
  "app_slug" VARCHAR(64) NOT NULL,
  "gateway_url" VARCHAR(512) NOT NULL,
  "credential_encrypted" TEXT NOT NULL,
  "credential_iv" VARCHAR(32) NOT NULL,
  "credential_auth_tag" VARCHAR(32) NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "first_failed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "next_attempt_at" TIMESTAMP(3) NOT NULL,
  "last_error" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "pending_ai_revocations_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "pending_ai_revocations_next_attempt_at_idx" ON "pending_ai_revocations"("next_attempt_at");

ALTER TABLE "apps" ADD COLUMN "ai_platform_state" VARCHAR(32);

ALTER TABLE "install_sessions" ADD COLUMN "ai_platform_state" VARCHAR(32);

ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'ai_credential_revoked';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'ai_credential_revoke_failed';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'ai_credential_revoke_abandoned';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'ai_platform_reconnected';
