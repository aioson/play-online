-- Dokploy-inspired PaaS phase 5: Docker service domain bindings.

CREATE TABLE `domain_bindings` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `service_id` BIGINT NOT NULL,
  `hostname` VARCHAR(253) NOT NULL,
  `caddy_route_id` VARCHAR(128) NULL,
  `target_host` VARCHAR(128) NOT NULL,
  `target_port` INTEGER NOT NULL,
  `bound_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `removed_at` DATETIME(3) NULL,
  `updated_at` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `certificate_states` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `domain_binding_id` BIGINT NOT NULL,
  `status` ENUM('pending', 'active', 'failed', 'retrying', 'http_only') NOT NULL DEFAULT 'pending',
  `issuer` VARCHAR(64) NULL,
  `last_checked_at` DATETIME(3) NULL,
  `last_error` TEXT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE INDEX `domain_bindings_service_id_idx` ON `domain_bindings`(`service_id`);
CREATE INDEX `domain_bindings_hostname_idx` ON `domain_bindings`(`hostname`);
CREATE UNIQUE INDEX `certificate_states_domain_binding_id_key` ON `certificate_states`(`domain_binding_id`);
CREATE INDEX `certificate_states_status_idx` ON `certificate_states`(`status`);

ALTER TABLE `domain_bindings`
  ADD CONSTRAINT `domain_bindings_service_id_fkey`
  FOREIGN KEY (`service_id`) REFERENCES `services`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `certificate_states`
  ADD CONSTRAINT `certificate_states_domain_binding_id_fkey`
  FOREIGN KEY (`domain_binding_id`) REFERENCES `domain_bindings`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
