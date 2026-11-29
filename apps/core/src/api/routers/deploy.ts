import { z } from 'zod';

import { PendingDeliveryStore } from '../../delivery/pending-delivery-store.js';
import { openGitHubToken } from '../../lifecycle/github-token-crypto.js';
import { protectedProcedure, router } from '../trpc.js';
import type { Context } from '../trpc.js';

// project-deploy-channel — IF-001 (`channelEnable`, `channelStatus`,
// `pendingList`, `publishPending`) and IF-002 (`recordDelivery`, called by the
// panel's public delivery route so nothing writes to the database directly).
// Every one of them answers in the `{ ok, errorMessage? }` shape `trigger`
// already uses, so the panel branches the same way across the whole domain.

const slugInput = z.object({ slug: z.string().min(1) });

const deliverySignalInput = z.object({
  deliveryId: z.string().min(1).max(128),
  repoUrl: z.string().min(1).max(512),
  branch: z.string().min(1).max(128),
  commitHash: z.string().min(1).max(40),
  commitMsg: z.string().max(255).nullish(),
  commitAuthor: z.string().min(1).max(190),
  requiresMigrate: z.boolean().default(false),
  artifactUrl: z.string().max(512).nullish(),
  artifactSha256: z.string().max(64).nullish(),
});

function pendingDeliveryStore(ctx: Context): PendingDeliveryStore {
  return new PendingDeliveryStore({ prisma: ctx.services.prisma, audit: ctx.services.audit });
}

/**
 * OAuth token first (HTTPS), SSH key as the fallback — the resolution `trigger`
 * has always done.
 *
 * Belongs to the Repository channel alone. `publishPending` must never call it:
 * RULE-pdc-09 keeps every credential for the dev's repository off the customer's
 * VPS, and the Projects channel publishes a checksum-verified artifact instead
 * of pulling the branch. The guard that enforces it lives at the call site.
 */
async function resolveGitCredentials(ctx: Context, slug: string): Promise<{
  accessToken?: string;
  sshKeyPath?: string;
}> {
  // The pull really uses this token now (SF-canal-repositorio-08). First the account
  // that installed the app, which is the one that sees its repository; when it is
  // gone, the account the owner chose, the same rule as the panel's
  // `getGitHubAccessToken`. Never an account picked by accident (SF-canal-repositorio-12).
  const app = await ctx.services.prisma.app.findUnique({ where: { slug }, select: { manifestSnapshot: true } });
  const installedBy = (app?.manifestSnapshot as { githubLogin?: unknown } | null | undefined)?.githubLogin;
  const installer =
    typeof installedBy === 'string'
      ? await ctx.services.prisma.gitHubConnection.findFirst({ where: { githubLogin: installedBy } })
      : null;
  const ghConn =
    installer ??
    (await ctx.services.prisma.gitHubConnection.findFirst({
      where: { isActive: true },
      orderBy: { connectedAt: 'desc' },
    }));
  const accessToken = ghConn ? openGitHubToken(ghConn.accessToken, process.env.INTERNAL_API_SECRET) : null;
  if (accessToken) return { accessToken };
  if (!ctx.services.sshKeyManager) return {};
  try {
    const keyInfo = await ctx.services.sshKeyManager.ensureKeyPair(ctx.services.installRoot);
    return { sshKeyPath: keyInfo.keyPath };
  } catch (err) {
    // No account and no way to make a key (no `ssh-keygen` on this host): a public
    // repository still pulls, and a private one ends in the deploy's own git error.
    console.warn(`[deploy] no SSH key: ${err instanceof Error ? err.message : String(err)}`);
    return {};
  }
}

export const deployRouter = router({
  trigger: protectedProcedure
    .input(slugInput)
    .mutation(async ({ ctx, input }) => {
      const { deploy } = ctx.services;
      if (!deploy) {
        return { ok: false as const, errorMessage: 'deploy service not configured' };
      }

      const credentials = await resolveGitCredentials(ctx, input.slug);

      return deploy.deploy({
        slug: input.slug,
        actorUserId: 'panel',
        sshKeyPath: credentials.sshKeyPath,
        accessToken: credentials.accessToken,
        trigger: 'manual',
      });
    }),

  /**
   * AC-pdc-01 — the owner turns the channel on for an app installed from the
   * Repository. RULE-pdc-11: this is the only way the channel is ever enabled;
   * no push reaches here. RULE-pdc-10: a Catalog app is refused with its own
   * cause and never gets the channel (AC-pdc-16).
   */
  channelEnable: protectedProcedure
    .input(slugInput)
    .mutation(async ({ ctx, input }) => {
      const app = await ctx.services.prisma.app.findUnique({
        where: { slug: input.slug },
        select: {
          id: true,
          installSource: true,
          gitRepoUrl: true,
          deliveryChannelEnabled: true,
          deliveryChannelEnabledAt: true,
        },
      });
      if (!app) {
        return { ok: false as const, errorMessage: `app '${input.slug}' not found` };
      }
      if (app.installSource !== 'github') {
        return {
          ok: false as const,
          errorMessage: `app '${input.slug}' was installed from the Catalog and has no delivery channel`,
        };
      }
      if (!app.gitRepoUrl) {
        return { ok: false as const, errorMessage: `app '${input.slug}' has no git_repo_url` };
      }

      // Enabling twice is the same channel, not a second one: the marker keeps
      // the date it was first turned on.
      if (app.deliveryChannelEnabled) {
        return {
          ok: true as const,
          slug: input.slug,
          enabledAt: (app.deliveryChannelEnabledAt ?? new Date()).toISOString(),
          alreadyEnabled: true,
        };
      }

      const enabledAt = new Date();
      await ctx.services.prisma.app.update({
        where: { id: app.id },
        data: { deliveryChannelEnabled: true, deliveryChannelEnabledAt: enabledAt },
      });

      ctx.services.audit.log({
        appId: app.id,
        appSlug: input.slug,
        action: 'status_change',
        actorUserId: ctx.actor.userId ?? 'panel',
        result: 'success',
        metadata: { change: 'delivery_channel_enabled', enabled_at: enabledAt.toISOString() },
      });

      return {
        ok: true as const,
        slug: input.slug,
        enabledAt: enabledAt.toISOString(),
        alreadyEnabled: false,
      };
    }),

  /**
   * What the panel needs to decide whether to offer enabling, or to render the
   * card in the "up to date" state (AC-pdc-12): the channel of the app, whether
   * the delivery channel is on, and since when.
   */
  channelStatus: protectedProcedure
    .input(slugInput)
    .query(async ({ ctx, input }) => {
      const app = await ctx.services.prisma.app.findUnique({
        where: { slug: input.slug },
        select: {
          id: true,
          installSource: true,
          gitRepoUrl: true,
          gitBranch: true,
          deliveryChannelEnabled: true,
          deliveryChannelEnabledAt: true,
        },
      });
      if (!app) {
        return { ok: false as const, errorMessage: `app '${input.slug}' not found` };
      }

      const store = pendingDeliveryStore(ctx);
      const enabled = app.installSource === 'github' && app.deliveryChannelEnabled;
      const lastPublishedAt = enabled ? await store.lastPublishedAt(app.id) : null;

      return {
        ok: true as const,
        slug: input.slug,
        installSource: app.installSource,
        /** RULE-pdc-10: only a `github` app can carry the channel. */
        eligible: app.installSource === 'github',
        enabled,
        enabledAt: app.deliveryChannelEnabledAt?.toISOString() ?? null,
        repoUrl: app.gitRepoUrl,
        branch: app.gitBranch,
        pendingCount: enabled ? await store.countPending(app.id) : 0,
        lastPublishedAt: lastPublishedAt?.toISOString() ?? null,
      };
    }),

  /**
   * Everything waiting for publication, in arrival order, with the total
   * (AC-pdc-03, AC-pdc-05). An app without the channel enabled is refused —
   * it has no pendency to read.
   */
  pendingList: protectedProcedure
    .input(slugInput)
    .query(async ({ ctx, input }) => {
      const app = await findChannelApp(ctx, input.slug);
      if ('errorMessage' in app) return { ok: false as const, errorMessage: app.errorMessage };

      const store = pendingDeliveryStore(ctx);
      const items = await store.listPending(app.id);
      const lastPublishedAt = await store.lastPublishedAt(app.id);

      return {
        ok: true as const,
        slug: input.slug,
        items,
        total: items.length,
        requiresMigrate: items.some((item) => item.requiresMigrate),
        lastPublishedAt: lastPublishedAt?.toISOString() ?? null,
      };
    }),

  /**
   * Publishes the accumulated pendency to production through the pipeline that
   * already serves the Repository channel.
   *
   * RULE-pdc-01: the pendency is consumed at the outcome and only at the
   * outcome. A failed deploy returns `ok: false` with the cause and leaves
   * every delivery pending (AC-pdc-09, AC-pdc-17).
   */
  publishPending: protectedProcedure
    .input(slugInput)
    .mutation(async ({ ctx, input }) => {
      const { deploy } = ctx.services;
      if (!deploy) {
        return { ok: false as const, errorMessage: 'deploy service not configured' };
      }

      const app = await findChannelApp(ctx, input.slug);
      if ('errorMessage' in app) return { ok: false as const, errorMessage: app.errorMessage };

      const store = pendingDeliveryStore(ctx);
      const pending = await store.listPending(app.id);
      if (pending.length === 0) {
        return { ok: false as const, errorMessage: `app '${input.slug}' has no pending delivery` };
      }

      // RULE-pdc-09: this channel publishes the checksum-verified artifact and
      // never pulls the branch, so no repository credential is resolved here.
      // `listPending` is ordered oldest-first, so the newest delivery is the
      // version production ends up serving — the accumulated pendency is
      // published by reaching its head, not by replaying every step.
      const target = pending[pending.length - 1] as (typeof pending)[number];
      const result = await deploy.deploy({
        slug: input.slug,
        actorUserId: ctx.actor.userId ?? 'panel',
        trigger: 'manual',
        artifact: {
          deliveryId: target.deliveryId,
          artifactUrl: target.artifactUrl,
          artifactSha256: target.artifactSha256,
          commitHash: target.commitHash,
          commitMsg: target.commitMsg,
        },
      });

      if (!result.ok) {
        // Nothing is consumed: the owner still has the whole pendency, and the
        // app is still serving the previous version.
        return {
          ok: false as const,
          errorMessage: result.errorMessage,
          failedStep: result.failedStep,
          pendingCount: pending.length,
        };
      }

      // AC-pdc-07 / RULE-pdc-01: the pendency is resolved by a publication that
      // happened. A pipeline that reports success without changing the served
      // version has published nothing, and stamping the deliveries there would
      // lose the whole pendency in silence.
      if (!result.changed) {
        return {
          ok: false as const,
          errorMessage: `nothing was published for '${input.slug}': the pipeline reported no change`,
          pendingCount: pending.length,
        };
      }

      const consumed = await store.consume({
        appId: app.id,
        deliveryIds: pending.map((item) => item.deliveryId),
      });

      return {
        ok: true as const,
        slug: input.slug,
        commitHash: result.commitHash,
        commitMsg: result.commitMsg,
        durationMs: result.durationMs,
        consumed,
        pendingCount: await store.countPending(app.id),
      };
    }),

  /**
   * IF-002 — the entry point the panel's public delivery route calls after it
   * has verified the signature. The route never writes to the database, and the
   * deduplication is the store's, not the route's.
   */
  recordDelivery: protectedProcedure
    .input(deliverySignalInput)
    .mutation(async ({ ctx, input }) => {
      const result = await pendingDeliveryStore(ctx).record(input);
      if (!result.ok) {
        return { ok: false as const, reason: result.reason, errorMessage: result.errorMessage };
      }
      return {
        ok: true as const,
        slug: result.slug,
        deliveryId: result.deliveryId,
        deduplicated: result.deduplicated,
        pendingCount: result.pendingCount,
      };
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

/**
 * Resolves the app only when it actually carries the channel. Reading or
 * publishing a pendency on an app without it is refused with its own cause,
 * never answered with an empty list that would read as "nothing waiting".
 */
async function findChannelApp(
  ctx: Context,
  slug: string,
): Promise<{ id: bigint } | { errorMessage: string }> {
  const app = await ctx.services.prisma.app.findUnique({
    where: { slug },
    select: { id: true, installSource: true, deliveryChannelEnabled: true },
  });
  if (!app) return { errorMessage: `app '${slug}' not found` };
  if (app.installSource !== 'github' || !app.deliveryChannelEnabled) {
    return { errorMessage: `delivery channel is not enabled for app '${slug}'` };
  }
  return { id: app.id };
}
