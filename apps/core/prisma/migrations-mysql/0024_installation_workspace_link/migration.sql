-- licenca-por-workspace Phase 1 (CAP-lpw-workspace-binding, AC-lpw-09,
-- AC-lpw-11, AC-lpw-14).
--
-- Additive only: one nullable column and three new values on the audit enum.
-- Nothing is backfilled — a row that stays with `project_id NULL` is an
-- instalação without a workspace, which is exactly what every row was before
-- this feature.
--
-- The column exists because the vínculo had nowhere to live: `linkWorkspaceAction`
-- was writing the shortcut `ws:<projectId>` over `vps_hostname`, so choosing a
-- workspace erased the machine's own identification (RULE-lpw-07) and the
-- aioson.com never learned about the link at all. `project_id` is the aioson.com
-- `Project.id`, opaque here — the panel never decides the vínculo, it only
-- persists what the provider accepted.
--
-- The three audit values cover the events that change who can enter the panel:
-- `panel_workspace_linked` for the vínculo the aioson.com accepted,
-- `panel_workspace_link_failed` for the one it refused (or that the network
-- dropped — neither writes a row), and `panel_session_revoked` for the panel
-- session the owner cut, which is how a demoted co-administrator loses access
-- before the session would expire on its own (AC-lpw-14).
ALTER TABLE `installations` ADD COLUMN `project_id` VARCHAR(64) NULL;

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
  'install_denied_quota',
  'panel_workspace_linked',
  'panel_workspace_link_failed',
  'panel_session_revoked'
) NOT NULL;
