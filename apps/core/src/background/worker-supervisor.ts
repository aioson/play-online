// play-vivo Phase 4 — the supervisor of the apps' declared workers
// (CAP-pv-app-workers, AC-pv-37, AC-pv-38, AC-pv-39, RULE-pv-07).
//
// - `watch()` subscribes to the PM2 bus. Every exit nobody asked for feeds
//   the crash policy (5 in 60 s, `crash-policy.ts`, unchanged); on the fifth
//   the worker is stopped, its row goes to `crash_loop` and the transition is
//   audited as `crash_loop_triggered`. A stop the Play asked for (owner action,
//   app stop, crash-loop stop) never counts.
// - `startWorkers` / `stopWorkers` are the `AppWorkerControl` the lifecycle
//   restart uses, so the app and its workers go up and down together.
// - `restart`, `start` (religar), `stop` and `keepStopped` are the owner's
//   actions, each audited as `background_owner_action` (AC-pv-45); `list` and
//   `logs` back the Workers tab.
// - `crashLoopItems` is the worker part of "Precisa de você": derived from the
//   rows, so "Religar" or "Manter parado" clears it.

import type { PrismaClient } from '@prisma/client';

import type { AuditEvent } from '../audit/types.js';
import { readAppLogs, type ReadAppLogsResult } from '../api/log-reader.js';
import { CrashPolicy } from '../pm2-wrapper/crash-policy.js';
import { workerNameFromProcess, workerProcessName } from '../pm2-wrapper/ecosystem-builder.js';
import type { Pm2ProcessEvent } from '../pm2-wrapper/client.js';
import type { Pm2AppWrapper } from '../pm2-wrapper/wrapper.js';
import { createPm2WorkerControl, type AppWorkerControl } from '../lifecycle/restart.js';

import { ATTENTION_KIND_ACTIONS, type AttentionItem } from './attention.js';
import { AppNotFoundError } from './limits.js';

export const CRASH_LOOP = 'crash_loop';
export const OWNER_STOPPED_REASON = 'owner_stopped';
export const KEPT_STOPPED_REASON = 'kept_stopped';

const WORKER_INFIX = '.worker.';
const SYSTEM_ACTOR = 'system';
/** How long a stop the Play asked for may take to show up as an exit. */
const EXPECTED_STOP_MS = 30_000;
const DEFAULT_LOG_LINES = 200;
const MAX_LOG_LINES = 500;
const LOG_MAX_BYTES = 256 * 1024;

export type WorkerAction = 'restart' | 'start' | 'stop' | 'keep_stopped';
export type WorkerState = 'running' | 'stopped' | 'crash_loop';

export class WorkerNotFoundError extends Error {
  constructor(slug: string, name: string) {
    super(`worker ${name} not found in app ${slug}`);
    this.name = 'WorkerNotFoundError';
  }
}

export interface WorkerRow {
  name: string;
  command: string;
  /** Declared PM2 memory ceiling (`256M`). */
  memory: string;
  /** Resident memory PM2 reports, `null` while the process is down. */
  memoryBytes: number | null;
  restarts: number;
  state: WorkerState;
  stateReason: string | null;
  desiredState: string;
  stateChangedAt: string | null;
}

export interface WorkerLogs {
  name: string;
  /** The last lines: stdout first, then stderr marked `[stderr]`. */
  lines: string[];
  missing: boolean;
}

/** What the supervisor needs of the PM2 wrapper (tests hand in a fake). */
export type WorkerPm2 = Pick<
  Pm2AppWrapper,
  'workerProcesses' | 'startWorkers' | 'stopWorker' | 'onProcessEvent'
>;

export type WorkerSupervisorPrisma = Pick<PrismaClient, 'app' | 'backgroundWorker'>;

export interface WorkerSupervisorOptions {
  prisma: WorkerSupervisorPrisma;
  pm2: WorkerPm2;
  audit: { log(event: AuditEvent): void };
  installRoot: string;
  crashPolicy?: CrashPolicy;
  now?: () => Date;
  readLogs?: typeof readAppLogs;
  containerLogs?: (slug: string, name: string, lines: number) => Promise<WorkerLogs>;
  containerMemory?: (slug: string, workers: string[]) => Promise<Record<string, number>>;
  onError?: (err: unknown, context: string) => void;
}

export interface WorkerActionInput {
  slug: string;
  name: string;
  actorUserId: string;
  auditMetadata?: Record<string, unknown>;
}

/** `<slug>.worker.<name>` → `{ slug, name }`; `null` for an app's own process. */
export function parseWorkerProcess(processName: string): { slug: string; name: string } | null {
  const at = processName.indexOf(WORKER_INFIX);
  if (at <= 0) return null;
  const slug = processName.slice(0, at);
  const name = workerNameFromProcess(slug, processName);
  return name ? { slug, name } : null;
}

export class WorkerSupervisor implements AppWorkerControl {
  private readonly prisma: WorkerSupervisorPrisma;
  private readonly pm2: WorkerPm2;
  private readonly audit: { log(event: AuditEvent): void };
  private readonly installRoot: string;
  private readonly policy: CrashPolicy;
  private readonly now: () => Date;
  private readonly readLogs: typeof readAppLogs;
  private readonly containerLogs?: WorkerSupervisorOptions['containerLogs'];
  private readonly containerMemory?: WorkerSupervisorOptions['containerMemory'];
  private readonly onError: (err: unknown, context: string) => void;
  private readonly control: AppWorkerControl;
  /** Process name → epoch ms until which its exit is a stop we asked for. */
  private readonly expectedStops = new Map<string, number>();
  private unsubscribe: (() => void) | null = null;
  private pending: Promise<void> = Promise.resolve();

  constructor(opts: WorkerSupervisorOptions) {
    this.prisma = opts.prisma;
    this.pm2 = opts.pm2;
    this.audit = opts.audit;
    this.installRoot = opts.installRoot;
    this.now = opts.now ?? (() => new Date());
    this.policy = opts.crashPolicy ?? new CrashPolicy({ now: () => this.now().getTime() });
    this.readLogs = opts.readLogs ?? readAppLogs;
    this.containerLogs = opts.containerLogs;
    this.containerMemory = opts.containerMemory;
    this.onError = opts.onError ?? ((err, context) => console.error(`[worker-supervisor] ${context}:`, err));
    this.control = createPm2WorkerControl({
      prisma: opts.prisma as PrismaClient,
      pm2: opts.pm2 as Pm2AppWrapper,
      installRoot: opts.installRoot,
    });
  }

  // ── PM2 bus ────────────────────────────────────────────────────────────

  /** Subscribes to the PM2 bus once; a client without events only logs. */
  async watch(): Promise<void> {
    if (this.unsubscribe) return;
    try {
      this.unsubscribe = await this.pm2.onProcessEvent((event) => {
        this.pending = this.pending.then(() => this.handleEvent(event)).catch((err) => this.onError(err, 'event'));
      });
    } catch (err) {
      this.onError(err, 'watch');
    }
  }

  async close(): Promise<void> {
    this.unsubscribe?.();
    this.unsubscribe = null;
    await this.pending;
  }

  /** Waits for the events already received (tests and shutdown). */
  idle(): Promise<void> {
    return this.pending;
  }

  async handleEvent(event: Pm2ProcessEvent): Promise<void> {
    if (event.event !== 'exit') return;
    if (event.manually) {
      // The requested stop showed up as such: nothing left to expect.
      this.expectedStops.delete(event.name);
      return;
    }
    const worker = parseWorkerProcess(event.name);
    if (!worker) return;
    const expectedUntil = this.expectedStops.get(event.name);
    if (expectedUntil !== undefined) {
      this.expectedStops.delete(event.name);
      if (expectedUntil >= this.now().getTime()) return;
    }
    const outcome = this.policy.recordRestart(event.name);
    if (outcome.crashLoop) await this.tripCrashLoop(worker.slug, worker.name, outcome.restartCount60s);
  }

  private async tripCrashLoop(slug: string, name: string, restarts60s: number): Promise<void> {
    await this.stopProcess(slug, name).catch((err) => this.onError(err, `stop ${slug}/${name}`));
    const found = await this.findWorker(slug, name).catch(() => null);
    if (found) {
      await this.prisma.backgroundWorker.update({
        where: { id: found.row.id },
        data: { state: CRASH_LOOP, stateReason: CRASH_LOOP, stateChangedAt: this.now() },
      });
    }
    this.audit.log({
      ...(found ? { appId: found.appId } : {}),
      appSlug: slug,
      action: 'crash_loop_triggered',
      actorUserId: SYSTEM_ACTOR,
      result: 'success',
      metadata: {
        object: 'worker',
        objectKey: name,
        process: workerProcessName(slug, name),
        restarts_60s: restarts60s,
      },
    });
  }

  // ── AppWorkerControl (lifecycle restart) ───────────────────────────────

  async startWorkers(slug: string): Promise<string[]> {
    const started = await this.control.startWorkers(slug);
    for (const name of started) this.forget(slug, name);
    return started;
  }

  async stopWorkers(slug: string): Promise<string[]> {
    const processes = await this.pm2.workerProcesses(slug);
    for (const worker of processes) this.expectStop(slug, worker.name);
    return this.control.stopWorkers(slug);
  }

  // ── Workers tab ────────────────────────────────────────────────────────

  async list(slug: string): Promise<WorkerRow[]> {
    const app = await this.findApp(slug);
    const [rows, processes] = await Promise.all([
      this.prisma.backgroundWorker.findMany({ where: { appId: app.id }, orderBy: { declaredOrder: 'asc' } }),
      this.pm2.workerProcesses(slug),
    ]);
    const byName = new Map(processes.map((worker) => [worker.name, worker.process]));
    const running = processes.filter(({ process }) => process.status === 'online').map(({ name }) => name);
    const memory = await this.containerMemory?.(slug, running).catch((): Record<string, number> => ({})) ?? {};
    return rows.map((row) => {
      const process = byName.get(row.name);
      const up = process?.status === 'online' || process?.status === 'launching';
      const state: WorkerState = row.state === CRASH_LOOP ? CRASH_LOOP : up ? 'running' : 'stopped';
      return {
        name: row.name,
        command: row.command,
        memory: row.memory,
        memoryBytes: up ? memory[row.name] ?? process?.memoryBytes ?? null : null,
        restarts: process?.restartTime ?? 0,
        state,
        stateReason: row.stateReason,
        desiredState: row.desiredState,
        stateChangedAt: row.stateChangedAt ? row.stateChangedAt.toISOString() : null,
      };
    });
  }

  async logs(slug: string, name: string, lines = DEFAULT_LOG_LINES): Promise<WorkerLogs> {
    await this.findWorker(slug, name);
    const count = Math.min(Math.max(Math.trunc(lines) || DEFAULT_LOG_LINES, 1), MAX_LOG_LINES);
    if (this.containerLogs) return this.containerLogs(slug, name, count);
    const result: ReadAppLogsResult = await this.readLogs({
      slug,
      process: name,
      streams: ['stdout', 'stderr'],
      installRoot: this.installRoot,
      maxBytes: LOG_MAX_BYTES,
    });
    const all: string[] = [];
    for (const chunk of result.chunks) {
      const prefix = chunk.stream === 'stderr' ? '[stderr] ' : '';
      for (const line of chunk.content.split(/\r?\n/)) {
        if (line !== '') all.push(prefix + line);
      }
    }
    return { name, lines: all.slice(-count), missing: result.chunks.every((chunk) => chunk.missing) };
  }

  /** "Precisa de você": one item per worker the crash policy stopped. */
  async crashLoopItems(): Promise<AttentionItem[]> {
    const rows = await this.prisma.backgroundWorker.findMany({
      where: { state: CRASH_LOOP },
      include: { app: { select: { slug: true } } },
      orderBy: { id: 'asc' },
    });
    return rows.map((row) => ({
      kind: 'worker_crash_loop' as const,
      target: row.name,
      actions: [...ATTENTION_KIND_ACTIONS.worker_crash_loop],
      appSlug: row.app.slug,
      since: row.stateChangedAt ?? row.updatedAt,
    }));
  }

  // ── Owner actions ──────────────────────────────────────────────────────

  /** Reinicia; on a stopped or crash-looped worker it is the same as religar. */
  restart(input: WorkerActionInput): Promise<void> {
    return this.bringUp(input, 'restart');
  }

  /** Religar: clears the crash count; if it falls 5 times in 60 s again, it stops again. */
  start(input: WorkerActionInput): Promise<void> {
    return this.bringUp(input, 'start');
  }

  async stop(input: WorkerActionInput): Promise<void> {
    const found = await this.findWorker(input.slug, input.name);
    await this.stopProcess(input.slug, input.name);
    this.policy.reset(workerProcessName(input.slug, input.name));
    await this.setState(found.row.id, 'stopped', 'stopped', OWNER_STOPPED_REASON);
    this.auditOwner(input, found, 'stop', found.row.state);
  }

  /** Manter parado: the crash-looped worker stays down and leaves "Precisa de você". */
  async keepStopped(input: WorkerActionInput): Promise<void> {
    const found = await this.findWorker(input.slug, input.name);
    await this.stopProcess(input.slug, input.name).catch(() => undefined);
    this.policy.reset(workerProcessName(input.slug, input.name));
    await this.setState(found.row.id, 'stopped', 'stopped', KEPT_STOPPED_REASON);
    this.auditOwner(input, found, 'keep_stopped', found.row.state);
  }

  private async bringUp(input: WorkerActionInput, action: 'restart' | 'start'): Promise<void> {
    const found = await this.findWorker(input.slug, input.name);
    const rows = await this.prisma.backgroundWorker.findMany({
      where: { appId: found.appId },
      orderBy: { declaredOrder: 'asc' },
    });
    this.forget(input.slug, input.name);
    await this.pm2.startWorkers({
      rootDir: this.installRoot,
      slug: input.slug,
      workers: rows.map((row) => ({ name: row.name, command: row.command, memory: row.memory })),
      run: [input.name],
    });
    await this.setState(found.row.id, 'running', 'running', null);
    this.auditOwner(input, found, action, found.row.state);
  }

  // ── helpers ────────────────────────────────────────────────────────────

  /** A worker coming up starts with a clean count and no pending stop. */
  private forget(slug: string, name: string): void {
    const process = workerProcessName(slug, name);
    this.policy.reset(process);
    this.expectedStops.delete(process);
  }

  private expectStop(slug: string, name: string): void {
    this.expectedStops.set(workerProcessName(slug, name), this.now().getTime() + EXPECTED_STOP_MS);
  }

  private async stopProcess(slug: string, name: string): Promise<void> {
    this.expectStop(slug, name);
    await this.pm2.stopWorker(slug, name);
  }

  private async setState(id: bigint, desiredState: string, state: string, stateReason: string | null): Promise<void> {
    await this.prisma.backgroundWorker.update({
      where: { id },
      data: { desiredState, state, stateReason, stateChangedAt: this.now() },
    });
  }

  private async findApp(slug: string): Promise<{ id: bigint }> {
    const app = await this.prisma.app.findUnique({ where: { slug }, select: { id: true } });
    if (!app) throw new AppNotFoundError(slug);
    return app;
  }

  private async findWorker(slug: string, name: string) {
    const app = await this.findApp(slug);
    const row = await this.prisma.backgroundWorker.findFirst({ where: { appId: app.id, name } });
    if (!row) throw new WorkerNotFoundError(slug, name);
    return { appId: app.id, row };
  }

  private auditOwner(
    input: WorkerActionInput,
    found: { appId: bigint; row: { id: bigint; name: string; command: string } },
    action: WorkerAction,
    previousState: string,
  ): void {
    this.audit.log({
      appId: found.appId,
      appSlug: input.slug,
      action: 'background_owner_action',
      actorUserId: input.actorUserId,
      result: 'success',
      metadata: {
        ...(input.auditMetadata ?? {}),
        object: 'worker',
        objectKey: found.row.name,
        workerId: found.row.id.toString(),
        command: found.row.command,
        action,
        previousState,
      },
    });
  }
}
