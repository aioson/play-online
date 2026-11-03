-- play-online-service Phase 3/4 (CAP-04, CAP-05) — entidades da oferta central.
-- Aditiva: nenhuma tabela existente é alterada, nenhuma linha é reclassificada.
-- Executar antes de subir o gateway (o serviço recusa iniciar sem elas).

CREATE TABLE `llm_connections` (
  `id` VARCHAR(64) NOT NULL,
  `provider` VARCHAR(40) NOT NULL,
  `label` VARCHAR(120) NOT NULL,
  `model` VARCHAR(120) NOT NULL,
  `base_url` VARCHAR(255) NULL,
  `api_key_ciphertext` TEXT NOT NULL,
  `api_key_iv` VARCHAR(64) NOT NULL,
  `api_key_auth_tag` VARCHAR(64) NOT NULL,
  `enabled` BOOLEAN NOT NULL DEFAULT true,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,

  INDEX `llm_connections_enabled_idx`(`enabled`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `app_ai_credentials` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `account_id` VARCHAR(64) NOT NULL,
  `tenant_slug` VARCHAR(64) NOT NULL,
  `app_slug` VARCHAR(64) NOT NULL,
  `installation_id` VARCHAR(64) NOT NULL,
  `credential_hash` VARCHAR(64) NOT NULL,
  `revoked_at` DATETIME(3) NULL,
  `issued_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `last_used_at` DATETIME(3) NULL,

  UNIQUE INDEX `app_ai_credentials_credential_hash_key`(`credential_hash`),
  UNIQUE INDEX `app_ai_credentials_tenant_slug_app_slug_key`(`tenant_slug`, `app_slug`),
  INDEX `app_ai_credentials_account_id_idx`(`account_id`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `ai_account_apps` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `account_id` VARCHAR(64) NOT NULL,
  `app_slug` VARCHAR(64) NOT NULL,
  `cycle_start` DATETIME(3) NULL,
  `cycle_end` DATETIME(3) NULL,
  `allowance_total` INTEGER NOT NULL DEFAULT 0,
  `allowance_used` INTEGER NOT NULL DEFAULT 0,
  `extra_remaining` INTEGER NOT NULL DEFAULT 0,
  `subscription_active` BOOLEAN NOT NULL DEFAULT false,
  `updated_at` DATETIME(3) NOT NULL,

  UNIQUE INDEX `ai_account_apps_account_id_app_slug_key`(`account_id`, `app_slug`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `ai_ledger_events` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `event_id` VARCHAR(128) NOT NULL,
  `kind` VARCHAR(40) NOT NULL,
  `account_id` VARCHAR(64) NOT NULL,
  `app_slug` VARCHAR(64) NOT NULL,
  `amount` INTEGER NOT NULL DEFAULT 0,
  `received_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  UNIQUE INDEX `ai_ledger_events_event_id_key`(`event_id`),
  INDEX `ai_ledger_events_account_id_app_slug_idx`(`account_id`, `app_slug`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `ai_reservations` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `reservation_id` VARCHAR(128) NOT NULL,
  `account_id` VARCHAR(64) NOT NULL,
  `app_slug` VARCHAR(64) NOT NULL,
  `source` VARCHAR(16) NOT NULL,
  `cycle_start` DATETIME(3) NULL,
  `state` VARCHAR(16) NOT NULL,
  `message_ref` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `settled_at` DATETIME(3) NULL,

  UNIQUE INDEX `ai_reservations_reservation_id_key`(`reservation_id`),
  UNIQUE INDEX `ai_reservations_account_id_app_slug_message_ref_key`(`account_id`, `app_slug`, `message_ref`),
  INDEX `ai_reservations_account_id_app_slug_state_idx`(`account_id`, `app_slug`, `state`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `ai_billing_cursors` (
  `id` VARCHAR(64) NOT NULL,
  `cursor` VARCHAR(255) NULL,
  `synced_at` DATETIME(3) NOT NULL,

  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
