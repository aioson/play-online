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
  | 'install_denied_quota';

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
