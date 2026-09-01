-- Refoundation Phase 3 (CAP-refound-panel-security, AC-refound-05) — Postgres.
-- Aditiva: colunas nullable na singleton installations, duas tabelas novas e
-- três valores novos no enum de auditoria.

ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'panel_2fa_enrolled';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'panel_2fa_disabled';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'panel_login_throttled';

ALTER TABLE "installations"
  ADD COLUMN "totp_secret_encrypted" VARCHAR(255),
  ADD COLUMN "totp_secret_iv" VARCHAR(64),
  ADD COLUMN "totp_secret_auth_tag" VARCHAR(64),
  ADD COLUMN "totp_enabled_at" TIMESTAMP(3);

CREATE TABLE "panel_login_attempts" (
  "id" BIGSERIAL NOT NULL,
  "identifier" VARCHAR(320) NOT NULL,
  "ip_address" VARCHAR(45),
  "success" BOOLEAN NOT NULL DEFAULT false,
  "attempted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "panel_login_attempts_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "panel_login_attempts_identifier_attempted_at_idx" ON "panel_login_attempts"("identifier", "attempted_at");
CREATE INDEX "panel_login_attempts_ip_address_attempted_at_idx" ON "panel_login_attempts"("ip_address", "attempted_at");

CREATE TABLE "panel_recovery_codes" (
  "id" BIGSERIAL NOT NULL,
  "installation_id" BIGINT NOT NULL,
  "code_hash" VARCHAR(64) NOT NULL,
  "used_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "panel_recovery_codes_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "panel_recovery_codes_installation_id_code_hash_key" ON "panel_recovery_codes"("installation_id", "code_hash");
CREATE INDEX "panel_recovery_codes_installation_id_used_at_idx" ON "panel_recovery_codes"("installation_id", "used_at");

ALTER TABLE "panel_recovery_codes"
  ADD CONSTRAINT "panel_recovery_codes_installation_id_fkey"
  FOREIGN KEY ("installation_id") REFERENCES "installations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
