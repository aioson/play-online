-- Refoundation Phase 3 (CAP-refound-panel-security, AC-refound-05).
-- Aditiva: colunas nullable na singleton `installations`, duas tabelas novas e
-- três valores novos no enum de auditoria. Nada destrutivo.
--
-- Nota de plano: o plano reservava `0011` para esta fase, mas a árvore já
-- tinha migrations até `0013_dokploy_database_ops` e a `0014` repara o drift
-- das colunas de display dos apps. Esta migration entra como 0015.

-- 2FA TOTP opcional do owner (segredo cifrado em repouso).
ALTER TABLE `installations`
  ADD COLUMN `totp_secret_encrypted` VARCHAR(255) NULL,
  ADD COLUMN `totp_secret_iv` VARCHAR(64) NULL,
  ADD COLUMN `totp_secret_auth_tag` VARCHAR(64) NULL,
  ADD COLUMN `totp_enabled_at` DATETIME(3) NULL;

-- Janela deslizante de tentativas de login (rate-limit por IP e por e-mail).
CREATE TABLE `panel_login_attempts` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `identifier` VARCHAR(320) NOT NULL,
  `ip_address` VARCHAR(45) NULL,
  `success` BOOLEAN NOT NULL DEFAULT false,
  `attempted_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  INDEX `panel_login_attempts_identifier_attempted_at_idx` (`identifier`, `attempted_at`),
  INDEX `panel_login_attempts_ip_address_attempted_at_idx` (`ip_address`, `attempted_at`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Códigos de recuperação do 2FA (guardados apenas como hash, uso único).
CREATE TABLE `panel_recovery_codes` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `installation_id` BIGINT NOT NULL,
  `code_hash` VARCHAR(64) NOT NULL,
  `used_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  UNIQUE INDEX `panel_recovery_codes_installation_id_code_hash_key` (`installation_id`, `code_hash`),
  INDEX `panel_recovery_codes_installation_id_used_at_idx` (`installation_id`, `used_at`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `panel_recovery_codes`
  ADD CONSTRAINT `panel_recovery_codes_installation_id_fkey`
  FOREIGN KEY (`installation_id`) REFERENCES `installations`(`id`)
  ON DELETE CASCADE ON UPDATE CASCADE;

-- Novos eventos de auditoria da segurança do painel.
ALTER TABLE `install_audit_log` MODIFY COLUMN `action` ENUM(
  'install',
  'uninstall',
  'start',
  'stop',
  'restart',
  'update',
  'env_change',
  'status_change',
  'crash_loop_triggered',
  'domain_bind',
  'domain_unbind',
  'cert_issued',
  'cert_failed',
  'cert_renewed',
  'cert_abandoned',
  'panel_first_run',
  'panel_login',
  'panel_login_rejected',
  'panel_logout',
  'panel_session_expired',
  'wizard_started',
  'wizard_completed',
  'wizard_cancelled',
  'deploy_triggered',
  'deploy_success',
  'deploy_failed',
  'docker_runtime_enable',
  'docker_runtime_check',
  'paas_project_create',
  'paas_service_create',
  'paas_database_create',
  'paas_database_destructive_action',
  'paas_database_backup',
  'paas_deployment_create',
  'paas_webhook_deploy',
  'panel_2fa_enrolled',
  'panel_2fa_disabled',
  'panel_login_throttled'
) NOT NULL;
