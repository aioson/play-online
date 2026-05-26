import { z } from 'zod';
import { protectedProcedure, router } from '../trpc.js';

export const deployRouter = router({
  trigger: protectedProcedure
    .input(z.object({ slug: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      const { deploy } = ctx.services;
      if (!deploy) {
        return { ok: false as const, errorMessage: 'deploy service not configured' };
      }

      // Try OAuth token first (HTTPS), fall back to SSH key
      const ghConn = await ctx.services.prisma.gitHubConnection.findFirst();
      const accessToken = ghConn?.accessToken;

      let sshKeyPath: string | undefined;
      if (!accessToken && ctx.services.sshKeyManager) {
        const keyInfo = await ctx.services.sshKeyManager.ensureKeyPair(ctx.services.installRoot);
        sshKeyPath = keyInfo.keyPath;
      }

      return deploy.deploy({
        slug: input.slug,
        actorUserId: 'panel',
        sshKeyPath,
        accessToken: accessToken ?? undefined,
        trigger: 'manual',
      });
    }),

  history: protectedProcedure
    .input(z.object({ slug: z.string().min(1), limit: z.number().min(1).max(50).default(10) }))
    .query(async ({ ctx, input }) => {
      const app = await ctx.services.prisma.app.findUnique({
        where: { slug: input.slug },
        select: { id: true },
      });
      if (!app) return [];
      const logs = await ctx.services.prisma.deployLog.findMany({
        where: { appId: app.id },
        orderBy: { startedAt: 'desc' },
        take: input.limit,
      });
      return logs.map((l) => ({
        id: l.id.toString(),
        commitHash: l.commitHash,
        commitMsg: l.commitMsg,
        trigger: l.trigger,
        status: l.status,
        startedAt: l.startedAt.toISOString(),
        finishedAt: l.finishedAt?.toISOString() ?? null,
        errorStep: l.errorStep,
        errorMsg: l.errorMsg,
        durationMs: l.durationMs,
      }));
    }),

  sshPublicKey: protectedProcedure.query(async ({ ctx }) => {
    const { sshKeyManager } = ctx.services;
    if (!sshKeyManager) return { publicKey: null, fingerprint: null };
    const info = await sshKeyManager.getPublicKey(ctx.services.installRoot);
    if (!info) return { publicKey: null, fingerprint: null };
    return { publicKey: info.publicKey, fingerprint: info.fingerprint };
  }),
});
