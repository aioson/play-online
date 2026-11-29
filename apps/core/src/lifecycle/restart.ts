import type { PrismaClient } from '@prisma/client';

import type { AuditLogger } from '../audit/index.js';
import { readEcosystem } from '../pm2-wrapper/ecosystem-builder.js';
import type { Pm2AppWrapper } from '../pm2-wrapper/index.js';
import { probeHealth } from './healthcheck.js';
import {
  allowedSources,
  canTransition,
  type AppStatus,
  type RestartAction,
} from './state-machine.js';

// Restart / start / stop helpers. Thin orchestrators that wrap pm2 calls,
// keep apps row consistent, and emit audit. Used by tRPC routers (slice 8)
// and the CLI (slice 9).
//
// BR-RC-03: every action checks the current apps.status before touching PM2.
// An invalid transition produces an audit row with `metadata.invalid_transition`
// and returns ok=false without side effects.

export interface RestartDeps {
  prisma: PrismaClient;
  pm2: Pm2AppWrapper;
  audit: AuditLogger;
  /**
   * play-vivo (CAP-pv-app-workers) — who brings the app's workers up and down
   * with it. The worker supervisor fits here; without it, `installRoot` builds
   * the PM2 + `background_workers` control below. Without either, `stop` still
   * stops the workers (the wrapper stops every process of the app) and
   * `start` brings up only the app.
   */
  workers?: AppWorkerControl;
  /**
   * Root of `ecosystem/` and `logs/` — enables the default worker control and
   * lets `start` bring a stopped app up from its ecosystem.
   */
  installRoot?: string;
}

/** Workers that go up and down with the app (AC-pv-37). */
export interface AppWorkerControl {
  /**
   * Brings up (or restarts) the workers the owner wants running, never one in
   * crash-loop. Resolves with the names handed to PM2.
   */
  startWorkers(slug: string): Promise<string[]>;
  /** Stops every worker of the app as a requested stop. Resolves with the names stopped. */
  stopWorkers(slug: string): Promise<string[]>;
}

/** `background_workers.state` / `state_reason` written by the supervisor after 5 restarts in 60 s. */
const CRASH_LOOP = 'crash_loop';

/**
 * The default `AppWorkerControl`: reads the declared workers from
 * `background_workers`, rewrites them into the app's ecosystem and drives PM2.
 * A worker the owner keeps stopped (`desired_state = stopped`) or in
 * crash-loop stays down until the owner decides (RULE-pv-07).
 */
export function createPm2WorkerControl(deps: {
  prisma: PrismaClient;
  pm2: Pm2AppWrapper;
  installRoot: string;
}): AppWorkerControl {
  const rowsOf = async (slug: string) => {
    const app = await deps.prisma.app.findUnique({ where: { slug }, select: { id: true } });
    if (!app) return [];
    return deps.prisma.backgroundWorker.findMany({
      where: { appId: app.id },
      orderBy: { declaredOrder: 'asc' },
    });
  };

  return {
    async startWorkers(slug) {
      const rows = await rowsOf(slug);
      if (rows.length === 0) return [];
      const run = rows
        .filter(
          (row) =>
            row.desiredState === 'running' && row.state !== CRASH_LOOP && row.stateReason !== CRASH_LOOP,
        )
        .map((row) => row.name);
      const started = await deps.pm2.startWorkers({
        rootDir: deps.installRoot,
        slug,
        workers: rows.map((row) => ({ name: row.name, command: row.command, memory: row.memory })),
        run,
      });
      const ids = rows.filter((row) => started.includes(row.name)).map((row) => row.id);
      if (ids.length > 0) {
        await deps.prisma.backgroundWorker.updateMany({
          where: { id: { in: ids } },
          data: { state: 'running', stateReason: null, stateChangedAt: new Date() },
        });
      }
      return started;
    },

    async stopWorkers(slug) {
      const rows = await rowsOf(slug);
      const processes = await deps.pm2.workerProcesses(slug);
      const names = new Set([
        ...processes.map((worker) => worker.name),
        ...rows.filter((row) => row.state === 'running').map((row) => row.name),
      ]);
      const failed: string[] = [];
      for (const name of names) {
        try {
          await deps.pm2.stopWorker(slug, name);
        } catch {
          failed.push(name);
        }
      }
      const failedNames = new Set(failed);
      const ids = rows
        .filter((row) => row.state === 'running' && !failedNames.has(row.name))
        .map((row) => row.id);
      if (ids.length > 0) {
        await deps.prisma.backgroundWorker.updateMany({
          where: { id: { in: ids } },
          data: { state: 'stopped', stateReason: 'app_stopped', stateChangedAt: new Date() },
        });
      }
      if (failed.length > 0) {
        throw new Error(`failed to stop workers: ${failed.join(', ')}`);
      }
      return [...names];
    },
  };
}

/** Extra audit metadata an action reports about the app's workers. */
type WorkerMetadata = Record<string, unknown> | undefined;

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
  private readonly workers: AppWorkerControl | null;

  constructor(private readonly deps: RestartDeps) {
    this.workers =
      deps.workers ??
      (deps.installRoot
        ? createPm2WorkerControl({ prisma: deps.prisma, pm2: deps.pm2, installRoot: deps.installRoot })
        : null);
  }

  async restart(input: RestartInput): Promise<RestartResult> {
    return this.doAction('restart', input, async () => {
      await this.deps.pm2.restart(input.slug);
      return this.startWorkers(input.slug);
    });
  }

  async stop(input: Omit<RestartInput, 'healthcheck'>): Promise<RestartResult> {
    return this.doAction('stop', input, async () => {
      // Os workers param antes, como parada pedida — o supervisor não conta
      // isso como queda (AC-pv-37).
      const metadata = await this.stopWorkers(input.slug);
      await this.deps.pm2.stop(input.slug);
      await this.deps.prisma.app.update({
        where: { slug: input.slug },
        data: { status: 'stopped' },
      });
      return metadata;
    });
  }

  async start(input: RestartInput): Promise<RestartResult> {
    return this.doAction('start', input, async () => {
      await this.startFromEcosystem(input.slug);
      const metadata = await this.startWorkers(input.slug);
      await this.deps.prisma.app.update({
        where: { slug: input.slug },
        data: { status: 'running', lastStartedAt: new Date() },
      });
      return metadata;
    });
  }

  /**
   * SF-canal-repositorio-02 — `pm2 restart` reuses the environment of the first
   * start, so an app stopped during an upgrade would come back with the Play's
   * secrets: the boot repair (`repair-installed-apps.ts`) never starts a stopped
   * app. Only a start from the ecosystem rereads it.
   */
  private async startFromEcosystem(slug: string): Promise<void> {
    const { installRoot } = this.deps;
    const env = installRoot ? readEcosystem(installRoot, slug)?.apps[0]?.env : undefined;
    if (!installRoot || !env) {
      await this.deps.pm2.restart(slug);
      return;
    }
    const applied = await this.deps.pm2.applyEnv({ slug, rootDir: installRoot, env });
    if (!applied.ok) throw new Error(applied.errorMessage);
  }

  /**
   * Um worker que não sobe não desfaz o app que já subiu: o resultado vira
   * `partial` com o erro na auditoria.
   */
  private async startWorkers(slug: string): Promise<WorkerMetadata> {
    if (!this.workers) return undefined;
    try {
      const started = await this.workers.startWorkers(slug);
      return started.length > 0 ? { workers_started: started } : undefined;
    } catch (err) {
      return { workers_error: err instanceof Error ? err.message : String(err) };
    }
  }

  private async stopWorkers(slug: string): Promise<WorkerMetadata> {
    if (!this.workers) return undefined;
    try {
      const stopped = await this.workers.stopWorkers(slug);
      return stopped.length > 0 ? { workers_stopped: stopped } : undefined;
    } catch (err) {
      return { workers_error: err instanceof Error ? err.message : String(err) };
    }
  }

  private async doAction(
    action: RestartAction,
    input: RestartInput,
    op: () => Promise<WorkerMetadata | void>,
  ): Promise<RestartResult> {
    const app = await this.deps.prisma.app.findUnique({
      where: { slug: input.slug },
      select: { id: true, slug: true, status: true },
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

    // BR-RC-03 — reject invalid state machine transitions before touching PM2.
    const currentStatus = app.status as AppStatus;
    if (!canTransition(currentStatus, action)) {
      const allowed = allowedSources(action).join(', ');
      const errorMessage =
        `invalid state transition: cannot ${action} app in status '${currentStatus}' ` +
        `(allowed sources for ${action}: ${allowed})`;
      this.deps.audit.log({
        appId: app.id,
        appSlug: app.slug,
        action,
        actorUserId: input.actorUserId,
        result: 'fail',
        errorMessage,
        metadata: {
          invalid_transition: true,
          from_status: currentStatus,
          allowed_sources: allowedSources(action),
        },
      });
      return { ok: false, slug: app.slug, errorMessage };
    }

    let workerMetadata: WorkerMetadata;
    try {
      workerMetadata = (await op()) ?? undefined;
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

    const metadata = {
      ...(healthy !== undefined ? { healthcheck_healthy: healthy } : {}),
      ...workerMetadata,
    };
    const partial = healthy === false || workerMetadata?.workers_error !== undefined;
    this.deps.audit.log({
      appId: app.id,
      appSlug: app.slug,
      action,
      actorUserId: input.actorUserId,
      result: partial ? 'partial' : 'success',
      metadata: Object.keys(metadata).length > 0 ? metadata : undefined,
    });

    return { ok: true, slug: app.slug, healthy };
  }
}
