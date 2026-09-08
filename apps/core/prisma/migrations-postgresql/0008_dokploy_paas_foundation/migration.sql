-- Dokploy-inspired PaaS foundation: runtime state + Project/Environment/Service taxonomy.

ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'docker_runtime_enable';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'docker_runtime_check';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'paas_project_create';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'paas_service_create';

CREATE TYPE "ProjectStatus" AS ENUM ('active', 'archived');
CREATE TYPE "EnvironmentKind" AS ENUM ('production', 'staging', 'development', 'custom');
CREATE TYPE "ServiceType" AS ENUM ('application', 'database', 'internal');
CREATE TYPE "ServiceRuntime" AS ENUM ('pm2', 'docker', 'external');
CREATE TYPE "ServiceStatus" AS ENUM ('draft', 'queued', 'building', 'running', 'stopped', 'failed', 'degraded', 'archived');
CREATE TYPE "ServiceSourceKind" AS ENUM ('aioson_marketplace', 'github', 'generic_git', 'dockerfile', 'internal');
CREATE TYPE "RuntimeKind" AS ENUM ('pm2', 'docker');
CREATE TYPE "RuntimeStatus" AS ENUM ('missing', 'installing', 'healthy', 'unhealthy', 'unsupported', 'disabled');
CREATE TYPE "RuntimeHealthComponent" AS ENUM ('daemon', 'socket_permissions', 'internal_network', 'volume_root', 'proxy_reachability');
CREATE TYPE "RuntimeHealthStatus" AS ENUM ('healthy', 'unhealthy', 'unknown');

CREATE TABLE "projects" (
  "id" BIGSERIAL NOT NULL,
  "slug" VARCHAR(64) NOT NULL,
  "name" VARCHAR(120) NOT NULL,
  "description" TEXT,
  "status" "ProjectStatus" NOT NULL DEFAULT 'active',
  "default_environment_id" BIGINT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "archived_at" TIMESTAMP(3),

  CONSTRAINT "projects_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "environments" (
  "id" BIGSERIAL NOT NULL,
  "project_id" BIGINT NOT NULL,
  "slug" VARCHAR(64) NOT NULL,
  "name" VARCHAR(120) NOT NULL,
  "kind" "EnvironmentKind" NOT NULL DEFAULT 'production',
  "status" "ProjectStatus" NOT NULL DEFAULT 'active',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "archived_at" TIMESTAMP(3),

  CONSTRAINT "environments_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "services" (
  "id" BIGSERIAL NOT NULL,
  "environment_id" BIGINT NOT NULL,
  "slug" VARCHAR(64) NOT NULL,
  "name" VARCHAR(120) NOT NULL,
  "type" "ServiceType" NOT NULL,
  "runtime" "ServiceRuntime" NOT NULL,
  "status" "ServiceStatus" NOT NULL DEFAULT 'draft',
  "source_kind" "ServiceSourceKind",
  "app_id" BIGINT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "archived_at" TIMESTAMP(3),

  CONSTRAINT "services_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "runtime_states" (
  "id" BIGSERIAL NOT NULL,
  "runtime" "RuntimeKind" NOT NULL,
  "status" "RuntimeStatus" NOT NULL DEFAULT 'missing',
  "version" VARCHAR(64),
  "enabled_at" TIMESTAMP(3),
  "disabled_at" TIMESTAMP(3),
  "last_checked_at" TIMESTAMP(3),
  "last_error" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "runtime_states_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "runtime_health_checks" (
  "id" BIGSERIAL NOT NULL,
  "runtime_state_id" BIGINT NOT NULL,
  "component" "RuntimeHealthComponent" NOT NULL,
  "status" "RuntimeHealthStatus" NOT NULL,
  "detail" TEXT,
  "checked_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "runtime_health_checks_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "projects_slug_key" ON "projects"("slug");
CREATE INDEX "projects_status_idx" ON "projects"("status");
CREATE UNIQUE INDEX "environments_project_id_slug_key" ON "environments"("project_id", "slug");
CREATE INDEX "environments_project_id_idx" ON "environments"("project_id");
CREATE INDEX "environments_status_idx" ON "environments"("status");
CREATE UNIQUE INDEX "services_environment_id_slug_key" ON "services"("environment_id", "slug");
CREATE UNIQUE INDEX "services_app_id_key" ON "services"("app_id");
CREATE INDEX "services_environment_id_idx" ON "services"("environment_id");
CREATE INDEX "services_type_runtime_idx" ON "services"("type", "runtime");
CREATE INDEX "services_status_idx" ON "services"("status");
CREATE UNIQUE INDEX "runtime_states_runtime_key" ON "runtime_states"("runtime");
CREATE INDEX "runtime_states_status_idx" ON "runtime_states"("status");
CREATE INDEX "runtime_health_checks_runtime_state_id_component_idx" ON "runtime_health_checks"("runtime_state_id", "component");
CREATE INDEX "runtime_health_checks_checked_at_idx" ON "runtime_health_checks"("checked_at" DESC);

ALTER TABLE "environments"
  ADD CONSTRAINT "environments_project_id_fkey"
  FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "projects"
  ADD CONSTRAINT "projects_default_environment_id_fkey"
  FOREIGN KEY ("default_environment_id") REFERENCES "environments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "services"
  ADD CONSTRAINT "services_environment_id_fkey"
  FOREIGN KEY ("environment_id") REFERENCES "environments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "services"
  ADD CONSTRAINT "services_app_id_fkey"
  FOREIGN KEY ("app_id") REFERENCES "apps"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "runtime_health_checks"
  ADD CONSTRAINT "runtime_health_checks_runtime_state_id_fkey"
  FOREIGN KEY ("runtime_state_id") REFERENCES "runtime_states"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "projects" ("slug", "name", "status", "created_at", "updated_at")
SELECT 'default', 'Default Project', 'active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
WHERE NOT EXISTS (SELECT 1 FROM "projects" WHERE "slug" = 'default');

INSERT INTO "environments" ("project_id", "slug", "name", "kind", "status", "created_at", "updated_at")
SELECT p."id", 'production', 'Production', 'production', 'active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "projects" p
WHERE p."slug" = 'default'
  AND NOT EXISTS (
    SELECT 1 FROM "environments" e WHERE e."project_id" = p."id" AND e."slug" = 'production'
  );

UPDATE "projects" p
SET "default_environment_id" = e."id"
FROM "environments" e
WHERE p."slug" = 'default'
  AND e."project_id" = p."id"
  AND e."slug" = 'production'
  AND p."default_environment_id" IS NULL;

INSERT INTO "runtime_states" ("runtime", "status", "created_at", "updated_at")
SELECT 'pm2', 'healthy', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
WHERE NOT EXISTS (SELECT 1 FROM "runtime_states" WHERE "runtime" = 'pm2');

INSERT INTO "runtime_states" ("runtime", "status", "created_at", "updated_at")
SELECT 'docker', 'missing', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
WHERE NOT EXISTS (SELECT 1 FROM "runtime_states" WHERE "runtime" = 'docker');

INSERT INTO "services" (
  "environment_id",
  "slug",
  "name",
  "type",
  "runtime",
  "status",
  "source_kind",
  "app_id",
  "created_at",
  "updated_at"
)
SELECT
  e."id",
  a."slug",
  a."slug",
  'application',
  'pm2',
  CASE
    WHEN a."status" = 'running' THEN 'running'
    WHEN a."status" = 'stopped' THEN 'stopped'
    WHEN a."status" = 'error' THEN 'failed'
    WHEN a."status" = 'installing' THEN 'building'
    ELSE 'archived'
  END::"ServiceStatus",
  CASE
    WHEN a."install_source" = 'github' THEN 'github'
    ELSE 'aioson_marketplace'
  END::"ServiceSourceKind",
  a."id",
  a."installed_at",
  a."updated_at"
FROM "apps" a
JOIN "projects" p ON p."slug" = 'default'
JOIN "environments" e ON e."project_id" = p."id" AND e."slug" = 'production'
WHERE NOT EXISTS (SELECT 1 FROM "services" s WHERE s."app_id" = a."id");
