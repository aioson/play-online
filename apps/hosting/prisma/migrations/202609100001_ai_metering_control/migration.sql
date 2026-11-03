-- gateway-ia-central Phase 1 (CAP-gic-enforced-metering, CAP-gic-revocation) —
-- medição imposta pelo gateway e pausa do operador.
--
-- Aditiva: três colunas novas, todas anuláveis ou com padrão. Nenhuma linha é
-- reclassificada e nenhuma reserva existente muda de estado.
--
-- Reverso (manual, se precisar voltar a imagem anterior):
--   ALTER TABLE `ai_reservations` DROP COLUMN `auto_held`, DROP COLUMN `generation_bound_at`;
--   ALTER TABLE `ai_account_apps` DROP COLUMN `operator_suspended_at`;

ALTER TABLE `ai_account_apps`
  ADD COLUMN `operator_suspended_at` DATETIME(3) NULL;

ALTER TABLE `ai_reservations`
  ADD COLUMN `generation_bound_at` DATETIME(3) NULL,
  ADD COLUMN `auto_held` BOOLEAN NOT NULL DEFAULT false;
