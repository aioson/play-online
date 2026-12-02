// Aligned with prisma/schema.prisma — AuditAction / AuditResult enums and
// the install_audit_log table columns.
//
// app_id may be null (BR-RC-04: hard delete preserves the row with the slug
// snapshot for forensics). app_slug is mandatory in every event so the audit
// trail survives the app row's removal.

export type AuditAction =
  | 'install'
  | 'uninstall'
  | 'start'
  | 'stop'
  | 'restart'
  | 'update'
  | 'env_change'
  | 'status_change'
  | 'crash_loop_triggered'
  // Phase 2 (caddy-proxy) — see requirements § AuditAction expansion.
  | 'domain_bind'
  | 'domain_unbind'
  | 'cert_issued'
  | 'cert_failed'
  | 'cert_renewed'
  | 'cert_abandoned'
  // Phase 3 (panel-ui-core).
  | 'panel_first_run'
  | 'panel_login'
  | 'panel_login_rejected'
  | 'panel_logout'
  | 'panel_session_expired'
  // Phase 4 (install-wizard).
  | 'wizard_started'
  | 'wizard_completed'
  | 'wizard_cancelled'
  // Phase 8 (github-deploy).
  | 'deploy_triggered'
  | 'deploy_success'
  | 'deploy_failed'
  // Dokploy-inspired PaaS.
  | 'docker_runtime_enable'
  | 'docker_runtime_check'
  | 'paas_project_create'
  | 'paas_service_create'
  | 'paas_database_create'
  | 'paas_database_destructive_action'
  | 'paas_database_backup'
  | 'paas_deployment_create'
  | 'paas_webhook_deploy'
  // Refoundation Phase 3 (CAP-refound-panel-security, migration 0015). These
  // three landed in the database enum but never here, so this union silently
  // stopped being what the header claims it is; `tsc` cannot see the gap
  // because the generated Prisma client is wider than the union, not narrower.
  | 'panel_2fa_enrolled'
  | 'panel_2fa_disabled'
  | 'panel_login_throttled'
  // auth-servico-embarcado (migration 0019).
  | 'auth_service_restart'
  | 'auth_service_recover'
  | 'auth_binding_created'
  | 'auth_binding_failed'
  | 'auth_origin_synced'
  // play-online-cloud Phase 2 (migration 0023).
  //
  // The headless first run happens with nobody watching a screen, so the trail
  // is the only witness: `panel_provisioned` is the instalação claimed by a
  // provisioning token, `panel_provision_rejected` is the token refused —
  // reused, expired or invalid — which creates nothing and opens no session
  // (AC-cloud-05). `install_denied_quota` is the free-app quota refusing an
  // install before the wizard starts (AC-cloud-13).
  | 'panel_provisioned'
  | 'panel_provision_rejected'
  | 'install_denied_quota'
  // licenca-por-workspace Phase 1 (migration 0024).
  //
  // These three change who can enter the panel, so the trail has to tell them
  // apart: `panel_workspace_linked` is the vínculo the aioson.com accepted,
  // `panel_workspace_link_failed` the one it refused or the network dropped —
  // neither of which writes a `project_id` (AC-lpw-09) — and
  // `panel_session_revoked` the live panel session the installation owner cut,
  // which is how a demoted co-administrator loses access before the session
  // would expire on its own (AC-lpw-14).
  | 'panel_workspace_linked'
  | 'panel_workspace_link_failed'
  | 'panel_session_revoked'
  // gateway-ia-central Phase 2 (CAP-gic-revocation, RULE-gic-09): the platform
  // AI credential of an app was revoked, the revocation could not reach the
  // gateway (and was queued), or the Play gave up after 24 hours; and the
  // owner reconnected an app to the platform AI (CAP-gic-owner-state).
  | 'ai_credential_revoked'
  | 'ai_credential_revoke_failed'
  | 'ai_credential_revoke_abandoned'
  | 'ai_platform_reconnected'
  // banco-do-app (migration 0026, AC-bda-15): the Play created an app's
  // database, applied the app's migrations to it, or removed it. The row names
  // the app and the database; the password never enters the trail.
  | 'app_database_create'
  | 'app_database_migrate'
  | 'app_database_remove'
  // play-vivo (migration 0027, RULE-pv-12, AC-pv-45): an owner action on
  // background work. `metadata.object` (schedule, run, system_task, queue,
  // worker, limits), `metadata.action` and the target say which; emptying a
  // queue also records `metadata.count`.
  | 'background_owner_action'
  // bancos-gerenciados (migration 0031, F15, RULE-bgr-07, AC-bgr-11,
  // AC-bgr-38): every write-side action of the SQL and Redis workbenches, of
  // the server view and of the database servers. The row names who, when and
  // the target (database, Redis prefix or server); never the SQL text, never
  // row values, never a password, and never the server's error message — only
  // its class.
  | 'db_write_unlock'
  | 'db_workbench_write'
  | 'db_workbench_ddl'
  | 'db_workbench_cells_apply'
  | 'db_export'
  | 'db_dump_create'
  | 'db_database_create'
  | 'db_database_drop'
  | 'db_user_create'
  | 'db_user_change'
  | 'db_user_drop'
  | 'redis_ttl_change'
  | 'redis_key_delete'
  | 'redis_console_write'
  | 'redis_flush'
  | 'db_server_install'
  | 'db_server_restart'
  | 'db_server_uninstall'
  | 'db_server_password_change'
  | 'db_server_maxmemory_change'
  | 'app_redis_create'
  | 'app_redis_remove'
  | 'db_access_grant'
  | 'db_credential_reveal'
  | 'db_workbench_password_rotate'
  | 'db_copy_download'
  | 'db_restore'
  | 'db_removed_copy_delete';

export type AuditResult = 'success' | 'partial' | 'fail';

export interface AuditEvent {
  appId?: bigint | null;
  appSlug: string;
  action: AuditAction;
  actorUserId: string;
  result: AuditResult;
  errorMessage?: string;
  metadata?: Record<string, unknown>;
}
