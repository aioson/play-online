-- play-online-cloud Phase 2 (CAP-cloud-headless-first-run, AC-cloud-05;
-- CAP-cloud-free-quota, AC-cloud-13).
--
-- Numbering note: the implementation plan calls this migration `0021`, but the
-- Phase 1 lanes landed `0021_portal_config` and
-- `0022_install_session_catalog_pricing` before this one. Two folders sharing a
-- numeric prefix would make the migration order depend on the rest of the name,
-- so this keeps the series monotonic at `0023`. Content is exactly what the
-- plan specifies.
--
-- Additive only: three new values on the audit enum, no column and no row
-- touched. An installation that stops here keeps working; the new values only
-- appear once the panel starts emitting them.
--
-- The headless first run happens with nobody watching a screen: the operator
-- passes `--provision-token` to the installer and the instalação is claimed on
-- the customer's behalf. The trail is the only witness of what happened, so it
-- has to be able to say it precisely — `panel_provisioned` for the claim that
-- worked, `panel_provision_rejected` for the token that was reused, expired or
-- invalid and therefore created nothing and opened no session. Borrowing
-- `panel_first_run` for both would record a first access that never happened.
--
-- `install_denied_quota` is the free-app quota refusing an install before the
-- wizard starts. It is not a wizard event: the wizard is exactly what did not
-- happen, so `wizard_cancelled` would describe the wrong thing.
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
  'auth_origin_synced',
  'panel_provisioned',
  'panel_provision_rejected',
  'install_denied_quota'
) NOT NULL;
