-- Phase 8: GitHub Deploy Flow

-- New enum type
CREATE TYPE "AppInstallSource" AS ENUM ('marketplace', 'github');

-- New audit action values
ALTER TYPE "AuditAction" ADD VALUE 'deploy_triggered';
ALTER TYPE "AuditAction" ADD VALUE 'deploy_success';
ALTER TYPE "AuditAction" ADD VALUE 'deploy_failed';

-- Add install source + git fields to apps
ALTER TABLE "apps" ADD COLUMN "install_source" "AppInstallSource" NOT NULL DEFAULT 'marketplace';
ALTER TABLE "apps" ADD COLUMN "git_repo_url" VARCHAR(512);
ALTER TABLE "apps" ADD COLUMN "git_branch" VARCHAR(128) DEFAULT 'main';
ALTER TABLE "apps" ADD COLUMN "git_last_commit" VARCHAR(40);

-- Deploy history
CREATE TABLE "deploy_logs" (
    "id" BIGSERIAL NOT NULL,
    "app_id" BIGINT NOT NULL,
    "commit_hash" VARCHAR(40) NOT NULL,
    "commit_msg" VARCHAR(255),
    "trigger" VARCHAR(16) NOT NULL,
    "status" VARCHAR(16) NOT NULL,
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMP(3),
    "error_step" VARCHAR(32),
    "error_msg" TEXT,
    "duration_ms" INTEGER,

    CONSTRAINT "deploy_logs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "deploy_logs_app_id_started_at_idx" ON "deploy_logs"("app_id", "started_at" DESC);
ALTER TABLE "deploy_logs" ADD CONSTRAINT "deploy_logs_app_id_fkey" FOREIGN KEY ("app_id") REFERENCES "apps"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- SSH key pair (singleton)
CREATE TABLE "ssh_key_pair" (
    "id" BIGINT NOT NULL DEFAULT 1,
    "public_key" TEXT NOT NULL,
    "fingerprint" VARCHAR(64) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ssh_key_pair_pkey" PRIMARY KEY ("id")
);
