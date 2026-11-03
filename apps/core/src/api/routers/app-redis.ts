import { TRPCError } from '@trpc/server';
import { z } from 'zod';

import { protectedProcedure, router } from '../trpc.js';

// bancos-gerenciados (CAP-bgr-card-app, IF-bgr-12, AC-bgr-44) — the "Redis do
// app" card on the app page: the prefix, the user, the keys on each server and
// the names of the four variables, or `{ used: false }`. Never a URL nor a
// password. Behind the internal secret like every app action.

const slug = z
  .string()
  .min(2)
  .max(64)
  .regex(/^[a-z][a-z0-9-]{0,62}[a-z0-9]$/, 'slug must be kebab-case lowercase');

export const appRedisRouter = router({
  status: protectedProcedure.input(z.object({ slug })).query(async ({ ctx, input }) => {
    const status = await ctx.services.appRedis.status(input.slug);
    if (!status) throw new TRPCError({ code: 'NOT_FOUND', message: `app '${input.slug}' not found` });
    return status;
  }),
});
