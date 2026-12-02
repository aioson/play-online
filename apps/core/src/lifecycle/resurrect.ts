import type { PrismaClient } from '@prisma/client';

import type { AuditLogger } from '../audit/index.js';
import type { Pm2AppWrapper } from '../pm2-wrapper/index.js';
import type { AppRuntimeClient } from '../app-runtime/client.js';
import type { DockerAppEngine } from '../docker/app-engine.js';
import type { AppWorkerControl } from './restart.js';

// Production restoration uses current DB intentions and protected profiles.
// The explicit injected runner below remains for legacy contract fixtures.

export type ResurrectRunner = () => Promise<{ exitCode: number; stderr: string }>;

export interface ResurrectDeps {
  prisma: PrismaClient;
  pm2: Pm2AppWrapper;
  audit: AuditLogger;
  /** Explicit adapter for isolated legacy unit fixtures only. Never a production default. */
  runResurrect?: ResurrectRunner;
  runtime?: AppRuntimeClient;
  docker?: { engine: DockerAppEngine; workers: AppWorkerControl; isCrashed(slug: string): Promise<boolean> };
}

export interface ResurrectInput {
  actorUserId: string;
}

export interface ResurrectResult {
  ok: boolean;
  resurrectedCount: number;
  /** Apps whose status moved to 'error' because PM2 forgot them. */
  reconciledToError: string[];
  /** PM2 process names that came back online. */
  online: string[];
  errorMessage?: string;
}

export class LifecycleResurrect {
  private readonly runResurrect?: ResurrectRunner;

  constructor(private readonly deps: ResurrectDeps) {
    this.runResurrect = deps.runResurrect;
  }

  async resurrect(input: ResurrectInput): Promise<ResurrectResult> {
    if (this.deps.docker) return this.restoreDocker(this.deps.docker);
    if (this.deps.runtime) return this.restoreProtected();
    if (!this.runResurrect) return { ok: false, resurrectedCount: 0, reconciledToError: [], online: [], errorMessage: 'runtime_not_ready' };
    // 1. Replay PM2's saved process list.
    let resurrectError: string | undefined;
    try {
      const out = await this.runResurrect();
      if (out.exitCode !== 0) {
        resurrectError = `pm2 resurrect exited ${out.exitCode}: ${truncate(out.stderr)}`;
      }
    } catch (err) {
      resurrectError = err instanceof Error ? err.message : String(err);
    }

    // 2. Snapshot PM2's view + DB's view.
    const [pm2Processes, candidates] = await Promise.all([
      this.deps.pm2.describe('all').catch(() => null), // some clients accept 'all'; fall back below
      this.deps.prisma.app.findMany({
        where: { status: { in: ['installing', 'running'] } },
        select: { id: true, slug: true, status: true },
      }),
    ]);

    const online = new Set<string>();
    if (pm2Processes) {
      online.add(pm2Processes.name);
    } else {
      // describe('all') wasn't supported by the client — fall back to list().
      const list = await this.deps.pm2['client' as keyof typeof this.deps.pm2 as never] as never;
      // Defensive: if there's no usable client, skip enrichment; reconciler
      // below still flips installing→error which is the worst-case correct
      // outcome.
      void list;
    }

    // Walk via the wrapper's describe(slug) once per row when we couldn't
    // enumerate them in one shot.
    if (pm2Processes === null) {
      for (const row of candidates) {
        const desc = await this.deps.pm2.describe(row.slug).catch(() => null);
        if (desc && desc.status === 'online') online.add(row.slug);
      }
    }

    const reconciledToError: string[] = [];
    for (const row of candidates) {
      if (online.has(row.slug)) continue;
      try {
        await this.deps.prisma.app.update({
          where: { id: row.id },
          data: { status: 'error' },
        });
        reconciledToError.push(row.slug);
        this.deps.audit.log({
          appId: row.id,
          appSlug: row.slug,
          action: 'status_change',
          actorUserId: input.actorUserId,
          result: 'partial',
          metadata: {
            boot_reconciliation: true,
            previous_status: row.status,
            new_status: 'error',
          },
        });
      } catch (err) {
        // Best-effort — log to stderr and keep going. We don't want one bad
        // row to block the rest of the recovery.
        process.stderr.write(
          `[resurrect] failed to reconcile slug=${row.slug}: ${err instanceof Error ? err.message : String(err)}\n`,
        );
      }
    }

    return {
      ok: !resurrectError,
      resurrectedCount: online.size,
      reconciledToError,
      online: [...online],
      errorMessage: resurrectError,
    };
  }

  private async restoreDocker({ engine, workers, isCrashed }: NonNullable<ResurrectDeps['docker']>): Promise<ResurrectResult> {
    const candidates = await this.deps.prisma.app.findMany({ where: { status: 'running' }, select: { slug: true } });
    const online: string[] = [];
    const failed: string[] = [];
    for (const { slug } of candidates) {
      try {
        if (await isCrashed(slug)) continue;
        const state = await engine.state(slug);
        if (state === 'missing') { failed.push(slug); continue; }
        // At boot the daemon may have already brought the containers up.
        if (state === 'stopped') await engine.resume(slug);
        if (state !== 'crashed') {
          await workers.startWorkers(slug);
          online.push(slug);
        }
      } catch { failed.push(slug); }
    }
    return {
      ok: failed.length === 0, resurrectedCount: online.length, online, reconciledToError: [],
      ...(failed.length ? { errorMessage: `docker_restore_failed:${failed.join(',')}` } : {}),
    };
  }

  private async restoreProtected(): Promise<ResurrectResult> {
    const runtime = this.deps.runtime!;
    const result: ResurrectResult = { ok: false, resurrectedCount: 0, reconciledToError: [], online: [] };
    const status = await runtime.status().catch(() => null);
    if (!status?.ready) return { ...result, errorMessage: 'runtime_not_ready' };
    const apps = await this.deps.prisma.app.findMany({ where: { status: 'running' }, select: { id: true, slug: true, status: true } });
    const failed: string[] = [];
    for (const app of apps) {
      try {
        await runtime.operations.run(app.slug, async () => {
          const current = await this.deps.prisma.app.findUnique({ where: { id: app.id }, select: { status: true } });
          if (current?.status !== 'running') return;
          const workers = await this.deps.prisma.backgroundWorker.findMany({ where: { appId: app.id }, orderBy: { declaredOrder: 'asc' } });
          const intended = [app.slug, ...workers.filter((row) => row.desiredState === 'running' && row.state !== 'crash_loop' && row.stateReason !== 'crash_loop').map((row) => `${app.slug}.worker.${row.name}`)];
          const names: string[] = [];
          for (const name of intended) if ((await this.deps.pm2.describe(name))?.status !== 'online') names.push(name);
          if (names.length) await runtime.request('start', { names }, await runtime.app(app.slug));
          result.online.push(app.slug);
        });
      } catch { failed.push(app.slug); }
    }
    result.resurrectedCount = result.online.length;
    result.ok = failed.length === 0;
    if (failed.length) result.errorMessage = `protected_restore_failed:${failed.join(',')}`;
    return result;
  }
}

function truncate(s: string): string {
  if (s.length <= 4096) return s;
  return s.slice(0, 4096) + '\n…(truncated)';
}
