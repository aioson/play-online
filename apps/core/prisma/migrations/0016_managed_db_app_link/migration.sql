-- Refoundation Phase 4 (CAP-refound-managed-db, AC-refound-06).
-- O banco gerenciado passa a servir os apps dos dois canais, não só os
-- services da PaaS: `app_id` liga o registro ao App. Aditiva e nullable — os
-- registros existentes (criados pela PaaS) seguem com NULL.
--
-- Nota de plano: o plano reservava `0012`; a árvore já tinha migrations até
-- 0013, mais 0014 (drift das colunas de display) e 0015 (segurança do painel),
-- então esta entra como 0016.

ALTER TABLE `database_services`
  ADD COLUMN `app_id` BIGINT NULL;

CREATE INDEX `database_services_app_id_idx` ON `database_services`(`app_id`);

-- SET NULL, não CASCADE: desinstalar o app não pode apagar silenciosamente o
-- registro do banco, senão o container e o volume Docker ficam órfãos sem
-- nenhuma superfície para removê-los. Mesmo padrão do audit log
-- (`app_id = NULL` preservando a trilha).
ALTER TABLE `database_services`
  ADD CONSTRAINT `database_services_app_id_fkey`
  FOREIGN KEY (`app_id`) REFERENCES `apps`(`id`)
  ON DELETE SET NULL ON UPDATE CASCADE;
