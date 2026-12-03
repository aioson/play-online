import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { mkdir, open, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { PlayErrorCode } from '@aioson-play-online/shared';

// play-desktop-vps-bridge (CAP-pdvb-tunnel-api, RULE-pdvb-22, AC-pdvb-25) —
// the operations the Play follows step by step (`GET /operations/{id}`): a
// publication, an update of the Play Online, a removal. Each one is a file,
// written whole and renamed into place, so the Play API reads it straight from
// disk even while the core is being replaced during an update (AC-pdvb-27).
//
// One lock for the whole VPS: publishing, updating, removing, and the
// installs, updates and removals started in the panel, take it; a second one
// gets `operation_busy`. Starting, stopping and restarting another app never
// wait for it. An operation the core was running when it went down is closed
// `failed` at the next boot, and its lock released: nobody else will finish it.

export type OperationKind = 'publish' | 'update' | 'remove' | 'install' | 'app_update' | 'image_cleanup' | 'copy' | 'restore';
export type OperationState = 'running' | 'succeeded' | 'failed';
export type StepState = 'pending' | 'running' | 'done' | 'failed' | 'skipped';
/** Who runs it: the core, or the host's updater while the core is swapped. */
export type OperationOwner = 'core' | 'host';

export interface OperationStep {
  id: string;
  name: string;
  state: StepState;
  reason_code: PlayErrorCode | null;
}

export interface OperationRecord {
  schema: 1;
  id: string;
  kind: OperationKind;
  owner: OperationOwner;
  state: OperationState;
  app_id: string | null;
  steps: OperationStep[];
  result: Record<string, unknown> | null;
  /** The technical detail of a failure, redacted; never shown raw by the Play. */
  detail: string | null;
  boot_id: string;
  created_at: string;
  updated_at: string;
}

export class OperationBusyError extends Error {
  constructor(readonly running: { id: string; kind: OperationKind }) {
    super(`the VPS is running another operation (${running.kind} ${running.id})`);
    this.name = 'OperationBusyError';
  }
}

interface LockFile {
  operation_id: string;
  kind: OperationKind;
  acquired_at: string;
}

const OPERATION_ID = /^[a-z0-9-]{8,64}$/;

export class OperationStore {
  /** Identifies this run of the core: an operation of another run is orphaned. */
  readonly bootId: string;
  private readonly now: () => Date;
  private readonly appActions = new Map<string, Set<Promise<unknown>>>();
  private readonly restoring = new Map<string, string>();

  constructor(
    private readonly dir: string,
    opts: { bootId?: string; now?: () => Date } = {},
  ) {
    this.bootId = opts.bootId ?? randomUUID();
    this.now = opts.now ?? (() => new Date());
  }

  private file(id: string): string {
    return join(this.dir, `${id}.json`);
  }

  async writeBuildLog(log: string, id = heldLock.getStore()): Promise<void> {
    if (!id || !OPERATION_ID.test(id)) return;
    await writeFile(join(this.dir, `${id}.build.log`), log, { mode: 0o600 });
  }

  private get lockFile(): string {
    return join(this.dir, 'lock.json');
  }

  /** Takes the VPS lock and writes the new operation with its steps pending. */
  async begin(input: {
    kind: OperationKind;
    steps: Array<{ id: string; name: string }>;
    appId?: string | null;
    owner?: OperationOwner;
  }): Promise<OperationRecord> {
    await mkdir(this.dir, { recursive: true, mode: 0o750 });
    const id = randomUUID();
    await this.acquire(id, input.kind);
    const at = this.now().toISOString();
    const record: OperationRecord = {
      schema: 1,
      id,
      kind: input.kind,
      owner: input.owner ?? 'core',
      state: 'running',
      app_id: input.appId ?? null,
      steps: input.steps.map((step) => ({ ...step, state: 'pending', reason_code: null })),
      result: null,
      detail: null,
      boot_id: this.bootId,
      created_at: at,
      updated_at: at,
    };
    try {
      await this.write(record);
    } catch (err) {
      await this.release(id);
      throw err;
    }
    return record;
  }

  async get(id: string): Promise<OperationRecord | null> {
    if (!OPERATION_ID.test(id)) return null;
    try {
      const parsed = JSON.parse(await readFile(this.file(id), 'utf8')) as OperationRecord;
      return parsed.schema === 1 ? parsed : null;
    } catch {
      return null;
    }
  }

  async step(id: string, stepId: string, state: StepState, reasonCode: PlayErrorCode | null = null): Promise<void> {
    await this.mutate(id, (record) => {
      const step = record.steps.find((s) => s.id === stepId);
      if (step) {
        step.state = state;
        step.reason_code = state === 'failed' ? reasonCode ?? 'unknown' : null;
      }
    });
  }

  /** Narrows the steps once the operation knows what it runs; a step already moved keeps its state. */
  async setSteps(id: string, steps: Array<{ id: string; name: string }>): Promise<void> {
    await this.mutate(id, (record) => {
      const before = new Map(record.steps.map((step) => [step.id, step]));
      record.steps = steps.map((step) => before.get(step.id) ?? { ...step, state: 'pending', reason_code: null });
    });
  }

  async setAppId(id: string, appId: string): Promise<void> {
    await this.mutate(id, (record) => {
      record.app_id = appId;
    });
  }

  async setResult(id: string, result: Record<string, unknown>): Promise<void> {
    await this.mutate(id, (record) => { record.result = result; });
  }

  /** Drain in-flight lifecycle actions and keep new ones out until the app can run again. */
  async duringRestore<T>(id: string, slug: string, work: () => Promise<T>): Promise<T> {
    this.restoring.set(slug, id);
    try {
      await Promise.allSettled(this.appActions.get(slug) ?? []);
      return await heldLock.run(id, work);
    } finally {
      this.restoring.delete(slug);
    }
  }

  async runAppAction<T>(slug: string, work: () => Promise<T>): Promise<T> {
    const restore = this.restoring.get(slug);
    if (restore) {
      if (heldLock.getStore() === restore) return work();
      throw new OperationBusyError({ id: restore, kind: 'restore' });
    }
    const actions = this.appActions.get(slug) ?? new Set<Promise<unknown>>();
    const running = Promise.resolve().then(work);
    actions.add(running);
    this.appActions.set(slug, actions);
    try {
      return await running;
    } finally {
      actions.delete(running);
      if (actions.size === 0) this.appActions.delete(slug);
    }
  }

  async succeed(id: string, result: Record<string, unknown> = {}): Promise<void> {
    await this.mutate(id, (record) => {
      record.state = 'succeeded';
      record.result = result;
      for (const step of record.steps) if (step.state === 'pending') step.state = 'skipped';
    });
    await this.release(id);
  }

  /** Closes it failed: the running step (or the first pending one) carries the code. */
  async fail(id: string, code: PlayErrorCode, detail: string | null, result: Record<string, unknown> | null = null): Promise<void> {
    try {
      await this.mutate(id, (record) => {
        record.state = 'failed';
        record.detail = detail;
        record.result = { ...(result ?? {}), code };
        const step = record.steps.find((s) => s.state === 'running') ?? record.steps.find((s) => s.state === 'pending');
        if (step) {
          step.state = 'failed';
          step.reason_code = code;
        }
        for (const other of record.steps) if (other.state === 'pending') other.state = 'skipped';
      });
    } finally {
      await this.release(id);
    }
  }

  /** The operation holding the VPS lock, if any. */
  async running(): Promise<OperationRecord | null> {
    const lock = await this.readLock();
    return lock ? this.get(lock.operation_id) : null;
  }

  /**
   * At the core's boot: every operation of the core still `running` belongs to
   * a run that is gone. It ends `failed`, and the lock it held is released.
   */
  async recoverOrphans(): Promise<string[]> {
    let names: string[];
    try {
      names = await readdir(this.dir);
    } catch {
      return [];
    }
    const closed: string[] = [];
    for (const name of names) {
      if (!name.endsWith('.json') || name === 'lock.json') continue;
      const record = await this.get(name.slice(0, -5));
      if (!record || record.state !== 'running' || record.owner !== 'core' || record.boot_id === this.bootId) continue;
      await this.fail(record.id, 'unknown', 'the operation was cut by a restart of the core or of the VPS',
        record.kind === 'restore' && record.result ? { ...record.result, outcome: 'interrupted' } : null);
      closed.push(record.id);
    }
    // A lock left by an operation that no longer runs is stale.
    const lock = await this.readLock();
    if (lock) {
      const holder = await this.get(lock.operation_id);
      if (!holder || holder.state !== 'running') await rm(this.lockFile, { force: true });
    }
    return closed;
  }

  private async acquire(id: string, kind: OperationKind): Promise<void> {
    const body = JSON.stringify({ operation_id: id, kind, acquired_at: this.now().toISOString() } satisfies LockFile);
    try {
      const handle = await open(this.lockFile, 'wx', 0o640);
      try {
        await handle.writeFile(body, 'utf8');
      } finally {
        await handle.close();
      }
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
      const lock = await this.readLock();
      // An exclusive create reserves the lock before its JSON and operation
      // record are written. Even an incomplete lock has an owner.
      throw new OperationBusyError({ id: lock?.operation_id ?? 'pending', kind: lock?.kind ?? kind });
    }
  }

  private async release(id: string): Promise<void> {
    const lock = await this.readLock();
    if (lock?.operation_id === id) await rm(this.lockFile, { force: true });
  }

  private async readLock(): Promise<LockFile | null> {
    try {
      return JSON.parse(await readFile(this.lockFile, 'utf8')) as LockFile;
    } catch {
      return null;
    }
  }

  private async mutate(id: string, change: (record: OperationRecord) => void): Promise<void> {
    const record = await this.get(id);
    if (!record) throw new Error(`operation ${id} not found`);
    change(record);
    record.updated_at = this.now().toISOString();
    await this.write(record);
  }

  private async write(record: OperationRecord): Promise<void> {
    const temp = join(this.dir, `.${record.id}.${process.pid}.${Date.now()}.tmp`);
    await writeFile(temp, `${JSON.stringify(record, null, 2)}\n`, { encoding: 'utf8', mode: 0o640 });
    await rename(temp, this.file(record.id));
  }
}

const heldLock = new AsyncLocalStorage<string>();

/**
 * RULE-pdvb-22 — an install, update or removal started in the panel takes the
 * same VPS lock as a publication from the Play, so one of them waits for the
 * other with `operation_busy`. A call made inside an operation that already
 * holds the lock (an install that removes what it half made) runs under it.
 * A lifecycle answer `{ ok: false }` closes the operation `failed`.
 */
export function holdVpsLock(
  store: OperationStore,
  target: object,
  methods: Array<{ name: string; kind: OperationKind }>,
  afterSuccess?: () => Promise<void>,
): void {
  for (const { name, kind } of methods) {
    const original = (target as Record<string, (...args: unknown[]) => Promise<unknown>>)[name];
    if (typeof original !== 'function') throw new Error(`missing lifecycle method ${name}`);
    Object.defineProperty(target, name, {
      configurable: true,
      value: async (...args: unknown[]) => {
        if (heldLock.getStore()) return original.apply(target, args);
        const input = args[0] as { slug?: unknown } | undefined;
        const op = await store.begin({
          kind,
          steps: [{ id: 'run', name: kind }],
          appId: typeof input?.slug === 'string' ? input.slug : null,
        });
        await store.step(op.id, 'run', 'running');
        return heldLock.run(op.id, async () => {
          try {
            const result = await original.apply(target, args);
            if ((result as { ok?: unknown } | null)?.ok === false) await store.fail(op.id, 'unknown', `the panel ${kind} failed`);
            else {
              await afterSuccess?.();
              await store.succeed(op.id);
            }
            return result;
          } catch (err) {
            await store.fail(op.id, 'unknown', `the panel ${kind} failed`).catch(() => undefined);
            throw err;
          }
        });
      },
    });
  }
}

/** What `GET /operations/{id}` answers (contract §4). */
export function operationView(record: OperationRecord): {
  schema: 1;
  state: OperationState;
  steps: OperationStep[];
  result: Record<string, unknown> | null;
} {
  return { schema: 1, state: record.state, steps: record.steps, result: record.result };
}
