import { TRPCError } from '@trpc/server';
import { v7 as uuidv7 } from 'uuid';
import { z } from 'zod';

import { buildInstallationHealth, type InstallationHealth } from '../installation-health.js';
import { protectedProcedure, router } from '../trpc.js';

// BR-RC-01: singleton row. firstRun() creates it; subsequent calls return
// the existing row. UUID v7 keeps timestamp-prefix consistent with the
// desktop format (BR-RC-11).

const firstRunInput = z.object({
  ownerUserId: z.string().min(1).max(64),
  ownerEmail: z.string().email().max(320),
  vpsHostname: z.string().min(1).max(255),
  version: z.string().min(1).max(32),
});

export const installationsRouter = router({
  get: protectedProcedure.query(async ({ ctx }) => {
    const row = await ctx.services.prisma.installation.findFirst({
      orderBy: { installedAt: 'asc' },
    });
    if (!row) return null;
    return { ...row, id: row.id.toString() };
  }),

  /**
   * play-online-cloud Phase 2 (CAP-cloud-health-version, AC-cloud-14,
   * IF-cloud-05) — the authenticated probe. `protectedProcedure` is the whole
   * of the authorization: without the shared secret the answer is UNAUTHORIZED
   * and nothing about the installation leaks. The aggregation itself lives in
   * `installation-health.ts` so this stays a handler.
   */
  health: protectedProcedure.query(
    ({ ctx }): Promise<InstallationHealth> => buildInstallationHealth(ctx.services),
  ),

  firstRun: protectedProcedure.input(firstRunInput).mutation(async ({ ctx, input }) => {
    const existing = await ctx.services.prisma.installation.findFirst();
    if (existing) {
      throw new TRPCError({
        code: 'CONFLICT',
        message: 'installation already exists — only one installation row is permitted per VPS',
      });
    }
    const created = await ctx.services.prisma.installation.create({
      data: {
        id: 1,
        aiosonPlayId: uuidv7(),
        ownerUserId: input.ownerUserId,
        ownerEmail: input.ownerEmail,
        vpsHostname: input.vpsHostname,
        version: input.version,
      },
    });
    return { ...created, id: created.id.toString() };
  }),
});
