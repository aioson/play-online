-- play-vivo Phase 6 (CAP-pv-hosted-heartbeat, AC-pv-06, AC-pv-07) — a hora da
-- última batida que o operador entregou ao painel de cada tenant.
--
-- Aditiva e anulável: um tenant que nunca recebeu batida fica com NULL, e é
-- assim que o `tenant-list` o mostra.
--
-- Reverso (manual, se precisar voltar a imagem anterior):
--   ALTER TABLE `tenants` DROP COLUMN `last_heartbeat_at`;

ALTER TABLE `tenants`
  ADD COLUMN `last_heartbeat_at` DATETIME(3) NULL;
