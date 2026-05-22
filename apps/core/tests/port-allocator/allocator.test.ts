import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';

import {
  PortAllocator,
  PortPoolExhaustedError,
  type AllocationAdapter,
} from '../../src/port-allocator/allocator.js';
import { POOLS, type PoolKind } from '../../src/port-allocator/pools.js';

class InMemoryAdapter implements AllocationAdapter {
  readonly used = new Map<PoolKind, Set<number>>();
  readonly records: Array<{ pool: PoolKind; port: number; appId: bigint; processName: string }> = [];
  private nextId = 1n;

  async getUsedPorts(pool: PoolKind): Promise<Set<number>> {
    return new Set(this.used.get(pool) ?? new Set());
  }

  async recordAllocation(input: {
    pool: PoolKind;
    port: number;
    appId: bigint;
    processName: string;
  }): Promise<{ appPortId: bigint }> {
    const used = this.used.get(input.pool) ?? new Set();
    if (used.has(input.port)) throw new Error(`UNIQUE port violated: ${input.port}`);
    used.add(input.port);
    this.used.set(input.pool, used);
    this.records.push(input);
    return { appPortId: this.nextId++ };
  }
}

const tmp = mkdtempSync(join(tmpdir(), 'pa-allocator-'));
let lockSeq = 0;
function newLockPath(): string {
  return join(tmp, `lock-${++lockSeq}`);
}

const alwaysFree = async () => true;

describe('PortAllocator', () => {
  let adapter: InMemoryAdapter;

  beforeEach(() => {
    adapter = new InMemoryAdapter();
  });

  it('allocates the first port in the pool starting from range.start', async () => {
    const allocator = new PortAllocator({
      adapter,
      lockPath: newLockPath(),
      isPortFree: alwaysFree,
    });

    const { port } = await allocator.allocate({ pool: 'marketplace', appId: 10n });
    expect(port).toBe(POOLS.marketplace.start);
    expect(adapter.records).toHaveLength(1);
    expect(adapter.records[0]).toMatchObject({
      pool: 'marketplace',
      port: POOLS.marketplace.start,
      processName: 'default',
      appId: 10n,
    });
  });

  it('advances cursor across multiple allocations in the same session', async () => {
    const allocator = new PortAllocator({
      adapter,
      lockPath: newLockPath(),
      isPortFree: alwaysFree,
    });

    const a = await allocator.allocate({ pool: 'marketplace', appId: 1n });
    const b = await allocator.allocate({ pool: 'marketplace', appId: 2n });
    const c = await allocator.allocate({ pool: 'marketplace', appId: 3n });

    expect([a.port, b.port, c.port]).toEqual([3300, 3301, 3302]);
  });

  it('skips ports already in use and bind-check failures', async () => {
    const blocked = new Set([3300, 3301]);
    const isPortFree = async (port: number) => !blocked.has(port);

    // pre-mark 3302 as already allocated
    adapter.used.set('marketplace', new Set([3302]));

    const allocator = new PortAllocator({
      adapter,
      lockPath: newLockPath(),
      isPortFree,
    });

    const { port } = await allocator.allocate({ pool: 'marketplace', appId: 1n });
    expect(port).toBe(3303);
  });

  it('uses custom processName for split-stack', async () => {
    const allocator = new PortAllocator({
      adapter,
      lockPath: newLockPath(),
      isPortFree: alwaysFree,
    });

    await allocator.allocate({ pool: 'marketplace', appId: 5n, processName: 'frontend' });
    await allocator.allocate({ pool: 'marketplace', appId: 5n, processName: 'backend' });

    expect(adapter.records.map((r) => r.processName)).toEqual(['frontend', 'backend']);
  });

  it('throws PortPoolExhaustedError when entire pool is bound', async () => {
    // Fill the whole pool
    const all = new Set<number>();
    for (let p = POOLS.marketplace.start; p <= POOLS.marketplace.end; p++) all.add(p);
    adapter.used.set('marketplace', all);

    const allocator = new PortAllocator({
      adapter,
      lockPath: newLockPath(),
      isPortFree: alwaysFree,
    });

    await expect(allocator.allocate({ pool: 'marketplace', appId: 1n })).rejects.toBeInstanceOf(
      PortPoolExhaustedError,
    );
  });

  it('serializes concurrent allocate() calls — distinct ports, no UNIQUE violation', async () => {
    const allocator = new PortAllocator({
      adapter,
      lockPath: newLockPath(),
      isPortFree: alwaysFree,
    });

    const results = await Promise.all(
      Array.from({ length: 10 }, (_, i) => allocator.allocate({ pool: 'marketplace', appId: BigInt(i + 1) })),
    );

    const ports = results.map((r) => r.port);
    expect(new Set(ports).size).toBe(10);
    expect(ports.every((p) => p >= 3300 && p <= 3499)).toBe(true);
  });
});
