-- Dokploy-inspired PaaS phase 3: generic Git deploy persistence.

ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'paas_deployment_create';

CREATE TYPE "BuildType" AS ENUM ('auto', 'dockerfile');
CREATE TYPE "DeploymentJobStatus" AS ENUM ('queued', 'running', 'succeeded', 'failed', 'canceled');
CREATE TYPE "DeploymentTrigger" AS ENUM ('manual', 'webhook', 'retry');
CREATE TYPE "DeploymentLogStream" AS ENUM ('system', 'stdout', 'stderr');

CREATE TABLE "git_repository_sources" (
  "id" BIGSERIAL NOT NULL,
  "service_id" BIGINT NOT NULL,
  "source_kind" "ServiceSourceKind" NOT NULL,
  "repository_url" VARCHAR(512) NOT NULL,
  "repository_owner" VARCHAR(120),
  "repository_name" VARCHAR(120),
  "branch" VARCHAR(128) NOT NULL DEFAULT 'main',
  "last_commit_sha" VARCHAR(40),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "git_repository_sources_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "build_configs" (
  "id" BIGSERIAL NOT NULL,
  "service_id" BIGINT NOT NULL,
  "build_type" "BuildType" NOT NULL DEFAULT 'auto',
  "dockerfile_path" VARCHAR(256) NOT NULL DEFAULT 'Dockerfile',
  "build_command" VARCHAR(512),
  "start_command" VARCHAR(512),
  "output_directory" VARCHAR(256),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "build_configs_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "deployment_jobs" (
  "id" BIGSERIAL NOT NULL,
  "service_id" BIGINT NOT NULL,
  "status" "DeploymentJobStatus" NOT NULL DEFAULT 'queued',
  "trigger" "DeploymentTrigger" NOT NULL DEFAULT 'manual',
  "source_kind" "ServiceSourceKind" NOT NULL,
  "build_type" "BuildType" NOT NULL,
  "branch" VARCHAR(128) NOT NULL,
  "commit_sha" VARCHAR(40) NOT NULL,
  "image_ref" VARCHAR(512),
  "container_ref" VARCHAR(128),
  "error_message" TEXT,
  "queued_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "started_at" TIMESTAMP(3),
  "finished_at" TIMESTAMP(3),
  CONSTRAINT "deployment_jobs_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "deployment_log_lines" (
  "id" BIGSERIAL NOT NULL,
  "deployment_job_id" BIGINT NOT NULL,
  "sequence" INTEGER NOT NULL,
  "stream" "DeploymentLogStream" NOT NULL DEFAULT 'system',
  "message" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "deployment_log_lines_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "git_repository_sources_service_id_key" ON "git_repository_sources"("service_id");
CREATE INDEX "git_repository_sources_source_kind_idx" ON "git_repository_sources"("source_kind");
CREATE INDEX "git_repository_sources_branch_idx" ON "git_repository_sources"("branch");

CREATE UNIQUE INDEX "build_configs_service_id_key" ON "build_configs"("service_id");
CREATE INDEX "build_configs_build_type_idx" ON "build_configs"("build_type");

CREATE INDEX "deployment_jobs_service_id_queued_at_idx" ON "deployment_jobs"("service_id", "queued_at");
CREATE INDEX "deployment_jobs_status_idx" ON "deployment_jobs"("status");
CREATE INDEX "deployment_jobs_commit_sha_idx" ON "deployment_jobs"("commit_sha");

CREATE UNIQUE INDEX "deployment_log_lines_deployment_job_id_sequence_key" ON "deployment_log_lines"("deployment_job_id", "sequence");
CREATE INDEX "deployment_log_lines_deployment_job_id_idx" ON "deployment_log_lines"("deployment_job_id");

ALTER TABLE "git_repository_sources"
  ADD CONSTRAINT "git_repository_sources_service_id_fkey"
  FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "build_configs"
  ADD CONSTRAINT "build_configs_service_id_fkey"
  FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "deployment_jobs"
  ADD CONSTRAINT "deployment_jobs_service_id_fkey"
  FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "deployment_log_lines"
  ADD CONSTRAINT "deployment_log_lines_deployment_job_id_fkey"
  FOREIGN KEY ("deployment_job_id") REFERENCES "deployment_jobs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
