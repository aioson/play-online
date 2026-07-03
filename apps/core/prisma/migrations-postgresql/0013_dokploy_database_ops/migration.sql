-- Dokploy-inspired PaaS phase 7: destructive database safety and manual backups.

ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'paas_database_destructive_action';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'paas_database_backup';
CREATE TYPE "BackupJobStatus" AS ENUM ('running', 'succeeded', 'failed');

CREATE TABLE "backup_jobs" (
  "id" BIGSERIAL NOT NULL,
  "database_service_id" BIGINT NOT NULL,
  "status" "BackupJobStatus" NOT NULL DEFAULT 'running',
  "artifact_path" VARCHAR(512),
  "error_message" TEXT,
  "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "finished_at" TIMESTAMP(3),
  CONSTRAINT "backup_jobs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "backup_jobs_database_service_id_started_at_idx" ON "backup_jobs"("database_service_id", "started_at");
CREATE INDEX "backup_jobs_status_idx" ON "backup_jobs"("status");

ALTER TABLE "backup_jobs"
  ADD CONSTRAINT "backup_jobs_database_service_id_fkey"
  FOREIGN KEY ("database_service_id") REFERENCES "database_services"("id") ON DELETE CASCADE ON UPDATE CASCADE;
