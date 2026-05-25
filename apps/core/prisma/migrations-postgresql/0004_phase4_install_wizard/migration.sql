-- Phase 4 (install-wizard): install_sessions + install_session_logs + AuditAction +3 values.
-- Written by hand following the pattern of 0001_init, 0002_phase2_caddy, 0003_phase3_panel.

-- 1. Expand AuditAction enum with wizard_* values.
ALTER TYPE "AuditAction" ADD VALUE 'wizard_started';
ALTER TYPE "AuditAction" ADD VALUE 'wizard_completed';
ALTER TYPE "AuditAction" ADD VALUE 'wizard_cancelled';

-- 2. Create WizardStep enum.
CREATE TYPE "WizardStep" AS ENUM ('url', 'envs', 'auth', 'review', 'installing', 'done', 'cancelled', 'error');

-- 3. Create WizardLogStatus enum.
CREATE TYPE "WizardLogStatus" AS ENUM ('progress', 'done', 'error', 'warning');

-- 4. Create install_sessions table.
CREATE TABLE "install_sessions" (
  "id"                      BIGSERIAL    NOT NULL,
  "session_id"              VARCHAR(64)  NOT NULL,
  "app_slug"                VARCHAR(64)  NOT NULL,
  "manifest_version"        VARCHAR(32)  NOT NULL,
  "step"                    "WizardStep" NOT NULL DEFAULT 'url',
  "hostname"                VARCHAR(253),
  "dns_status"              VARCHAR(16),
  "form_data_encrypted"     TEXT,
  "form_data_iv"            VARCHAR(32),
  "form_data_auth_tag"      VARCHAR(32),
  "requires_auth_embedded"  BOOLEAN      NOT NULL DEFAULT false,
  "resource_estimate"       JSONB,
  "owner_user_id"           VARCHAR(64)  NOT NULL,
  "tarball_path"            VARCHAR(512),
  "tarball_checksum"        VARCHAR(128),
  "error_message"           TEXT,
  "error_step"              VARCHAR(32),
  "app_id"                  BIGINT,
  "started_at"              TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completed_at"            TIMESTAMP(3),
  "updated_at"              TIMESTAMP(3) NOT NULL,

  CONSTRAINT "install_sessions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "install_sessions_app_id_fkey"
    FOREIGN KEY ("app_id") REFERENCES "apps" ("id")
    ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "install_sessions_session_id_key" ON "install_sessions" ("session_id");
CREATE INDEX "install_sessions_owner_user_id_idx" ON "install_sessions" ("owner_user_id");
CREATE INDEX "install_sessions_app_slug_step_idx" ON "install_sessions" ("app_slug", "step");
CREATE INDEX "install_sessions_step_idx" ON "install_sessions" ("step");
CREATE INDEX "install_sessions_app_id_idx" ON "install_sessions" ("app_id");

-- 5. Create install_session_logs table.
CREATE TABLE "install_session_logs" (
  "id"         BIGSERIAL        NOT NULL,
  "session_id" VARCHAR(64)      NOT NULL,
  "seq"        INTEGER          NOT NULL,
  "step"       VARCHAR(32)      NOT NULL,
  "status"     "WizardLogStatus" NOT NULL,
  "message"    TEXT             NOT NULL,
  "emitted_at" TIMESTAMP(3)    NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "install_session_logs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "install_session_logs_session_id_fkey"
    FOREIGN KEY ("session_id") REFERENCES "install_sessions" ("session_id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "install_session_logs_session_id_seq_idx" ON "install_session_logs" ("session_id", "seq");
