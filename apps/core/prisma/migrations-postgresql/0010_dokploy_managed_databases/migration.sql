-- Dokploy-inspired PaaS phase 4: managed database services.

ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'paas_database_create';

CREATE TYPE "DatabaseEngine" AS ENUM ('postgres', 'mysql', 'mariadb');
CREATE TYPE "DatabaseCredentialKind" AS ENUM ('primary');

CREATE TABLE "database_services" (
  "id" BIGSERIAL NOT NULL,
  "service_id" BIGINT NOT NULL,
  "engine" "DatabaseEngine" NOT NULL,
  "database_name" VARCHAR(64) NOT NULL,
  "username" VARCHAR(64) NOT NULL,
  "internal_hostname" VARCHAR(128) NOT NULL,
  "internal_port" INTEGER NOT NULL,
  "volume_name" VARCHAR(128) NOT NULL,
  "container_ref" VARCHAR(128),
  "public_port" INTEGER,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "database_services_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "database_credentials" (
  "id" BIGSERIAL NOT NULL,
  "database_service_id" BIGINT NOT NULL,
  "kind" "DatabaseCredentialKind" NOT NULL DEFAULT 'primary',
  "secret_name" VARCHAR(64) NOT NULL,
  "secret_encrypted" TEXT NOT NULL,
  "secret_iv" VARCHAR(32) NOT NULL,
  "secret_auth_tag" VARCHAR(32) NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "rotated_at" TIMESTAMP(3),
  CONSTRAINT "database_credentials_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "service_network_bindings" (
  "id" BIGSERIAL NOT NULL,
  "application_service_id" BIGINT NOT NULL,
  "database_service_id" BIGINT NOT NULL,
  "database_record_id" BIGINT NOT NULL,
  "internal_hostname" VARCHAR(128) NOT NULL,
  "env_var_name" VARCHAR(64) NOT NULL DEFAULT 'DATABASE_URL',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "service_network_bindings_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "database_services_service_id_key" ON "database_services"("service_id");
CREATE INDEX "database_services_engine_idx" ON "database_services"("engine");
CREATE INDEX "database_services_internal_hostname_idx" ON "database_services"("internal_hostname");

CREATE UNIQUE INDEX "database_credentials_database_service_id_kind_key" ON "database_credentials"("database_service_id", "kind");
CREATE INDEX "database_credentials_database_service_id_idx" ON "database_credentials"("database_service_id");

CREATE UNIQUE INDEX "service_network_bindings_app_db_key" ON "service_network_bindings"("application_service_id", "database_service_id");
CREATE INDEX "service_network_bindings_database_service_id_idx" ON "service_network_bindings"("database_service_id");
CREATE INDEX "service_network_bindings_database_record_id_idx" ON "service_network_bindings"("database_record_id");

ALTER TABLE "database_services"
  ADD CONSTRAINT "database_services_service_id_fkey"
  FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "database_credentials"
  ADD CONSTRAINT "database_credentials_database_service_id_fkey"
  FOREIGN KEY ("database_service_id") REFERENCES "database_services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "service_network_bindings"
  ADD CONSTRAINT "service_network_bindings_application_service_id_fkey"
  FOREIGN KEY ("application_service_id") REFERENCES "services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "service_network_bindings"
  ADD CONSTRAINT "service_network_bindings_database_service_id_fkey"
  FOREIGN KEY ("database_service_id") REFERENCES "services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "service_network_bindings"
  ADD CONSTRAINT "service_network_bindings_database_record_id_fkey"
  FOREIGN KEY ("database_record_id") REFERENCES "database_services"("id") ON DELETE CASCADE ON UPDATE CASCADE;
