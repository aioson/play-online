-- Phase 3 (panel-ui-core) — slice 28.
-- Adds OwnerSession table + extends AuditAction enum by 5 panel_* values.
-- Cross-DB pair: prisma/migrations-mysql/0003_phase3_panel/migration.sql.

-- AlterEnum: extend AuditAction with 5 Phase 3 actions.
-- Postgres 12+ permits ALTER TYPE ADD VALUE inside a transaction; we keep
-- them as separate statements so the prepared statement plan stays simple.
ALTER TYPE "AuditAction" ADD VALUE 'panel_first_run';
ALTER TYPE "AuditAction" ADD VALUE 'panel_login';
ALTER TYPE "AuditAction" ADD VALUE 'panel_login_rejected';
ALTER TYPE "AuditAction" ADD VALUE 'panel_logout';
ALTER TYPE "AuditAction" ADD VALUE 'panel_session_expired';

-- CreateTable
CREATE TABLE "owner_sessions" (
    "id" BIGSERIAL NOT NULL,
    "session_id" VARCHAR(64) NOT NULL,
    "owner_user_id" VARCHAR(64) NOT NULL,
    "bearer_encrypted" TEXT NOT NULL,
    "bearer_iv" VARCHAR(32) NOT NULL,
    "bearer_auth_tag" VARCHAR(32) NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "last_seen" TIMESTAMP(3),
    "revoked_at" TIMESTAMP(3),
    "user_agent" VARCHAR(255),
    "ip_address" VARCHAR(45),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "owner_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "owner_sessions_session_id_key" ON "owner_sessions"("session_id");

-- CreateIndex
CREATE INDEX "owner_sessions_owner_user_id_idx" ON "owner_sessions"("owner_user_id");

-- CreateIndex
CREATE INDEX "owner_sessions_expires_at_idx" ON "owner_sessions"("expires_at");

-- CreateIndex
CREATE INDEX "owner_sessions_revoked_at_idx" ON "owner_sessions"("revoked_at");
