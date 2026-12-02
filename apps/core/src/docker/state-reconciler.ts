import { spawn, type ChildProcess } from 'node:child_process';
import { createInterface } from 'node:readline';

import type { PrismaClient } from '@prisma/client';

import type { AuditLogger } from '../audit/index.js';
import { CrashPolicy } from '../pm2-wrapper/crash-policy.js';
import { APP_LABEL, appResourceNames, ROLE_LABEL } from './app-engine.js';
import type { DockerCommandRunner } from './types.js';

// play-desktop-vps-bridge (CAP-pdvb-engine, AC-pdvb-02, RULE-pdvb-21) — the
// reconciler listens to the daemon's events for the apps' containers. Docker
// restarts a fallen app by itself (`unless-stopped`); every fall goes through
// the crash policy of the PM2 engine, and the fifth in 60 s parks the app:
// restart off, container stopped, `crash_loop` on its runtime row. A start
// asked for by the person clears the mark.
//
// It never decides what an app's state is: `GET /apps` and the panel read the
// engine live. It only keeps the record in step with what Docker did.

export interface DockerEvent {
  status?: string;
  Action?: string;
  Actor?: { ID?: string; Attributes?: Record<string, string> };
}

export interface StateReconcilerDeps {
  docker: DockerCommandRunner;
  prisma: PrismaClient;
  audit?: AuditLogger;
  policy?: CrashPolicy;
  /** Opens the event stream; injectable so the tests feed events by hand. */
  openEvents?: () => ChildProcess;
  log?: (line: string) => void;
}

export class DockerStateReconciler {
  private readonly policy: CrashPolicy;
  private child: ChildProcess | null = null;
  private stopped = false;
  private retryTimer: NodeJS.Timeout | null = null;
  private readonly expectedStops = new Map<string, NodeJS.Timeout>();

  constructor(private readonly deps: StateReconcilerDeps) {
    this.policy = deps.policy ?? new CrashPolicy();
  }

  /** Follows the event stream until `close()`, reopening it if the daemon drops it. */
  watch(): void {
    if (this.stopped || this.child) return;
    const open = this.deps.openEvents ?? (() => spawn('docker', [
      'events',
      '--filter', 'type=container',
      '--filter', `label=${ROLE_LABEL}=app`,
      '--filter', 'event=die',
      '--format', '{{json .}}',
    ], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }));
    const child = open();
    this.child = child;
    if (child.stdout) {
      createInterface({ input: child.stdout }).on('line', (line) => {
        let event: DockerEvent;
        try {
          event = JSON.parse(line) as DockerEvent;
        } catch {
          return;
        }
        void this.handle(event).catch((err: unknown) => this.log(`event not reconciled: ${String(err)}`));
      });
    }
    child.on('close', () => {
      this.child = null;
      if (!this.stopped) this.retryTimer = setTimeout(() => this.watch(), 5_000).unref();
    });
    child.on('error', () => undefined);
  }

  close(): void {
    this.stopped = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.child?.kill();
    this.child = null;
    for (const timeout of this.expectedStops.values()) clearTimeout(timeout);
    this.expectedStops.clear();
  }

  /** A stop requested by the core can also leave exit code 137 if the grace period expires. */
  expectStop(containerId: string): () => void {
    const forget = () => {
      clearTimeout(this.expectedStops.get(containerId));
      this.expectedStops.delete(containerId);
    };
    forget();
    this.expectedStops.set(containerId, setTimeout(forget, 90_000).unref());
    return forget;
  }

  /** One `die` of an app's container. */
  async handle(event: DockerEvent): Promise<'ignored' | 'counted' | 'parked'> {
    const action = event.Action ?? event.status;
    const slug = event.Actor?.Attributes?.[APP_LABEL];
    if (action !== 'die' || !slug) return 'ignored';
    const containerId = event.Actor?.ID;
    const expected = containerId ? this.expectedStops.get(containerId) : undefined;
    if (expected && containerId) {
      clearTimeout(expected);
      this.expectedStops.delete(containerId);
      return 'ignored';
    }
    // A stop the person asked for exits 143 (SIGTERM) and is not a fall.
    const exitCode = Number(event.Actor?.Attributes?.['exitCode'] ?? NaN);
    if (exitCode === 0 || exitCode === 143) return 'ignored';

    const outcome = this.policy.recordRestart(slug);
    const app = await this.deps.prisma.app.findUnique({ where: { slug }, select: { id: true } });
    if (app) {
      await this.deps.prisma.appRuntime.updateMany({
        where: { appId: app.id },
        data: { restartCount60s: outcome.restartCount60s, lastSeen: new Date() },
      });
    }
    if (!outcome.crashLoop) return 'counted';

    const { container } = appResourceNames(slug);
    await this.deps.docker.run(['update', '--restart', 'no', container], { timeoutMs: 30_000 }).catch(() => undefined);
    await this.deps.docker.run(['stop', '--time', '5', container], { timeoutMs: 30_000 }).catch(() => undefined);
    if (app) {
      await this.deps.prisma.appRuntime.updateMany({
        where: { appId: app.id },
        data: { crashState: 'crash_loop', lastCrashError: `exited ${Number.isNaN(exitCode) ? '?' : exitCode} five times in 60 s` },
      });
      this.deps.audit?.log({
        appId: app.id,
        appSlug: slug,
        action: 'crash_loop_triggered',
        actorUserId: 'system',
        result: 'success',
        metadata: { restart_count_60s: outcome.restartCount60s, engine: 'docker' },
      });
    }
    return 'parked';
  }

  /** Whether an app is parked by a crash loop. */
  async isCrashed(slug: string): Promise<boolean> {
    if (this.policy.isInCrashLoop(slug)) return true;
    const app = await this.deps.prisma.app.findUnique({
      where: { slug },
      select: { runtime: { select: { crashState: true } } },
    });
    return app?.runtime?.crashState === 'crash_loop';
  }

  /** The person started the app again: the count starts over. */
  async clear(slug: string): Promise<void> {
    this.policy.reset(slug);
    const app = await this.deps.prisma.app.findUnique({ where: { slug }, select: { id: true } });
    if (app) {
      await this.deps.prisma.appRuntime.updateMany({
        where: { appId: app.id },
        data: { crashState: 'ok', restartCount60s: 0, lastCrashError: null },
      });
    }
  }

  private log(line: string): void {
    (this.deps.log ?? ((text: string) => console.warn(`[docker-reconciler] ${text}`)))(line);
  }
}
