-- Phase 2 (caddy-proxy) — slice 16.
-- Adds AppDomain + CertJob tables and extends AuditAction enum by 6 values.
-- Cross-DB pair: prisma/migrations-mysql/0002_phase2_caddy/migration.sql.

-- AlterEnum: extend AuditAction with 6 Phase 2 actions.
-- Each ALTER TYPE ADD VALUE runs in its own implicit subtransaction inside
-- prisma migrate (Postgres 12+ permits inside a transaction; we keep them
-- as separate statements so the prepared statement plan stays simple).
ALTER TYPE "AuditAction" ADD VALUE 'domain_bind';
ALTER TYPE "AuditAction" ADD VALUE 'domain_unbind';
ALTER TYPE "AuditAction" ADD VALUE 'cert_issued';
ALTER TYPE "AuditAction" ADD VALUE 'cert_failed';
ALTER TYPE "AuditAction" ADD VALUE 'cert_renewed';
ALTER TYPE "AuditAction" ADD VALUE 'cert_abandoned';

-- CreateEnum
CREATE TYPE "AppDomainScheme" AS ENUM ('https', 'http');

-- CreateEnum
CREATE TYPE "CertStatus" AS ENUM ('pending', 'issued', 'failed', 'http-only-fallback', 'removed');

-- CreateEnum
CREATE TYPE "CertChallenge" AS ENUM ('http-01', 'dns-01');

-- CreateEnum
CREATE TYPE "CertJobStatus" AS ENUM ('pending', 'running', 'issued', 'failed', 'abandoned');

-- CreateTable
CREATE TABLE "app_domains" (
    "id" BIGSERIAL NOT NULL,
    "app_id" BIGINT NOT NULL,
    "hostname" VARCHAR(253) NOT NULL,
    "scheme" "AppDomainScheme" NOT NULL DEFAULT 'https',
    "caddy_route_id" VARCHAR(64),
    "cert_status" "CertStatus" NOT NULL DEFAULT 'pending',
    "cert_issuer" VARCHAR(64),
    "cert_challenge" "CertChallenge",
    "last_renew_at" TIMESTAMP(3),
    "expires_at" TIMESTAMP(3),
    "bound_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removed_at" TIMESTAMP(3),
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "app_domains_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cert_jobs" (
    "id" BIGSERIAL NOT NULL,
    "app_id" BIGINT,
    "app_domain_id" BIGINT,
    "hostname" VARCHAR(253) NOT NULL,
    "status" "CertJobStatus" NOT NULL DEFAULT 'pending',
    "challenge" "CertChallenge" NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "max_attempts" INTEGER NOT NULL DEFAULT 6,
    "last_attempt_at" TIMESTAMP(3),
    "next_retry_at" TIMESTAMP(3),
    "last_error" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cert_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "app_domains_app_id_idx" ON "app_domains"("app_id");

-- CreateIndex
CREATE INDEX "app_domains_cert_status_idx" ON "app_domains"("cert_status");

-- CreateIndex
CREATE INDEX "app_domains_expires_at_idx" ON "app_domains"("expires_at");

-- CreateIndex: partial UNIQUE — only one active row per hostname, but
-- soft-deleted history (`removed_at IS NOT NULL`) is preserved unconstrained.
-- MariaDB equivalent uses a generated column + plain UNIQUE INDEX (see
-- sibling migration). NEVER drop this index without also dropping the
-- generated column in the MariaDB schema.
CREATE UNIQUE INDEX "app_domains_hostname_active_key"
  ON "app_domains"("hostname")
  WHERE "removed_at" IS NULL;

-- CreateIndex
CREATE INDEX "cert_jobs_status_next_retry_at_idx" ON "cert_jobs"("status", "next_retry_at");

-- CreateIndex
CREATE INDEX "cert_jobs_app_id_idx" ON "cert_jobs"("app_id");

-- CreateIndex
CREATE INDEX "cert_jobs_app_domain_id_idx" ON "cert_jobs"("app_domain_id");

-- CreateIndex
CREATE INDEX "cert_jobs_created_at_idx" ON "cert_jobs"("created_at" DESC);

-- AddForeignKey
ALTER TABLE "app_domains"
  ADD CONSTRAINT "app_domains_app_id_fkey"
  FOREIGN KEY ("app_id") REFERENCES "apps"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cert_jobs"
  ADD CONSTRAINT "cert_jobs_app_id_fkey"
  FOREIGN KEY ("app_id") REFERENCES "apps"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cert_jobs"
  ADD CONSTRAINT "cert_jobs_app_domain_id_fkey"
  FOREIGN KEY ("app_domain_id") REFERENCES "app_domains"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
