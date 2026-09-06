-- auth-servico-embarcado Phase 3 (CAP-ase-app-binding, AC-ase-10, AC-ase-11,
-- AC-ase-13).
--
-- Additive only: two nullable columns on `apps` and five new values on the
-- audit enum. An app installed before this migration keeps `NULL` in both
-- columns, which reads as "never went through the binding step" — never as a
-- failure, and never as a binding that does not exist in the Auth.
--
-- `auth_binding_id` is the id the Auth returns from `POST
-- /api/auth/admin/bindings`, the same value the install writes to
-- `VITE_AIOSON_AUTH_BINDING_ID`. `auth_binding_status` is what the app detail
-- reads to say "vínculo com o Auth: ativo" (AC-ase-10) or to show the failure
-- with its cause (AC-ase-11), and what the Serviços page sweeps to raise the
-- second attention signal of AC-ase-03.
--
-- `embedded` is not an absence: it is the app that declares
-- `requires_auth_embedded` and deliberately keeps the Phase 6 embedded
-- contract instead of getting a binding (RULE-ase-06).

ALTER TABLE `apps`
  ADD COLUMN `auth_binding_id` VARCHAR(64) NULL,
  ADD COLUMN `auth_binding_status` ENUM(
    'active',
    'failed',
    'origin_pending',
    'embedded'
  ) NULL;

-- Restarting the bundled Auth, recovering its route, creating the binding and
-- syncing its origin all change VPS state, so all of them belong in the trail.
-- Until this migration the restart/recover procedures had to borrow `restart`
-- and `status_change` with the real operation in the metadata: the database
-- would reject a row carrying a value the enum did not have, and a trail that
-- looks written and is not is worse than an imprecise one.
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
  'panel_login_throttled',
  'auth_service_restart',
  'auth_service_recover',
  'auth_binding_created',
  'auth_binding_failed',
  'auth_origin_synced'
) NOT NULL;
