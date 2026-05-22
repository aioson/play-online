// C1 harness criterion (AC-RC-02): file-lock keeps allocations unique
// across separate OS processes.
//
// 5 forked workers, each allocating 10 ports → 50 unique ports total, no
// UNIQUE violations from the shared file-backed adapter, all within the
// marketplace range.

import { fork } from 'node:child_process';
import { existsSync, mkdtempSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

import { POOLS } from '../../src/port-allocator/pools.js';

const WORKER_COUNT = 5;
const PER_WORKER = 10;
const TOTAL = WORKER_COUNT * PER_WORKER;

// Allocator code is consumed by the worker as compiled JS (dist/), since
// child_process.fork doesn't have a TS transformer hooked up. The build is
// a workspace-wide prerequisite; we ensure it ran before this test.
const distEntry = resolve(__dirname, '../../dist/port-allocator/allocator.js');

describe('PortAllocator — cross-process concurrency (file-lock)', () => {
  beforeAll(() => {
    if (!existsSync(distEntry)) {
      throw new Error(
        `Missing compiled allocator at ${distEntry}. ` +
          'Run `pnpm --filter @aioson-play-online/core build` before this test (CI does this automatically).',
      );
    }
    // Sanity: dist should be reasonably recent (no strict mtime check — just file shape).
    expect(statSync(distEntry).size).toBeGreaterThan(0);
  });

  it(
    `${WORKER_COUNT} concurrent processes allocate ${TOTAL} unique ports (AC-RC-02 / C1)`,
    async () => {
      const tmp = mkdtempSync(join(tmpdir(), 'pa-concurrent-'));
      const lockPath = join(tmp, 'port-allocator.lock');
      const sharedPath = join(tmp, 'used-ports.json');
      const workerScript = resolve(__dirname, '_concurrent-worker.mjs');

      const results = await Promise.all(
        Array.from({ length: WORKER_COUNT }, (_, i) =>
          runWorker(workerScript, {
            lockPath,
            sharedPath,
            pool: 'marketplace',
            count: PER_WORKER,
            appIdOffset: i * 1000,
          }),
        ),
      );

      const allPorts = results.flatMap((r) => r.ports);
      expect(allPorts).toHaveLength(TOTAL);

      const unique = new Set(allPorts);
      expect(unique.size).toBe(TOTAL);

      const { start, end } = POOLS.marketplace;
      for (const port of allPorts) {
        expect(port).toBeGreaterThanOrEqual(start);
        expect(port).toBeLessThanOrEqual(end);
      }
    },
    60_000,
  );
});

interface WorkerOk {
  ok: true;
  ports: number[];
}
interface WorkerErr {
  ok: false;
  error: string;
}

function runWorker(
  scriptPath: string,
  payload: {
    lockPath: string;
    sharedPath: string;
    pool: string;
    count: number;
    appIdOffset: number;
  },
): Promise<{ ports: number[] }> {
  return new Promise((resolve, reject) => {
    const child = fork(scriptPath, [JSON.stringify(payload)], {
      stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
    });
    let received: WorkerOk | WorkerErr | undefined;
    child.on('message', (msg) => {
      received = msg as WorkerOk | WorkerErr;
    });
    child.on('exit', (code) => {
      if (!received) {
        reject(new Error(`Worker exited (code=${code}) without sending a message`));
        return;
      }
      if (!received.ok) {
        reject(new Error(`Worker reported failure: ${received.error}`));
        return;
      }
      resolve({ ports: received.ports });
    });
    child.on('error', reject);
  });
}
