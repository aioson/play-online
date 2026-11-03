import type { PrismaClient } from '@prisma/client';

// Phase 3 (panel-ui-core, slice 30) — emit panel_* audit rows.
//
// Architect Phase 3 round 2: Server Actions chamam tRPC audit router OR
// gravam direto via Prisma. Direto é mais barato server-side (mesmo
// process; sem HTTP round-trip à API interna).
//
// BR-PUC: audit emit NUNCA bloqueia auth flow — failures viram console
// warnings, mesma postura de audit/logger.ts no core (Phase 1 slice 5).

export type PanelAuditAction =
  | 'panel_first_run'
  | 'panel_login'
  | 'panel_login_rejected'
  | 'panel_logout'
  | 'panel_session_expired'
  // Refoundation Phase 3 (CAP-refound-panel-security) — migration 0015 adiciona
  // estes valores ao enum AuditAction do banco.
  | 'panel_login_throttled'
  | 'panel_2fa_enrolled'
  | 'panel_2fa_disabled'
  // play-online-cloud Phase 2 (CAP-cloud-headless-first-run / CAP-cloud-free-
  // quota) — migration 0023. O primeiro acesso headless acontece sem ninguém
  // olhando uma tela, então a trilha é a única testemunha do que o token fez.
  | 'panel_provisioned'
  | 'panel_provision_rejected'
  | 'install_denied_quota'
  // licenca-por-workspace Phase 1 (CAP-lpw-workspace-binding) — migration 0024.
  // Os três eventos que mudam quem entra no painel: o vínculo aceito pelo
  // aioson.com, o recusado (que não grava nada) e a sessão de painel cortada
  // pelo dono da instalação.
  | 'panel_workspace_linked'
  | 'panel_workspace_link_failed'
  | 'panel_session_revoked';

export type AuditResult = 'success' | 'partial' | 'fail';

export interface PanelAuditInput {
  action: PanelAuditAction;
  actorUserId: string;
  result: AuditResult;
  /** Default 'panel' — panel-* events não têm app-scope (não pertencem a um slug específico). */
  appSlug?: string;
  errorMessage?: string;
  metadata?: Record<string, unknown>;
}

export interface AuditEmitter {
  emit(input: PanelAuditInput): Promise<void>;
}

export class PrismaPanelAuditEmitter implements AuditEmitter {
  constructor(private readonly prisma: PrismaClient) {}

  async emit(input: PanelAuditInput): Promise<void> {
    try {
      await this.prisma.installAuditLog.create({
        data: {
          appId: null,
          appSlug: input.appSlug ?? 'panel',
          action: input.action,
          actorUserId: input.actorUserId,
          result: input.result,
          errorMessage: input.errorMessage ?? null,
          ...(input.metadata !== undefined
            ? { metadata: input.metadata as object }
            : {}),
        },
      });
    } catch (err) {
      // Defensive: an audit failure must NOT crash auth flow. Mirrors the
      // core AuditLogger fire-and-forget posture (Phase 1 slice 5).
      // eslint-disable-next-line no-console
      console.error('[panel] audit emit failed', {
        action: input.action,
        actor: input.actorUserId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
}
