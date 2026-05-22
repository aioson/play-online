import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import lockfile from 'proper-lockfile';

import { POOLS, type PoolKind } from './pools.js';
import { isPortFree as defaultIsPortFree } from './bind-check.js';

// Persistence adapter — kept narrow so the allocator can be unit-tested
// without Prisma, and so the same allocator powers tests, integration, and
// the real install flow.
export interface AllocationAdapter {
  /** Ports currently bound in the given pool's range. */
  getUsedPorts(pool: PoolKind): Promise<Set<number>>;
  /** Persist the new allocation. Must enforce UNIQUE(port) at the data layer. */
  recordAllocation(input: {
    pool: PoolKind;
    port: number;
    appId: bigint;
    processName: string;
  }): Promise<{ appPortId: bigint }>;
}

export interface PortAllocatorOptions {
  adapter: AllocationAdapter;
  /** Path to the cross-process lock file. Default canonical path on Linux. */
  lockPath?: string;
  /** Override the bind probe — handy for tests. */
  isPortFree?: (port: number) => Promise<boolean>;
  /**
   * Stale lock threshold (ms). A process holding the lock past this is
   * assumed crashed and the lock is reclaimed. Architecture decision: 30s.
   */
  staleMs?: number;
  /**
   * Retries for lockfile contention. Defaults tuned for healthy contention
   * (5 concurrent installers); raise if expected concurrency grows.
   */
  retries?: number;
}

export class PortPoolExhaustedError extends Error {
  readonly pool: PoolKind;
  constructor(pool: PoolKind) {
    super(`Pool '${pool}' exhausted — no free port in range ${POOLS[pool].start}-${POOLS[pool].end}`);
    this.name = 'PortPoolExhaustedError';
    this.pool = pool;
  }
}

const DEFAULT_LOCK_PATH = '/var/lock/play-online-port-allocator.lock';
const PRESSURE_THRESHOLD = 100;

export class PortAllocator {
  private readonly adapter: AllocationAdapter;
  private readonly lockPath: string;
  private readonly isPortFree: (port: number) => Promise<boolean>;
  private readonly staleMs: number;
  private readonly retries: number;
  /** Per-session cursor per pool — advances to avoid reusing within a session. */
  private readonly cursors = new Map<PoolKind, number>();

  constructor(opts: PortAllocatorOptions) {
    this.adapter = opts.adapter;
    this.lockPath = opts.lockPath ?? DEFAULT_LOCK_PATH;
    this.isPortFree = opts.isPortFree ?? defaultIsPortFree;
    this.staleMs = opts.staleMs ?? 30_000;
    this.retries = opts.retries ?? 10;
    ensureLockFile(this.lockPath);
  }

  async allocate(input: {
    pool: PoolKind;
    appId: bigint;
    processName?: string;
  }): Promise<{ port: number; appPortId: bigint }> {
    const pool = input.pool;
    const processName = input.processName ?? 'default';

    const release = await lockfile.lock(this.lockPath, {
      stale: this.staleMs,
      retries: {
        retries: this.retries,
        minTimeout: 25,
        maxTimeout: 500,
        factor: 1.5,
        randomize: true,
      },
    });

    try {
      const range = POOLS[pool];
      const used = await this.adapter.getUsedPorts(pool);
      const cursor = this.cursors.get(pool) ?? range.start;

      let inspected = 0;
      let warned = false;

      // Walk from the cursor, wrapping once back to range.start, until we
      // cover the whole pool.
      for (let i = 0; i < range.end - range.start + 1; i++) {
        const port = range.start + ((cursor - range.start + i) % (range.end - range.start + 1));
        inspected++;

        if (!warned && inspected >= PRESSURE_THRESHOLD) {
          warned = true;
          // eslint-disable-next-line no-console
          console.warn(`[port_allocator] ${pool}: pressão na faixa (${inspected} portas inspecionadas)`);
        }

        if (used.has(port)) continue;
        if (!(await this.isPortFree(port))) continue;

        const { appPortId } = await this.adapter.recordAllocation({
          pool,
          port,
          appId: input.appId,
          processName,
        });

        // Advance cursor past the just-allocated port so the next allocation
        // in the same session does not retry it before the persistence layer
        // notices.
        this.cursors.set(pool, port + 1 > range.end ? range.start : port + 1);

        return { port, appPortId };
      }

      throw new PortPoolExhaustedError(pool);
    } finally {
      await release();
    }
  }
}

function ensureLockFile(path: string): void {
  if (existsSync(path)) return;
  try {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, '', { flag: 'wx' });
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === 'EEXIST') return;
    throw err;
  }
}
