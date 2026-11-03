// Declaration sync (play-vivo, CAP-pv-manifest-declarations, AC-pv-26,
// RULE-pv-04, RULE-pv-06).
//
// `DeclarationSync.sync` makes an app's rows in `background_schedules` match
// what its manifest declares: a new schedule is created, a removed one is
// deleted (its runs stay in the history — `background_runs.schedule_id` is
// `SetNull`) and a changed one is updated. The owner's adjustment survives:
// timezone and the missed / overlap policies only follow the declaration when
// the declaration itself changed them (compared with the previous manifest);
// a pause by the owner is never touched. After the sync the per-app limits are
// recalculated in declared order (BR-pv-13).
//
// Workers (CAP-pv-app-workers, Phase 4) follow the same diff in
// `background_workers`: a new worker is created wanting to run, a removed one
// is deleted (the caller removes its PM2 process) and a changed command or
// memory is updated. The owner's "keep stopped" (`desired_state`) and what the
// supervisor observed (`state`, e.g. `crash_loop`) are never touched by a
// sync.
//
// Queues (CAP-pv-app-queues, Phase 5) follow it in `background_queues`: a new
// queue is created consuming, a removed one is deleted with its items (Cascade)
// and a changed consumer is updated. The owner's pause is never touched.

import type { PrismaClient } from '@prisma/client';

import { nextOccurrences, parseSchedule } from '@aioson-play-online/shared';

import type { ManifestDeclarations } from '../lifecycle/manifest.js';

export type ScheduleDeclarationInput = ManifestDeclarations['schedules'][number];
export type WorkerDeclarationInput = ManifestDeclarations['workers'][number];
export type QueueDeclarationInput = ManifestDeclarations['queues'][number];

/** Unique key of an app schedule: `app:<app id>:<declared name>`. */
export function appScheduleKey(appId: string, name: string): string {
  return `app:${appId}:${name}`;
}

/** The stored row fields the sync reads and writes. */
export interface StoredAppSchedule {
  id: string;
  name: string;
  route: string | null;
  method: string;
  cron: string;
  every: string | null;
  timezone: string;
  timeoutSeconds: number;
  missedPolicy: string;
  overlapPolicy: string;
  declaredOrder: number;
}

export interface AppScheduleFields {
  route: string;
  method: string;
  cron: string;
  every: string | null;
  timezone: string;
  timeoutSeconds: number;
  missedPolicy: string;
  overlapPolicy: string;
  declaredOrder: number;
}

export interface AppScheduleCreate extends AppScheduleFields {
  scheduleKey: string;
  name: string;
  nextRunAt: Date | null;
}

export interface AppScheduleUpdate {
  id: string;
  data: Partial<AppScheduleFields> & { nextRunAt?: Date | null; lastScheduledFor?: Date | null };
}

export interface DeclarationSyncPlan {
  create: AppScheduleCreate[];
  update: AppScheduleUpdate[];
  /** Ids of the rows whose declaration is gone. */
  remove: string[];
}

export interface DeclarationSyncResult {
  created: string[];
  updated: string[];
  removed: string[];
  /** Worker names, present when the declaration carried `workers` and the store keeps them. */
  workers?: WorkerSyncResult;
  /** Queue names, present when the declaration carried `queues` and the store keeps them. */
  queues?: QueueSyncResult;
}

/** The stored queue fields the sync reads and writes. */
export interface StoredAppQueue {
  id: string;
  name: string;
  consumerKind: string;
  consumerTarget: string;
  declaredOrder: number;
}

export interface AppQueueFields {
  consumerKind: 'route' | 'worker';
  consumerTarget: string;
  declaredOrder: number;
}

export interface AppQueueCreate extends AppQueueFields {
  name: string;
}

export interface QueueSyncPlan {
  create: AppQueueCreate[];
  update: { id: string; name: string; data: Partial<AppQueueFields> }[];
  /** Rows whose declaration is gone; their items go with them. */
  remove: { id: string; name: string }[];
}

export interface QueueSyncResult {
  created: string[];
  /** Queues whose consumer changed. */
  changed: string[];
  removed: string[];
}

/** The stored worker fields the sync reads and writes. */
export interface StoredAppWorker {
  id: string;
  name: string;
  command: string;
  memory: string;
  source: string;
  declaredOrder: number;
}

export interface AppWorkerFields {
  command: string;
  memory: string;
  source: string;
  declaredOrder: number;
}

export interface AppWorkerCreate extends AppWorkerFields {
  name: string;
}

export interface WorkerSyncPlan {
  create: AppWorkerCreate[];
  update: { id: string; name: string; data: Partial<AppWorkerFields> }[];
  /** Rows whose declaration is gone. */
  remove: { id: string; name: string }[];
}

export interface WorkerSyncResult {
  created: string[];
  /** Workers whose command or memory changed — their process must be rebuilt. */
  changed: string[];
  removed: string[];
}

function sameDeclarationField<K extends keyof ScheduleDeclarationInput>(
  previous: ScheduleDeclarationInput | undefined,
  next: ScheduleDeclarationInput,
  key: K,
): boolean {
  return previous !== undefined && previous[key] === next[key];
}

function nextRunFor(cron: string, timezone: string, now: Date): Date | null {
  try {
    return nextOccurrences(parseSchedule({ cron, timezone }), 1, now)[0] ?? null;
  } catch {
    return null;
  }
}

/**
 * Pure diff between the stored rows and the declaration. `previous` is the
 * declaration of the manifest being replaced; without it every stored
 * timezone and policy is treated as the owner's and kept.
 */
export function planDeclarationSync(input: {
  appId: string;
  stored: readonly StoredAppSchedule[];
  declared: readonly ScheduleDeclarationInput[];
  previous?: readonly ScheduleDeclarationInput[] | null;
  now: Date;
}): DeclarationSyncPlan {
  const storedByName = new Map(input.stored.map((row) => [row.name, row]));
  const previousByName = new Map((input.previous ?? []).map((decl) => [decl.name, decl]));
  const declaredNames = new Set(input.declared.map((decl) => decl.name));
  const plan: DeclarationSyncPlan = { create: [], update: [], remove: [] };

  input.declared.forEach((decl, order) => {
    const row = storedByName.get(decl.name);
    if (!row) {
      plan.create.push({
        scheduleKey: appScheduleKey(input.appId, decl.name),
        name: decl.name,
        route: decl.route,
        method: decl.method,
        cron: decl.cron,
        every: decl.every,
        timezone: decl.timezone,
        timeoutSeconds: decl.timeout,
        missedPolicy: decl.missed,
        overlapPolicy: decl.overlap,
        declaredOrder: order,
        nextRunAt: nextRunFor(decl.cron, decl.timezone, input.now),
      });
      return;
    }

    const previous = previousByName.get(decl.name);
    const data: AppScheduleUpdate['data'] = {};
    if (row.route !== decl.route) data.route = decl.route;
    if (row.method !== decl.method) data.method = decl.method;
    if (row.cron !== decl.cron) data.cron = decl.cron;
    if ((row.every ?? null) !== decl.every) data.every = decl.every;
    if (row.timeoutSeconds !== decl.timeout) data.timeoutSeconds = decl.timeout;
    if (row.declaredOrder !== order) data.declaredOrder = order;
    // Owner-adjustable fields: only a change in the declaration overrides them.
    if (previous && !sameDeclarationField(previous, decl, 'timezone') && row.timezone !== decl.timezone) {
      data.timezone = decl.timezone;
    }
    if (previous && !sameDeclarationField(previous, decl, 'missed') && row.missedPolicy !== decl.missed) {
      data.missedPolicy = decl.missed;
    }
    if (previous && !sameDeclarationField(previous, decl, 'overlap') && row.overlapPolicy !== decl.overlap) {
      data.overlapPolicy = decl.overlap;
    }
    if (data.cron !== undefined || data.timezone !== undefined) {
      // A new expression starts from now: occurrences of the old one are not caught up.
      data.lastScheduledFor = input.now;
      data.nextRunAt = nextRunFor(data.cron ?? row.cron, data.timezone ?? row.timezone, input.now);
    }
    if (Object.keys(data).length > 0) plan.update.push({ id: row.id, data });
  });

  for (const row of input.stored) {
    if (!declaredNames.has(row.name)) plan.remove.push(row.id);
  }
  return plan;
}

/**
 * Pure diff between the stored workers and the declaration. Only declared
 * fields are compared; desired state and observed state stay with the owner
 * and the supervisor.
 */
export function planWorkerSync(input: {
  stored: readonly StoredAppWorker[];
  declared: readonly WorkerDeclarationInput[];
}): WorkerSyncPlan {
  const storedByName = new Map(input.stored.map((row) => [row.name, row]));
  const declaredNames = new Set(input.declared.map((decl) => decl.name));
  const plan: WorkerSyncPlan = { create: [], update: [], remove: [] };

  input.declared.forEach((decl, order) => {
    const row = storedByName.get(decl.name);
    if (!row) {
      plan.create.push({
        name: decl.name,
        command: decl.command,
        memory: decl.memory,
        source: decl.source,
        declaredOrder: order,
      });
      return;
    }
    const data: Partial<AppWorkerFields> = {};
    if (row.command !== decl.command) data.command = decl.command;
    if (row.memory !== decl.memory) data.memory = decl.memory;
    if (row.source !== decl.source) data.source = decl.source;
    if (row.declaredOrder !== order) data.declaredOrder = order;
    if (Object.keys(data).length > 0) plan.update.push({ id: row.id, name: row.name, data });
  });

  for (const row of input.stored) {
    if (!declaredNames.has(row.name)) plan.remove.push({ id: row.id, name: row.name });
  }
  return plan;
}

/** `route` + path or `worker` + name, as stored in `background_queues`. */
export function queueConsumerFields(decl: QueueDeclarationInput): Pick<AppQueueFields, 'consumerKind' | 'consumerTarget'> {
  return decl.consumer.kind === 'route'
    ? { consumerKind: 'route', consumerTarget: decl.consumer.route }
    : { consumerKind: 'worker', consumerTarget: decl.consumer.worker };
}

/** Pure diff between the stored queues and the declaration; the owner's pause stays. */
export function planQueueSync(input: {
  stored: readonly StoredAppQueue[];
  declared: readonly QueueDeclarationInput[];
}): QueueSyncPlan {
  const storedByName = new Map(input.stored.map((row) => [row.name, row]));
  const declaredNames = new Set(input.declared.map((decl) => decl.name));
  const plan: QueueSyncPlan = { create: [], update: [], remove: [] };

  input.declared.forEach((decl, order) => {
    const consumer = queueConsumerFields(decl);
    const row = storedByName.get(decl.name);
    if (!row) {
      plan.create.push({ name: decl.name, ...consumer, declaredOrder: order });
      return;
    }
    const data: Partial<AppQueueFields> = {};
    if (row.consumerKind !== consumer.consumerKind) data.consumerKind = consumer.consumerKind;
    if (row.consumerTarget !== consumer.consumerTarget) data.consumerTarget = consumer.consumerTarget;
    if (row.declaredOrder !== order) data.declaredOrder = order;
    if (Object.keys(data).length > 0) plan.update.push({ id: row.id, name: row.name, data });
  });

  for (const row of input.stored) {
    if (!declaredNames.has(row.name)) plan.remove.push({ id: row.id, name: row.name });
  }
  return plan;
}

export interface DeclarationStore {
  listAppSchedules(appId: string): Promise<StoredAppSchedule[]>;
  /** Applies the plan atomically. Deleting a schedule keeps its runs (`schedule_id` set to null). */
  apply(appId: string, plan: DeclarationSyncPlan): Promise<{ createdIds: string[] }>;
  /** Workers (Phase 4). A store without them leaves workers out of the sync. */
  listAppWorkers?(appId: string): Promise<StoredAppWorker[]>;
  applyWorkers?(appId: string, plan: WorkerSyncPlan): Promise<void>;
  /** Queues (Phase 5). A store without them leaves queues out of the sync. */
  listAppQueues?(appId: string): Promise<StoredAppQueue[]>;
  applyQueues?(appId: string, plan: QueueSyncPlan): Promise<void>;
}

export interface DeclarationSyncOptions {
  store: DeclarationStore;
  /** Re-pauses the app's schedules under its limits (AppLimitsService.recalculate). */
  recalculateLimits(appSlug: string): Promise<unknown>;
  now?: () => Date;
}

export class DeclarationSync {
  private readonly store: DeclarationStore;
  private readonly recalculateLimits: DeclarationSyncOptions['recalculateLimits'];
  private readonly now: () => Date;

  constructor(opts: DeclarationSyncOptions) {
    this.store = opts.store;
    this.recalculateLimits = opts.recalculateLimits;
    this.now = opts.now ?? (() => new Date());
  }

  /**
   * Install (after `create_app_row`) and update (`finalize`): the app's
   * schedules — and its workers and queues, when `declarations.workers` /
   * `declarations.queues` are given — become what `declarations` says.
   * Workers go first so a queue consumed by a new worker finds it.
   */
  async sync(
    app: { id: string; slug: string },
    declarations: Pick<ManifestDeclarations, 'schedules'> & Partial<Pick<ManifestDeclarations, 'workers' | 'queues'>>,
    opts: { previous?: Pick<ManifestDeclarations, 'schedules'> | null } = {},
  ): Promise<DeclarationSyncResult> {
    const workers = await this.syncWorkers(app.id, declarations.workers);
    const queues = await this.syncQueues(app.id, declarations.queues);
    const stored = await this.store.listAppSchedules(app.id);
    const plan = planDeclarationSync({
      appId: app.id,
      stored,
      declared: declarations.schedules,
      previous: opts.previous?.schedules ?? null,
      now: this.now(),
    });
    const { createdIds } = await this.store.apply(app.id, plan);
    await this.recalculateLimits(app.slug);
    const result: DeclarationSyncResult = {
      created: createdIds,
      updated: plan.update.map((u) => u.id),
      removed: plan.remove,
    };
    if (workers) result.workers = workers;
    if (queues) result.queues = queues;
    return result;
  }

  private async syncQueues(
    appId: string,
    declared: readonly QueueDeclarationInput[] | undefined,
  ): Promise<QueueSyncResult | null> {
    if (declared === undefined || !this.store.listAppQueues || !this.store.applyQueues) return null;
    const plan = planQueueSync({ stored: await this.store.listAppQueues(appId), declared });
    await this.store.applyQueues(appId, plan);
    return {
      created: plan.create.map((c) => c.name),
      changed: plan.update
        .filter((u) => u.data.consumerKind !== undefined || u.data.consumerTarget !== undefined)
        .map((u) => u.name),
      removed: plan.remove.map((r) => r.name),
    };
  }

  private async syncWorkers(
    appId: string,
    declared: readonly WorkerDeclarationInput[] | undefined,
  ): Promise<WorkerSyncResult | null> {
    if (declared === undefined || !this.store.listAppWorkers || !this.store.applyWorkers) return null;
    const plan = planWorkerSync({ stored: await this.store.listAppWorkers(appId), declared });
    await this.store.applyWorkers(appId, plan);
    return {
      created: plan.create.map((c) => c.name),
      changed: plan.update.filter((u) => u.data.command !== undefined || u.data.memory !== undefined).map((u) => u.name),
      removed: plan.remove.map((r) => r.name),
    };
  }
}

export class PrismaDeclarationStore implements DeclarationStore {
  constructor(private readonly prisma: PrismaClient) {}

  async listAppSchedules(appId: string): Promise<StoredAppSchedule[]> {
    const rows = await this.prisma.backgroundSchedule.findMany({
      where: { appId: BigInt(appId), origin: 'app' },
      orderBy: [{ declaredOrder: 'asc' }, { id: 'asc' }],
    });
    return rows.map((row) => ({
      id: row.id.toString(),
      name: row.name,
      route: row.route,
      method: row.method,
      cron: row.cron,
      every: row.every,
      timezone: row.timezone,
      timeoutSeconds: row.timeoutSeconds,
      missedPolicy: row.missedPolicy,
      overlapPolicy: row.overlapPolicy,
      declaredOrder: row.declaredOrder,
    }));
  }

  async apply(appId: string, plan: DeclarationSyncPlan): Promise<{ createdIds: string[] }> {
    return this.prisma.$transaction(async (tx) => {
      if (plan.remove.length > 0) {
        await tx.backgroundSchedule.deleteMany({
          where: { id: { in: plan.remove.map((id) => BigInt(id)) }, appId: BigInt(appId), origin: 'app' },
        });
      }
      for (const update of plan.update) {
        await tx.backgroundSchedule.update({ where: { id: BigInt(update.id) }, data: update.data });
      }
      const createdIds: string[] = [];
      for (const create of plan.create) {
        const row = await tx.backgroundSchedule.create({
          data: { ...create, appId: BigInt(appId), origin: 'app', paused: false },
          select: { id: true },
        });
        createdIds.push(row.id.toString());
      }
      return { createdIds };
    });
  }

  async listAppWorkers(appId: string): Promise<StoredAppWorker[]> {
    const rows = await this.prisma.backgroundWorker.findMany({
      where: { appId: BigInt(appId) },
      orderBy: [{ declaredOrder: 'asc' }, { id: 'asc' }],
    });
    return rows.map((row) => ({
      id: row.id.toString(),
      name: row.name,
      command: row.command,
      memory: row.memory,
      source: row.source,
      declaredOrder: row.declaredOrder,
    }));
  }

  async applyWorkers(appId: string, plan: WorkerSyncPlan): Promise<void> {
    if (plan.create.length === 0 && plan.update.length === 0 && plan.remove.length === 0) return;
    await this.prisma.$transaction(async (tx) => {
      if (plan.remove.length > 0) {
        await tx.backgroundWorker.deleteMany({
          where: { id: { in: plan.remove.map((r) => BigInt(r.id)) }, appId: BigInt(appId) },
        });
      }
      for (const update of plan.update) {
        await tx.backgroundWorker.update({ where: { id: BigInt(update.id) }, data: update.data });
      }
      for (const create of plan.create) {
        await tx.backgroundWorker.create({
          data: { ...create, appId: BigInt(appId), desiredState: 'running', state: 'stopped' },
        });
      }
    });
  }

  async listAppQueues(appId: string): Promise<StoredAppQueue[]> {
    const rows = await this.prisma.backgroundQueue.findMany({
      where: { appId: BigInt(appId) },
      orderBy: [{ declaredOrder: 'asc' }, { id: 'asc' }],
    });
    return rows.map((row) => ({
      id: row.id.toString(),
      name: row.name,
      consumerKind: row.consumerKind,
      consumerTarget: row.consumerTarget,
      declaredOrder: row.declaredOrder,
    }));
  }

  async applyQueues(appId: string, plan: QueueSyncPlan): Promise<void> {
    if (plan.create.length === 0 && plan.update.length === 0 && plan.remove.length === 0) return;
    await this.prisma.$transaction(async (tx) => {
      if (plan.remove.length > 0) {
        // The queue's items go with it (Cascade).
        await tx.backgroundQueue.deleteMany({
          where: { id: { in: plan.remove.map((r) => BigInt(r.id)) }, appId: BigInt(appId) },
        });
      }
      for (const update of plan.update) {
        await tx.backgroundQueue.update({ where: { id: BigInt(update.id) }, data: update.data });
      }
      for (const create of plan.create) {
        await tx.backgroundQueue.create({ data: { ...create, appId: BigInt(appId), paused: false } });
      }
    });
  }
}
