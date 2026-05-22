import { initTRPC, TRPCError } from '@trpc/server';

import type { AppServices } from './services.js';

export interface AuthState {
  /** True only when the incoming X-Internal-Auth header matched the secret. */
  authenticated: boolean;
}

export interface Context {
  services: AppServices;
  auth: AuthState;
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

export type { AppServices };
