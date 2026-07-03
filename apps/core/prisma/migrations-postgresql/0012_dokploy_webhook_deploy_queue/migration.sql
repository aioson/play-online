-- Dokploy-inspired PaaS phase 6: webhook deploy queue safety.

ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'paas_webhook_deploy';
CREATE TYPE "WebhookEventStatus" AS ENUM ('accepted', 'rejected', 'queued');

CREATE TABLE "webhook_endpoints" (
  "id" BIGSERIAL NOT NULL,
  "service_id" BIGINT NOT NULL,
  "secret_encrypted" TEXT NOT NULL,
  "secret_iv" VARCHAR(32) NOT NULL,
  "secret_auth_tag" VARCHAR(32) NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "rotated_at" TIMESTAMP(3),
  CONSTRAINT "webhook_endpoints_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "webhook_events" (
  "id" BIGSERIAL NOT NULL,
  "webhook_endpoint_id" BIGINT NOT NULL,
  "service_id" BIGINT NOT NULL,
  "delivery_id" VARCHAR(128) NOT NULL,
  "status" "WebhookEventStatus" NOT NULL,
  "error_message" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "webhook_events_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "webhook_endpoints_service_id_key" ON "webhook_endpoints"("service_id");
CREATE UNIQUE INDEX "webhook_events_webhook_endpoint_id_delivery_id_key" ON "webhook_events"("webhook_endpoint_id", "delivery_id");
CREATE INDEX "webhook_events_service_id_created_at_idx" ON "webhook_events"("service_id", "created_at");

ALTER TABLE "webhook_endpoints"
  ADD CONSTRAINT "webhook_endpoints_service_id_fkey"
  FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "webhook_events"
  ADD CONSTRAINT "webhook_events_webhook_endpoint_id_fkey"
  FOREIGN KEY ("webhook_endpoint_id") REFERENCES "webhook_endpoints"("id") ON DELETE CASCADE ON UPDATE CASCADE;
