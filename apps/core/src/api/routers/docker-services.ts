import type { DockerServicesViewResult } from '@aioson-play-online/shared';

import { AUTH_SERVICE_SLUG } from '../../auth-service/monitor.js';
import { actorAuditMetadata, protectedProcedure, requireActorUserId, router } from '../trpc.js';

export const dockerServicesRouter = router({
  view: protectedProcedure.query(async ({ ctx }): Promise<DockerServicesViewResult> => {
    requireActorUserId(ctx);
    const docker = ctx.services.playDesktop.docker;
    if (!docker) return { kind: 'legacy' };
    try {
      return { kind: 'docker', snapshot: await docker.servicesView.read(ctx.services.authService) };
    } catch {
      return { kind: 'unavailable' };
    }
  }),
  startAuth: protectedProcedure.mutation(async ({ ctx }) => {
    const actorUserId = requireActorUserId(ctx);
    const addresses = ctx.services.playDesktop.docker?.platformAddresses;
    if (!addresses) return { ok: false as const, reason: 'unavailable' as const };
    const result = await addresses.resume('auth');
    ctx.services.audit.log({
      appId: null,
      appSlug: AUTH_SERVICE_SLUG,
      action: 'auth_service_restart',
      actorUserId,
      result: result.ok ? 'success' : 'fail',
      metadata: { ...actorAuditMetadata(ctx), operation: 'start', ...(!result.ok ? { reason: result.code } : {}) },
    });
    return result.ok ? { ok: true as const } : { ok: false as const, reason: result.code };
  }),
});
