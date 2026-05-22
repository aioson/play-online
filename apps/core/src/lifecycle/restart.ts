import type { PrismaClient } from '@prisma/client';

import type { AuditLogger } from '../audit/index.js';
import type { Pm2AppWrapper } from '../pm2-wrapper/index.js';
import { probeHealth } from './healthcheck.js';

// Restart / start / stop helpers. Thin orchestrators that wrap pm2 calls,
// keep apps row consistent, and emit audit. Used by tRPC routers (slice 8)
// and the CLI (slice 9).

export interface RestartDeps {
  prisma: PrismaClient;
  pm2: Pm2AppWrapper;
  audit: AuditLogger;
}

export interface RestartInput {
  slug: string;
  actorUserId: string;
  /** Optional health probe after restart (default skip). */
  healthcheck?: {
    /** Port the app listens on. Required when healthcheck is requested. */
    port: number;
    timeoutMs?: number;
    path?: string;
  };
}

export interface RestartResult {
  ok: boolean;
  slug: string;
  /** Set when the optional healthcheck ran. */
  healthy?: boolean;
  errorMessage?: string;
}

export class LifecycleRestart {
  constructor(private readonly deps: RestartDeps) {}

  async restart(input: RestartInput): Promise<RestartResult> {
    return this.doAction('restart', input, async () => {
      await this.deps.pm2.restart(input.slug);
    });
  }

  async stop(input: Omit<RestartInput, 'healthcheck'>): Promise<RestartResult> {
    return this.doAction('stop', input, async () => {
      await this.deps.pm2.stop(input.slug);
      await this.deps.prisma.app.update({
        where: { slug: input.slug },
        data: { status: 'stopped' },
      });
    });
  }

  async start(input: RestartInput): Promise<RestartResult> {
    return this.doAction('start', input, async () => {
      await this.deps.pm2.restart(input.slug);
      await this.deps.prisma.app.update({
        where: { slug: input.slug },
        data: { status: 'running', lastStartedAt: new Date() },
      });
    });
  }

  private async doAction(
    action: 'start' | 'stop' | 'restart',
    input: RestartInput,
    op: () => Promise<void>,
  ): Promise<RestartResult> {
    const app = await this.deps.prisma.app.findUnique({
      where: { slug: input.slug },
      select: { id: true, slug: true },
    });
    if (!app) {
      this.deps.audit.log({
        appId: null,
        appSlug: input.slug,
        action,
        actorUserId: input.actorUserId,
        result: 'fail',
        errorMessage: 'app not found',
      });
      return { ok: false, slug: input.slug, errorMessage: 'app not found' };
    }

    try {
      await op();
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      this.deps.audit.log({
        appId: app.id,
        appSlug: app.slug,
        action,
        actorUserId: input.actorUserId,
        result: 'fail',
        errorMessage,
      });
      return { ok: false, slug: app.slug, errorMessage };
    }

    let healthy: boolean | undefined;
    if (action !== 'stop' && input.healthcheck) {
      const probe = await probeHealth(input.healthcheck.port, {
        timeoutMs: input.healthcheck.timeoutMs ?? 30_000,
        path: input.healthcheck.path,
      });
      healthy = probe.healthy;
      if (probe.healthy) {
        await this.deps.prisma.app.update({
          where: { id: app.id },
          data: { lastStartedAt: new Date() },
        });
      }
    }

    this.deps.audit.log({
      appId: app.id,
      appSlug: app.slug,
      action,
      actorUserId: input.actorUserId,
      result: healthy === false ? 'partial' : 'success',
      metadata: healthy !== undefined ? { healthcheck_healthy: healthy } : undefined,
    });

    return { ok: true, slug: app.slug, healthy };
  }
}
