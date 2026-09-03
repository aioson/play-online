-- project-deploy-channel Phase 1 (CAP-pdc-project-registration, AC-pdc-01) — Postgres.
--
-- Marca que o dono ligou o canal de entregas para este app, e quando. Ligar é
-- ato deliberado do dono da instalação (RULE-pdc-11): nenhum push escreve estas
-- colunas, e nenhum ator externo cria o vínculo.
--
-- Aditiva, com default false, então todo app já instalado continua exatamente
-- como está hoje — inclusive os `install_source = 'marketplace'`, que nunca
-- recebem a oferta do canal (RULE-pdc-10).

ALTER TABLE "apps"
  ADD COLUMN "delivery_channel_enabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "delivery_channel_enabled_at" TIMESTAMP(3);
