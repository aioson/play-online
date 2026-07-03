import { initTRPC, TRPCError } from '@trpc/server';
import type { PaasActorKind } from '@aioson-play-online/shared';

import type { AppServices } from './services.js';

export interface AuthState {
  /** True only when the incoming X-Internal-Auth header matched the secret. */
  authenticated: boolean;
}

// SF-04: identidade do ator derivada do transporte, nunca do body.
// HTTP → kind 'panel' + userId do header x-actor-user (injetado pelo client
// server-side do painel a partir da sessão). CLI/system setam via factory.
export interface ActorState {
  kind: PaasActorKind;
  userId?: string;
}

export interface Context {
  services: AppServices;
  auth: AuthState;
  actor: ActorState;
}

const t = initTRPC.context<Context>().create({
  errorFormatter({ shape, error }) {
    return {
      ...shape,
      data: {
        ...shape.data,
        // Expose a stable error code on the wire so the panel can branch.
        code: error.code,
      },
    };
  },
});

export const router = t.router;
export const publicProcedure = t.procedure;

export const protectedProcedure = t.procedure.use(({ ctx, next }) => {
  if (!ctx.auth.authenticated) {
    throw new TRPCError({
      code: 'UNAUTHORIZED',
      message: 'missing or invalid X-Internal-Auth header',
    });
  }
  return next({ ctx });
});

/**
 * SF-04: mutations PaaS iniciadas por um operador exigem atribuição de ator.
 * Lança BAD_REQUEST quando o transporte não trouxe x-actor-user válido.
 */
export function requireActorUserId(ctx: Context): string {
  const userId = ctx.actor.userId;
  if (!userId) {
    throw new TRPCError({
      code: 'BAD_REQUEST',
      message: 'missing actor attribution (x-actor-user header)',
    });
  }
  return userId;
}

/** Metadata padrão de proveniência do ator para audit logs PaaS (SF-04). */
export function actorAuditMetadata(ctx: Context): Record<string, unknown> {
  return {
    actor_kind: ctx.actor.kind,
    actor_transport: ctx.actor.kind === 'panel' ? 'http' : 'in-process',
  };
}

export type { AppServices };
