import { AUTH_SERVICE_SLUG } from '../../auth-service/monitor.js';
import type { AuthServiceActionResult } from '../../auth-service/monitor.js';
import { actorAuditMetadata, protectedProcedure, requireActorUserId, router } from '../trpc.js';
import type { Context } from '../trpc.js';

// tRPC surface of the bundled Auth service — what the Serviços page reads and
// what its two buttons call (CAP-ase-services-surface, CAP-ase-service-restart).
//
// SF-04: the actor is never taken from the body. IF-ase-02 describes the input
// as `{actorUserId}`; on the wire that identity arrives on the transport
// (`x-actor-user`, injected by the panel from the session) and
// `requireActorUserId` is what reads it.

export const authServiceRouter = router({
  /**
   * IF-ase-01 / AC-ase-02, AC-ase-03. A query that always answers: the monitor
   * turns every probe failure into a state plus a cause, so a stopped Auth
   * renders the page instead of breaking it.
   */
  status: protectedProcedure.query(async ({ ctx }) => {
    return ctx.services.authService.status();
  }),

  /**
   * IF-ase-02 / AC-ase-04. The modal in the panel is what confirms
   * (RULE-ase-04); by the time this runs, the operator already agreed.
   */
  restart: protectedProcedure.mutation(async ({ ctx }) => {
    const actorUserId = requireActorUserId(ctx);
    const result = await ctx.services.authService.restart();
    logServiceAction(ctx, { actorUserId, operation: 'restart', result });
    return result;
  }),

  /** IF-ase-02. Republishes the Caddy route of `auth.<domain>`. */
  recover: protectedProcedure.mutation(async ({ ctx }) => {
    const actorUserId = requireActorUserId(ctx);
    const result = await ctx.services.authService.recover();
    logServiceAction(ctx, { actorUserId, operation: 'recover', result });
    return result;
  }),
});

/**
 * Both actions change VPS state, so both land in the audit trail, under the
 * dedicated `auth_service_restart` / `auth_service_recover` actions that
 * migration `0019` added to the enum. `operation` stays in the metadata for
 * rows written before the migration.
 */
function logServiceAction(
  ctx: Context,
  input: {
    actorUserId: string;
    operation: 'restart' | 'recover';
    result: AuthServiceActionResult;
  },
): void {
  ctx.services.audit.log({
    appId: null,
    appSlug: AUTH_SERVICE_SLUG,
    action: input.operation === 'restart' ? 'auth_service_restart' : 'auth_service_recover',
    actorUserId: input.actorUserId,
    result: input.result.ok ? 'success' : 'fail',
    ...(input.result.message !== undefined ? { errorMessage: input.result.message } : {}),
    metadata: {
      ...actorAuditMetadata(ctx),
      service: AUTH_SERVICE_SLUG,
      operation: input.operation,
      state: input.result.state,
      ...(input.result.reason !== undefined ? { reason: input.result.reason } : {}),
    },
  });
}
