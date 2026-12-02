-- Additive. Roll back the application first and retain these nullable columns and enum values
-- until all dependent credentials and audit rows have been migrated or archived.
ALTER TABLE app_databases
  ADD COLUMN admin_username VARCHAR(128) NULL,
  ADD COLUMN admin_secret_encrypted TEXT NULL,
  ADD COLUMN admin_secret_iv VARCHAR(32) NULL,
  ADD COLUMN admin_secret_auth_tag VARCHAR(32) NULL;

ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'db_access_grant';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'db_credential_reveal';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'db_workbench_password_rotate';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'db_copy_download';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'db_restore';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'db_removed_copy_delete';
