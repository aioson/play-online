-- db-probe 0.1.1 — falha de propósito, depois da tabela `notes` da init
-- (smoke de banco-do-app, RULE-bda-06): `NOT VALID` não é SQL do MariaDB.
ALTER TABLE `notes` ADD COLUMN `broken` BOOLEAN NOT VALID;
