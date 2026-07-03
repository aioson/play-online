-- Dokploy-inspired PaaS phase 5: Docker service domain bindings.

CREATE TYPE "CertificateBindingStatus" AS ENUM ('pending', 'active', 'failed', 'retrying', 'http_only');

CREATE TABLE "domain_bindings" (
  "id" BIGSERIAL NOT NULL,
  "service_id" BIGINT NOT NULL,
  "hostname" VARCHAR(253) NOT NULL,
  "caddy_route_id" VARCHAR(128),
  "target_host" VARCHAR(128) NOT NULL,
  "target_port" INTEGER NOT NULL,
  "bound_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "removed_at" TIMESTAMP(3),
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "domain_bindings_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "certificate_states" (
  "id" BIGSERIAL NOT NULL,
  "domain_binding_id" BIGINT NOT NULL,
  "status" "CertificateBindingStatus" NOT NULL DEFAULT 'pending',
  "issuer" VARCHAR(64),
  "last_checked_at" TIMESTAMP(3),
  "last_error" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "certificate_states_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "domain_bindings_service_id_idx" ON "domain_bindings"("service_id");
CREATE INDEX "domain_bindings_hostname_idx" ON "domain_bindings"("hostname");
CREATE UNIQUE INDEX "certificate_states_domain_binding_id_key" ON "certificate_states"("domain_binding_id");
CREATE INDEX "certificate_states_status_idx" ON "certificate_states"("status");

ALTER TABLE "domain_bindings"
  ADD CONSTRAINT "domain_bindings_service_id_fkey"
  FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "certificate_states"
  ADD CONSTRAINT "certificate_states_domain_binding_id_fkey"
  FOREIGN KEY ("domain_binding_id") REFERENCES "domain_bindings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
