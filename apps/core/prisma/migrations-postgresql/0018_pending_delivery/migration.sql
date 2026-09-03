-- project-deploy-channel Phase 2 (CAP-pdc-push-signal, AC-pdc-03, AC-pdc-04) — Postgres.
--
-- O trabalho que o dev entregou e o dono ainda não publicou. `deploy_logs` é
-- registro do que já aconteceu e `webhook_events` é recibo; nenhum dos dois
-- responde "o que está esperando para sair".
--
-- As linhas acumulam: uma entrega nova nunca substitui nem descarta uma ainda
-- não publicada (RULE-pdc-02). Publicar em produção é o único ato que as
-- consome, e consome no desfecho, nunca no disparo (RULE-pdc-01) — por isso o
-- consumo carimba `published_at` em vez de apagar a linha. Pendente é
-- `published_at IS NULL`.
--
-- O UNIQUE em (`app_id`, `delivery_id`) é a mesma deduplicação que
-- `webhook_events` já aplica em (`webhook_endpoint_id`, `delivery_id`): a
-- entrega repetida é recusada pelo banco, não por uma comparação em memória
-- (AC-pdc-04).

CREATE TABLE "pending_deliveries" (
  "id" BIGSERIAL NOT NULL,
  "app_id" BIGINT NOT NULL,
  "delivery_id" VARCHAR(128) NOT NULL,
  "commit_hash" VARCHAR(40) NOT NULL,
  "commit_msg" VARCHAR(255),
  "commit_author" VARCHAR(190) NOT NULL,
  "branch" VARCHAR(128) NOT NULL,
  "requires_migrate" BOOLEAN NOT NULL DEFAULT false,
  "artifact_url" VARCHAR(512),
  "artifact_sha256" VARCHAR(64),
  "received_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "published_at" TIMESTAMP(3),

  CONSTRAINT "pending_deliveries_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "pending_deliveries_app_id_delivery_id_key" ON "pending_deliveries"("app_id", "delivery_id");
CREATE INDEX "pending_deliveries_app_id_received_at_idx" ON "pending_deliveries"("app_id", "received_at");
CREATE INDEX "pending_deliveries_app_id_published_at_idx" ON "pending_deliveries"("app_id", "published_at");

-- CASCADE, não SET NULL: a pendência não tem sentido sem o app. Desinstalar
-- leva junto o que estava esperando publicação; o rastro do que aconteceu fica
-- no log de auditoria, que preserva a linha com `app_id = NULL`.
ALTER TABLE "pending_deliveries"
  ADD CONSTRAINT "pending_deliveries_app_id_fkey"
  FOREIGN KEY ("app_id") REFERENCES "apps"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
