// App queues (play-vivo, CAP-pv-app-queues, AC-pv-33, AC-pv-35, AC-pv-45,
// RULE-pv-02, RULE-pv-05, RULE-pv-12, RULE-pv-13).
//
// The app publishes into a queue its manifest declares; the Play hands each
// item to the declared consumer. A `route:` consumer receives one item per
// call (`deliverDue`, from the engine's tick and right after a publish) on the
// app's own port, with the app's secret; a `worker:` consumer claims items
// with a lease (`claim`) and settles each one (`ack` / `fail`). A failed item
// waits the run backoff (1, 5, 30 min) and is retried up to 3 times; then it
// becomes a definitive failure (`dead`). A lease that expires counts as a
// failed attempt and puts the item back. Queue deliveries are not runs.
//
// The owner pauses and resumes consumption (a paused queue accepts items and
// delivers none), reprocesses the definitive failures, discards one item or
// empties the waiting items. Every owner action is audited as
// `background_owner_action` with `metadata.object = 'queue'`; emptying also
// records how many items went (`metadata.count`, AC-pv-45).
//
// Isolation (RULE-pv-13, AC-pv-46): every app-side call is resolved inside
// the app the secret belongs to — a queue of another app, or one the app did
// not declare, is "not found" and no item is written.

import { randomUUID } from 'node:crypto';

import type { PrismaClient } from '@prisma/client';

import type { AuditEvent } from '../audit/types.js';
import type { PoolRange } from '../port-allocator/pools.js';

import { resolveAppTarget } from './app-route-caller.js';
import type { AppSecretReader } from './app-secret.js';
import { MAX_RUN_ATTEMPTS, retryDelayMs } from './types.js';

/** Publish body cap (IF-pv-10): 256 KiB of serialized payload. */
export const MAX_QUEUE_PAYLOAD_BYTES = 256 * 1024;
/** Claim limits (IF-pv-10). */
export const MAX_CLAIM_ITEMS = 10;
export const MAX_LEASE_SECONDS = 300;
export const DEFAULT_LEASE_SECONDS = 60;
/** Retries after the first attempt (AC-pv-33): the run backoff, 3 steps. */
export const MAX_QUEUE_ATTEMPTS = MAX_RUN_ATTEMPTS;
/** How long a route delivery may take before its lease expires. */
export const ROUTE_DELIVERY_TIMEOUT_MS = 60_000;
const ROUTE_LEASE_SECONDS = 120;
const DELIVER_BATCH = 50;
const ERROR_MAX_CHARS = 1024;
const PREVIEW_MAX_CHARS = 200;
const DEAD_LIST_LIMIT = 50;
const SECRET_REDACTION = '[segredo omitido]';
const LEASE_EXPIRED_ERROR = 'O arrendamento venceu sem confirmação do consumidor.';

export const QUEUE_ITEM_STATUSES = ['waiting', 'leased', 'dead'] as const;
export type QueueItemStatus = (typeof QUEUE_ITEM_STATUSES)[number];
export type QueueConsumerKind = 'route' | 'worker';
export type QueueAction = 'pause' | 'resume' | 'reprocess_dead' | 'discard' | 'purge';
export type QueueState = 'active' | 'paused' | 'worker_down';

/** Worker states the consumer cannot take items in (CAP-pv-app-workers). */
const WORKER_DOWN_STATES = new Set(['stopped', 'crash_loop']);

export class QueueNotFoundError extends Error {
  constructor(
    readonly slug: string,
    readonly queueName?: string,
  ) {
    super(queueName ? `queue "${queueName}" is not declared by app "${slug}"` : `app "${slug}" not found`);
    this.name = 'QueueNotFoundError';
  }
}

export class QueueItemNotFoundError extends Error {
  constructor(readonly itemId: string) {
    super(`queue item ${itemId} not found`);
    this.name = 'QueueItemNotFoundError';
  }
}

/** The call does not fit the queue's consumer (claim on a route queue → 409). */
export class QueueConsumerError extends Error {
  constructor(
    readonly queueName: string,
    readonly consumerKind: string,
  ) {
    super(`queue "${queueName}" is consumed by a ${consumerKind}, not a worker`);
    this.name = 'QueueConsumerError';
  }
}

export class QueuePayloadError extends Error {
  constructor(
    readonly code: 'too_large' | 'invalid',
    message: string,
  ) {
    super(message);
    this.name = 'QueuePayloadError';
  }
}

// ---------------------------------------------------------------------------
// Store

export interface QueueRecord {
  id: string;
  appId: string;
  name: string;
  consumerKind: string;
  consumerTarget: string;
  paused: boolean;
}

export interface QueueItemRecord {
  id: string;
  queueId: string;
  appId: string;
  payload: string;
  status: QueueItemStatus;
  attempts: number;
  nextAttemptAt: Date;
  leaseToken: string | null;
  leaseExpiresAt: Date | null;
  lastError: string | null;
  failedAt: Date | null;
}

/** How a leased item settles; only applied while the guard still holds. */
export type QueueItemOutcome =
  | { kind: 'ack' }
  | { kind: 'retry'; nextAttemptAt: Date; error: string }
  | { kind: 'dead'; failedAt: Date; error: string };

export interface SettleGuard {
  token?: string;
  /** Lease generation: every lease increments `attempts`, so it names one lease. */
  attempts?: number;
  liveAt?: Date;
}

export interface QueueStore {
  findApp(slug: string): Promise<{ id: string; slug: string } | null>;
  findAppById(id: string): Promise<{ id: string; slug: string } | null>;
  listQueues(appId: string): Promise<QueueRecord[]>;
  findQueue(appId: string, name: string): Promise<QueueRecord | null>;
  insertItem(input: { queueId: string; appId: string; payload: string; now: Date }): Promise<string>;
  /**
   * Leases up to `limit` waiting items due at `now` (of one queue, or of every
   * unpaused `route` queue when `queueId` is absent): status `leased`, the
   * token, the expiry and `attempts + 1`, each guarded on still `waiting` and
   * on the queue still unpaused (a pause racing the claim leases nothing).
   */
  leaseDue(input: {
    queueId?: string;
    routeOnly?: boolean;
    now: Date;
    limit: number;
    token: string;
    leaseExpiresAt: Date;
  }): Promise<QueueItemRecord[]>;
  findItem(id: string): Promise<QueueItemRecord | null>;
  /**
   * Applies the outcome only while the item is `leased` and, when given, holds
   * `token`, is on lease generation `attempts` and its lease is still live at `liveAt`.
   */
  settle(id: string, guard: SettleGuard, outcome: QueueItemOutcome): Promise<boolean>;
  listExpiredLeases(now: Date, limit: number): Promise<QueueItemRecord[]>;
  countWaiting(queueId: string): Promise<number>;
  listDead(queueId: string, limit: number): Promise<QueueItemRecord[]>;
  setPaused(queueId: string, paused: boolean, now: Date): Promise<void>;
  /** Dead items back to `waiting`, attempts reset; returns how many. */
  reprocessDead(queueId: string, now: Date): Promise<number>;
  /** Removes one item that is not leased; false when there was none. */
  discardItem(queueId: string, itemId: string): Promise<boolean>;
  /** Deletes the waiting items only; returns how many. */
  purgeWaiting(queueId: string): Promise<number>;
  /** Observed state of each of the app's workers, by name. */
  workerStates(appId: string): Promise<Map<string, string>>;
}

// ---------------------------------------------------------------------------
// Route delivery

export interface QueueDelivery {
  appId: string;
  appSlug: string;
  queue: string;
  route: string;
  itemId: string;
  payload: unknown;
  attempt: number;
}

export type QueueDeliveryResult = { ok: true } | { ok: false; error: string };

export interface QueueDeliverer {
  deliver(input: QueueDelivery): Promise<QueueDeliveryResult>;
}

export interface RouteQueueDelivererOptions {
  /** The app's 'default' port in app_ports; null when it has none. */
  resolvePort(appId: string): Promise<number | null>;
  secrets: Pick<AppSecretReader, 'read'>;
  /** Ports of the Play's own services: never called. */
  reservedPorts: readonly number[];
  portRange?: PoolRange;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

/**
 * Hands one item to a `route:` consumer: `POST` on the app's own port (the
 * same target checks as a scheduled call), `Authorization: Bearer <secret>`,
 * body `{ id, queue, attempt, payload }`. A 2xx acknowledges the item; a
 * redirect is refused and not followed; anything else is a failed attempt.
 */
export class RouteQueueDeliverer implements QueueDeliverer {
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;

  constructor(private readonly opts: RouteQueueDelivererOptions) {
    this.fetchImpl = opts.fetch ?? fetch;
    this.timeoutMs = opts.timeoutMs ?? ROUTE_DELIVERY_TIMEOUT_MS;
  }

  async deliver(input: QueueDelivery): Promise<QueueDeliveryResult> {
    const port = await this.opts.resolvePort(input.appId);
    const target = resolveAppTarget(port, input.route, {
      reservedPorts: this.opts.reservedPorts,
      ...(this.opts.portRange ? { portRange: this.opts.portRange } : {}),
    });
    if (!target.ok) return { ok: false, error: `Entrega recusada: ${target.reason}.` };
    const secret = await this.opts.secrets.read(input.appSlug);
    if (!secret) return { ok: false, error: 'Entrega não feita: o app não tem PLAY_BACKGROUND_SECRET no .env.' };

    let response: Response;
    try {
      response = await this.fetchImpl(target.url, {
        method: 'POST',
        redirect: 'manual',
        headers: {
          authorization: `Bearer ${secret}`,
          'content-type': 'application/json',
          'x-play-queue': input.queue,
          'x-play-queue-item-id': input.itemId,
          'x-play-attempt': String(input.attempt),
        },
        body: JSON.stringify({ id: input.itemId, queue: input.queue, attempt: input.attempt, payload: input.payload }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (err) {
      return { ok: false, error: redact(`Sem resposta do app: ${describeError(err)}`, secret) };
    }
    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel().catch(() => undefined);
      return { ok: false, error: `Redirecionamento recusado: HTTP ${response.status}. O Play não segue redirecionamentos.` };
    }
    if (response.status >= 200 && response.status < 300) {
      await response.body?.cancel().catch(() => undefined);
      return { ok: true };
    }
    const text = await response.text().catch(() => '');
    const detail = text.trim().slice(0, 300);
    return { ok: false, error: redact(`HTTP ${response.status}${detail ? `: ${detail}` : ''}`, secret) };
  }
}

// ---------------------------------------------------------------------------
// Service

export interface QueueActionInput {
  slug: string;
  name: string;
  actorUserId: string;
  /** Extra audit fields from the transport (actor kind). */
  auditMetadata?: Record<string, unknown>;
}

export interface QueueDeadItemView {
  id: string;
  at: string;
  payloadPreview: string;
  error: string | null;
}

export interface AppQueueView {
  name: string;
  /** `route:<path>` or `worker:<name>`. */
  consumer: string;
  waiting: number;
  state: QueueState;
  dead: QueueDeadItemView[];
}

/** What a worker sends back from its claim to settle that lease. */
export interface ClaimLease {
  attempt?: number;
}

export interface ClaimedQueueItem {
  id: string;
  payload: unknown;
  attempt: number;
}

export interface QueueServiceDeps {
  store: QueueStore;
  /** Route consumer; without it `deliverDue` only releases expired leases. */
  deliverer?: QueueDeliverer;
  audit: { log(event: AuditEvent): void };
  now?: () => Date;
  newToken?: () => string;
}

export class QueueService {
  private readonly store: QueueStore;
  private readonly deliverer: QueueDeliverer | null;
  private readonly audit: QueueServiceDeps['audit'];
  private readonly now: () => Date;
  private readonly newToken: () => string;
  private delivering: Promise<number> | null = null;

  constructor(deps: QueueServiceDeps) {
    this.store = deps.store;
    this.deliverer = deps.deliverer ?? null;
    this.audit = deps.audit;
    this.now = deps.now ?? (() => new Date());
    this.newToken = deps.newToken ?? randomUUID;
  }

  // --- app side (the secret already resolved to `slug`) ---------------------

  /** Writes one waiting item into a queue the app declares (AC-pv-46: nothing otherwise). */
  async publish(slug: string, queueName: string, payload: unknown): Promise<{ id: string; queue: string }> {
    const serialized = serializePayload(payload);
    const { app, queue } = await this.findQueue(slug, queueName);
    const id = await this.store.insertItem({ queueId: queue.id, appId: app.id, payload: serialized, now: this.now() });
    return { id, queue: queue.name };
  }

  /** A `worker:` consumer takes up to `max` items for `leaseSeconds`; a paused queue hands none. */
  async claim(
    slug: string,
    queueName: string,
    opts: { max?: number; leaseSeconds?: number } = {},
  ): Promise<ClaimedQueueItem[]> {
    const { queue } = await this.findQueue(slug, queueName);
    if (queue.consumerKind !== 'worker') throw new QueueConsumerError(queue.name, queue.consumerKind);
    if (queue.paused) return [];
    const now = this.now();
    const max = clampInt(opts.max, 1, MAX_CLAIM_ITEMS, 1);
    const leaseSeconds = clampInt(opts.leaseSeconds, 1, MAX_LEASE_SECONDS, DEFAULT_LEASE_SECONDS);
    const items = await this.store.leaseDue({
      queueId: queue.id,
      now,
      limit: max,
      token: this.newToken(),
      leaseExpiresAt: new Date(now.getTime() + leaseSeconds * 1000),
    });
    return items.map((item) => ({ id: item.id, payload: parsePayload(item.payload), attempt: item.attempts }));
  }

  /**
   * The worker finished the item: it leaves the queue. `lease.attempt` is the
   * `attempt` the claim returned; with it, a holder whose lease expired and was
   * re-leased to another worker is refused instead of settling the live lease.
   * An expired lease is refused either way (the release pass retries it).
   */
  async ack(slug: string, itemId: string, lease: ClaimLease = {}): Promise<void> {
    const now = this.now();
    const item = await this.findLeasedItem(slug, itemId, lease, now);
    if (!(await this.store.settle(item.id, this.settleGuard(item, now), { kind: 'ack' }))) {
      throw new QueueItemNotFoundError(itemId);
    }
  }

  /** The worker failed the item: retried with backoff, or a definitive failure after 3 retries. */
  async fail(
    slug: string,
    itemId: string,
    error: string | null | undefined,
    lease: ClaimLease = {},
  ): Promise<{ status: 'waiting' | 'dead' }> {
    const now = this.now();
    const item = await this.findLeasedItem(slug, itemId, lease, now);
    const outcome = this.failureOutcome(item, error || 'O consumidor informou falha sem mensagem.');
    if (!(await this.store.settle(item.id, this.settleGuard(item, now), outcome))) throw new QueueItemNotFoundError(itemId);
    return { status: outcome.kind === 'dead' ? 'dead' : 'waiting' };
  }

  // --- engine side ------------------------------------------------------------

  /** Expired leases count as a failed attempt and go back to the queue (or to the failures). */
  async releaseExpiredLeases(limit = 200): Promise<number> {
    const now = this.now();
    let released = 0;
    for (const item of await this.store.listExpiredLeases(now, limit)) {
      if (!item.leaseToken) continue;
      if (await this.store.settle(item.id, { token: item.leaseToken }, this.failureOutcome(item, LEASE_EXPIRED_ERROR))) {
        released += 1;
      }
    }
    return released;
  }

  /**
   * Hands every due item of unpaused `route:` queues to its route, one item
   * per call. Overlapping calls share the pass in flight. Returns how many
   * items were delivered (acknowledged or failed).
   */
  deliverDue(opts: { limit?: number } = {}): Promise<number> {
    if (!this.deliverer) return Promise.resolve(0);
    if (this.delivering) return this.delivering;
    this.delivering = this.deliverPass(opts.limit ?? DELIVER_BATCH).finally(() => {
      this.delivering = null;
    });
    return this.delivering;
  }

  private async deliverPass(limit: number): Promise<number> {
    const deliverer = this.deliverer as QueueDeliverer;
    const now = this.now();
    const token = this.newToken();
    const items = await this.store.leaseDue({
      routeOnly: true,
      now,
      limit,
      token,
      leaseExpiresAt: new Date(now.getTime() + ROUTE_LEASE_SECONDS * 1000),
    });
    const queues = new Map<string, { queue: QueueRecord; slug: string } | null>();
    let delivered = 0;
    for (const item of items) {
      const target = await this.routeQueueOf(item, queues);
      let result: QueueDeliveryResult;
      if (!target) {
        result = { ok: false, error: 'A fila não é mais consumida por uma rota.' };
      } else {
        result = await deliverer
          .deliver({
            appId: item.appId,
            appSlug: target.slug,
            queue: target.queue.name,
            route: target.queue.consumerTarget,
            itemId: item.id,
            payload: parsePayload(item.payload),
            attempt: item.attempts,
          })
          .catch((err: unknown) => ({ ok: false as const, error: describeError(err) }));
      }
      const outcome = result.ok ? ({ kind: 'ack' } as const) : this.failureOutcome(item, result.error);
      if (await this.store.settle(item.id, { token }, outcome)) delivered += 1;
    }
    return delivered;
  }

  private async routeQueueOf(
    item: QueueItemRecord,
    cache: Map<string, { queue: QueueRecord; slug: string } | null>,
  ): Promise<{ queue: QueueRecord; slug: string } | null> {
    if (cache.has(item.queueId)) return cache.get(item.queueId) ?? null;
    const app = await this.store.findAppById(item.appId);
    const queue = app ? (await this.store.listQueues(app.id)).find((q) => q.id === item.queueId) : undefined;
    // AC-pv-46: the item is delivered only to the app that owns its queue.
    const value = app && queue && queue.appId === item.appId && queue.consumerKind === 'route' ? { queue, slug: app.slug } : null;
    cache.set(item.queueId, value);
    return value;
  }

  // --- owner side -------------------------------------------------------------

  /** The app's declared queues with consumer, waiting count, state and definitive failures. */
  async list(slug: string): Promise<AppQueueView[]> {
    const app = await this.store.findApp(slug);
    if (!app) throw new QueueNotFoundError(slug);
    const queues = await this.store.listQueues(app.id);
    const workers = queues.some((q) => q.consumerKind === 'worker') ? await this.store.workerStates(app.id) : new Map();
    return Promise.all(
      queues.map(async (queue) => {
        const [waiting, dead] = await Promise.all([
          this.store.countWaiting(queue.id),
          this.store.listDead(queue.id, DEAD_LIST_LIMIT),
        ]);
        return {
          name: queue.name,
          consumer: `${queue.consumerKind}:${queue.consumerTarget}`,
          waiting,
          state: queueState(queue, workers),
          dead: dead.map((item) => ({
            id: item.id,
            at: (item.failedAt ?? item.nextAttemptAt).toISOString(),
            payloadPreview: preview(item.payload),
            error: item.lastError,
          })),
        };
      }),
    );
  }

  async pause(input: QueueActionInput): Promise<{ ok: true }> {
    const { app, queue } = await this.findQueue(input.slug, input.name);
    if (!queue.paused) await this.store.setPaused(queue.id, true, this.now());
    this.log(input, app, queue, 'pause');
    return { ok: true };
  }

  async resume(input: QueueActionInput): Promise<{ ok: true }> {
    const { app, queue } = await this.findQueue(input.slug, input.name);
    if (queue.paused) await this.store.setPaused(queue.id, false, this.now());
    this.log(input, app, queue, 'resume');
    return { ok: true };
  }

  /** "Reprocessar falhas": every definitive failure goes back to the queue. */
  async reprocessDead(input: QueueActionInput): Promise<{ ok: true; count: number }> {
    const { app, queue } = await this.findQueue(input.slug, input.name);
    const count = await this.store.reprocessDead(queue.id, this.now());
    this.log(input, app, queue, 'reprocess_dead', { count });
    return { ok: true, count };
  }

  /** "Descartar": removes only that item. */
  async discard(input: QueueActionInput & { itemId: string }): Promise<{ ok: true }> {
    const { app, queue } = await this.findQueue(input.slug, input.name);
    if (!(await this.store.discardItem(queue.id, input.itemId))) throw new QueueItemNotFoundError(input.itemId);
    this.log(input, app, queue, 'discard', { itemId: input.itemId });
    return { ok: true };
  }

  /** "Esvaziar": deletes the waiting items only and records how many (AC-pv-45). */
  async purge(input: QueueActionInput): Promise<{ ok: true; count: number }> {
    const { app, queue } = await this.findQueue(input.slug, input.name);
    const count = await this.store.purgeWaiting(queue.id);
    this.log(input, app, queue, 'purge', { count });
    return { ok: true, count };
  }

  // --- helpers ----------------------------------------------------------------

  private failureOutcome(item: QueueItemRecord, error: string): QueueItemOutcome {
    const now = this.now();
    const message = error.slice(0, ERROR_MAX_CHARS);
    const delay = item.attempts >= MAX_QUEUE_ATTEMPTS ? null : retryDelayMs(item.attempts);
    if (delay === null) return { kind: 'dead', failedAt: now, error: message };
    return { kind: 'retry', nextAttemptAt: new Date(now.getTime() + delay), error: message };
  }

  private async findQueue(slug: string, name: string): Promise<{ app: { id: string; slug: string }; queue: QueueRecord }> {
    const app = await this.store.findApp(slug);
    if (!app) throw new QueueNotFoundError(slug);
    const queue = await this.store.findQueue(app.id, name);
    if (!queue || queue.appId !== app.id) throw new QueueNotFoundError(slug, name);
    return { app, queue };
  }

  /**
   * An item of this app that a worker holds on a live lease (of generation
   * `lease.attempt` when given); anything else, another app's item included,
   * is "not found" (AC-pv-46).
   */
  private async findLeasedItem(slug: string, itemId: string, lease: ClaimLease, now: Date): Promise<QueueItemRecord> {
    const app = await this.store.findApp(slug);
    if (!app) throw new QueueNotFoundError(slug);
    const item = /^\d+$/.test(itemId) ? await this.store.findItem(itemId) : null;
    if (!item || item.appId !== app.id || item.status !== 'leased') throw new QueueItemNotFoundError(itemId);
    if (lease.attempt !== undefined && item.attempts !== lease.attempt) throw new QueueItemNotFoundError(itemId);
    if (!item.leaseExpiresAt || item.leaseExpiresAt.getTime() < now.getTime()) throw new QueueItemNotFoundError(itemId);
    return item;
  }

  /** Settles exactly the lease that was read, so a re-lease in between makes the write miss. */
  private settleGuard(item: QueueItemRecord, now: Date): SettleGuard {
    return { ...(item.leaseToken ? { token: item.leaseToken } : {}), attempts: item.attempts, liveAt: now };
  }

  private log(
    input: QueueActionInput,
    app: { id: string; slug: string },
    queue: QueueRecord,
    action: QueueAction,
    extra: Record<string, unknown> = {},
  ): void {
    this.audit.log({
      appId: BigInt(app.id),
      appSlug: app.slug,
      action: 'background_owner_action',
      actorUserId: input.actorUserId,
      result: 'success',
      metadata: {
        ...(input.auditMetadata ?? {}),
        object: 'queue',
        objectKey: queue.name,
        queueId: queue.id,
        action,
        ...extra,
      },
    });
  }
}

function queueState(queue: QueueRecord, workers: Map<string, string>): QueueState {
  if (queue.paused) return 'paused';
  if (queue.consumerKind === 'worker') {
    const state = workers.get(queue.consumerTarget);
    if (state === undefined || WORKER_DOWN_STATES.has(state)) return 'worker_down';
  }
  return 'active';
}

/** JSON text of the payload, refused above the cap or when not serializable. */
export function serializePayload(payload: unknown): string {
  let text: string | undefined;
  try {
    text = JSON.stringify(payload === undefined ? null : payload);
  } catch {
    text = undefined;
  }
  if (text === undefined) throw new QueuePayloadError('invalid', 'payload must be JSON');
  if (Buffer.byteLength(text, 'utf8') > MAX_QUEUE_PAYLOAD_BYTES) {
    throw new QueuePayloadError('too_large', `payload must have at most ${MAX_QUEUE_PAYLOAD_BYTES} bytes`);
  }
  return text;
}

function parsePayload(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function preview(text: string): string {
  return text.length > PREVIEW_MAX_CHARS ? `${text.slice(0, PREVIEW_MAX_CHARS)}…` : text;
}

function clampInt(value: number | undefined, min: number, max: number, fallback: number): number {
  if (value == null || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(value)));
}

function redact(text: string, secret: string): string {
  return secret ? text.split(secret).join(SECRET_REDACTION) : text;
}

function describeError(err: unknown): string {
  if (err instanceof Error) {
    const cause = (err as Error & { cause?: unknown }).cause;
    if (cause instanceof Error) {
      const code = (cause as Error & { code?: string }).code;
      return code ? `${code} (${cause.message})` : cause.message;
    }
    return err.message;
  }
  return String(err);
}

// ---------------------------------------------------------------------------
// Prisma store

type ItemRow = {
  id: bigint;
  queueId: bigint;
  appId: bigint;
  payload: string;
  status: string;
  attempts: number;
  nextAttemptAt: Date;
  leaseToken: string | null;
  leaseExpiresAt: Date | null;
  lastError: string | null;
  failedAt: Date | null;
};

function toItem(row: ItemRow): QueueItemRecord {
  return {
    id: row.id.toString(),
    queueId: row.queueId.toString(),
    appId: row.appId.toString(),
    payload: row.payload,
    status: row.status as QueueItemStatus,
    attempts: row.attempts,
    nextAttemptAt: row.nextAttemptAt,
    leaseToken: row.leaseToken,
    leaseExpiresAt: row.leaseExpiresAt,
    lastError: row.lastError,
    failedAt: row.failedAt,
  };
}

function toQueue(row: {
  id: bigint;
  appId: bigint;
  name: string;
  consumerKind: string;
  consumerTarget: string;
  paused: boolean;
}): QueueRecord {
  return {
    id: row.id.toString(),
    appId: row.appId.toString(),
    name: row.name,
    consumerKind: row.consumerKind,
    consumerTarget: row.consumerTarget,
    paused: row.paused,
  };
}

export class PrismaQueueStore implements QueueStore {
  constructor(
    private readonly prisma: Pick<PrismaClient, 'app' | 'backgroundQueue' | 'backgroundQueueItem' | 'backgroundWorker'>,
  ) {}

  async findApp(slug: string): Promise<{ id: string; slug: string } | null> {
    const app = await this.prisma.app.findUnique({ where: { slug }, select: { id: true, slug: true } });
    return app ? { id: app.id.toString(), slug: app.slug } : null;
  }

  async findAppById(id: string): Promise<{ id: string; slug: string } | null> {
    const app = await this.prisma.app.findUnique({ where: { id: BigInt(id) }, select: { id: true, slug: true } });
    return app ? { id: app.id.toString(), slug: app.slug } : null;
  }

  async listQueues(appId: string): Promise<QueueRecord[]> {
    const rows = await this.prisma.backgroundQueue.findMany({
      where: { appId: BigInt(appId) },
      orderBy: [{ declaredOrder: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toQueue);
  }

  async findQueue(appId: string, name: string): Promise<QueueRecord | null> {
    const row = await this.prisma.backgroundQueue.findUnique({ where: { appId_name: { appId: BigInt(appId), name } } });
    return row ? toQueue(row) : null;
  }

  async insertItem(input: { queueId: string; appId: string; payload: string; now: Date }): Promise<string> {
    const row = await this.prisma.backgroundQueueItem.create({
      data: {
        queueId: BigInt(input.queueId),
        appId: BigInt(input.appId),
        payload: input.payload,
        status: 'waiting',
        nextAttemptAt: input.now,
      },
      select: { id: true },
    });
    return row.id.toString();
  }

  async leaseDue(input: {
    queueId?: string;
    routeOnly?: boolean;
    now: Date;
    limit: number;
    token: string;
    leaseExpiresAt: Date;
  }): Promise<QueueItemRecord[]> {
    const queueGuard = input.routeOnly ? { paused: false, consumerKind: 'route' } : { paused: false };
    const candidates = await this.prisma.backgroundQueueItem.findMany({
      where: {
        status: 'waiting',
        nextAttemptAt: { lte: input.now },
        ...(input.queueId ? { queueId: BigInt(input.queueId) } : {}),
        queue: queueGuard,
      },
      orderBy: [{ nextAttemptAt: 'asc' }, { id: 'asc' }],
      take: input.limit,
    });
    const leased: QueueItemRecord[] = [];
    for (const row of candidates) {
      // Guarded on `waiting`: a concurrent claim or delivery that got there first
      // wins; and on the queue still unpaused: a pause that landed after the
      // read leases nothing more (AC-pv-35).
      const { count } = await this.prisma.backgroundQueueItem.updateMany({
        where: { id: row.id, status: 'waiting', queue: queueGuard },
        data: {
          status: 'leased',
          leaseToken: input.token,
          leaseExpiresAt: input.leaseExpiresAt,
          attempts: { increment: 1 },
        },
      });
      if (count === 1) {
        leased.push(
          toItem({ ...row, status: 'leased', leaseToken: input.token, leaseExpiresAt: input.leaseExpiresAt, attempts: row.attempts + 1 }),
        );
      }
    }
    return leased;
  }

  async findItem(id: string): Promise<QueueItemRecord | null> {
    const row = await this.prisma.backgroundQueueItem.findUnique({ where: { id: BigInt(id) } });
    return row ? toItem(row) : null;
  }

  async settle(id: string, guard: SettleGuard, outcome: QueueItemOutcome): Promise<boolean> {
    const where = {
      id: BigInt(id),
      status: 'leased',
      ...(guard.token ? { leaseToken: guard.token } : {}),
      ...(guard.attempts !== undefined ? { attempts: guard.attempts } : {}),
      ...(guard.liveAt ? { leaseExpiresAt: { gte: guard.liveAt } } : {}),
    };
    if (outcome.kind === 'ack') {
      const { count } = await this.prisma.backgroundQueueItem.deleteMany({ where });
      return count === 1;
    }
    const { count } = await this.prisma.backgroundQueueItem.updateMany({
      where,
      data:
        outcome.kind === 'retry'
          ? { status: 'waiting', nextAttemptAt: outcome.nextAttemptAt, lastError: outcome.error, leaseToken: null, leaseExpiresAt: null }
          : { status: 'dead', failedAt: outcome.failedAt, lastError: outcome.error, leaseToken: null, leaseExpiresAt: null },
    });
    return count === 1;
  }

  async listExpiredLeases(now: Date, limit: number): Promise<QueueItemRecord[]> {
    const rows = await this.prisma.backgroundQueueItem.findMany({
      where: { status: 'leased', leaseExpiresAt: { lt: now } },
      orderBy: { leaseExpiresAt: 'asc' },
      take: limit,
    });
    return rows.map(toItem);
  }

  countWaiting(queueId: string): Promise<number> {
    return this.prisma.backgroundQueueItem.count({ where: { queueId: BigInt(queueId), status: 'waiting' } });
  }

  async listDead(queueId: string, limit: number): Promise<QueueItemRecord[]> {
    const rows = await this.prisma.backgroundQueueItem.findMany({
      where: { queueId: BigInt(queueId), status: 'dead' },
      orderBy: [{ failedAt: 'desc' }, { id: 'desc' }],
      take: limit,
    });
    return rows.map(toItem);
  }

  async setPaused(queueId: string, paused: boolean, now: Date): Promise<void> {
    await this.prisma.backgroundQueue.update({
      where: { id: BigInt(queueId) },
      data: { paused, pausedAt: paused ? now : null },
    });
  }

  async reprocessDead(queueId: string, now: Date): Promise<number> {
    const { count } = await this.prisma.backgroundQueueItem.updateMany({
      where: { queueId: BigInt(queueId), status: 'dead' },
      data: { status: 'waiting', attempts: 0, nextAttemptAt: now, failedAt: null },
    });
    return count;
  }

  async discardItem(queueId: string, itemId: string): Promise<boolean> {
    if (!/^\d+$/.test(itemId)) return false;
    const { count } = await this.prisma.backgroundQueueItem.deleteMany({
      where: { id: BigInt(itemId), queueId: BigInt(queueId), status: { in: ['waiting', 'dead'] } },
    });
    return count === 1;
  }

  async purgeWaiting(queueId: string): Promise<number> {
    const { count } = await this.prisma.backgroundQueueItem.deleteMany({
      where: { queueId: BigInt(queueId), status: 'waiting' },
    });
    return count;
  }

  async workerStates(appId: string): Promise<Map<string, string>> {
    const rows = await this.prisma.backgroundWorker.findMany({
      where: { appId: BigInt(appId) },
      select: { name: true, state: true },
    });
    return new Map(rows.map((row) => [row.name, row.state]));
  }
}
