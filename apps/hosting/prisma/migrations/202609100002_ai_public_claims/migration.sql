-- gateway-ia-central Phase 3 (CAP-gic-ownership-proof, CAP-gic-revocation) —
-- credenciais de VPS emitidas por prova de posse.
--
-- Aditiva. As credenciais hospedadas existentes seguem valendo como estão:
-- ganham `installation_kind = 'hosted'` pelo padrão, e a troca do índice único
-- de (tenant, app) para (instalação, app) não apaga nem funde linha — cada
-- tenant hospedado tem uma instalação só, então as duas chaves coincidem nele.
-- O índice novo entra antes de o antigo sair, para a tabela nunca ficar sem
-- unicidade no meio do caminho.
--
-- Reverso (manual, se precisar voltar a imagem anterior; apague antes as linhas
-- de VPS, que não têm tenant):
--   DELETE FROM `app_ai_credentials` WHERE `tenant_slug` IS NULL;
--   DROP TABLE `ai_used_proofs`;
--   ALTER TABLE `app_ai_credentials`
--     ADD UNIQUE INDEX `app_ai_credentials_tenant_slug_app_slug_key`(`tenant_slug`, `app_slug`);
--   ALTER TABLE `app_ai_credentials`
--     DROP INDEX `app_ai_credentials_installation_id_app_slug_key`,
--     DROP INDEX `app_ai_credentials_revalidation_idx`,
--     DROP COLUMN `last_revalidated_at`, DROP COLUMN `revoked_reason`,
--     DROP COLUMN `account_email`, DROP COLUMN `installation_kind`,
--     MODIFY `tenant_slug` VARCHAR(64) NOT NULL;

ALTER TABLE `app_ai_credentials`
  MODIFY `tenant_slug` VARCHAR(64) NULL,
  ADD COLUMN `installation_kind` VARCHAR(16) NOT NULL DEFAULT 'hosted',
  ADD COLUMN `account_email` VARCHAR(191) NULL,
  ADD COLUMN `revoked_reason` VARCHAR(32) NULL,
  ADD COLUMN `last_revalidated_at` DATETIME(3) NULL;

ALTER TABLE `app_ai_credentials`
  ADD UNIQUE INDEX `app_ai_credentials_installation_id_app_slug_key`(`installation_id`, `app_slug`),
  ADD INDEX `app_ai_credentials_revalidation_idx`(`installation_kind`, `revoked_at`, `last_revalidated_at`);

ALTER TABLE `app_ai_credentials`
  DROP INDEX `app_ai_credentials_tenant_slug_app_slug_key`;

-- Provas de posse já usadas. O `jti` como chave primária é o que torna uma
-- prova de uso único mesmo com duas emissões simultâneas.
CREATE TABLE `ai_used_proofs` (
  `jti` VARCHAR(64) NOT NULL,
  `installation_id` VARCHAR(64) NOT NULL,
  `expires_at` DATETIME(3) NOT NULL,
  `used_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  INDEX `ai_used_proofs_expires_at_idx`(`expires_at`),
  PRIMARY KEY (`jti`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
