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
  // auth-servico-embarcado (migration 0019).
  | 'auth_service_restart'
  | 'auth_service_recover'
  | 'auth_binding_created'
  | 'auth_binding_failed'
  | 'auth_origin_synced';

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
