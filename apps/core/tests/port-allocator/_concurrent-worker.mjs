// Worker script for concurrent.test.ts.
// Each child opens a shared file-backed "used ports" set and allocates N
// ports through the real PortAllocator (compiled). Communicates back via IPC.

import { closeSync, openSync, readFileSync, writeFileSync } from 'node:fs';
import lockfile from 'proper-lockfile';

import { PortAllocator } from '../../dist/port-allocator/allocator.js';

const { lockPath, sharedPath, pool, count, appIdOffset } = JSON.parse(process.argv[2]);

// Ensure shared used-ports file exists (race-safe).
try {
  closeSync(openSync(sharedPath, 'wx'));
  writeFileSync(sharedPath, '[]');
} catch (err) {
  if (err.code !== 'EEXIST') throw err;
}

const sharedLockPath = sharedPath + '.lock';
try {
  closeSync(openSync(sharedLockPath, 'wx'));
} catch (err) {
  if (err.code !== 'EEXIST') throw err;
}

// File-backed adapter: simulates the cross-process state Prisma would hold,
// using a second lock so the read+write of the JSON itself is atomic.
const adapter = {
  async getUsedPorts() {
    const release = await lockfile.lock(sharedLockPath, {
      stale: 5000,
      retries: { retries: 50, minTimeout: 10, maxTimeout: 200, factor: 1.5, randomize: true },
    });
    try {
      const raw = readFileSync(sharedPath, 'utf8') || '[]';
      return new Set(JSON.parse(raw));
    } finally {
      await release();
    }
  },
  async recordAllocation({ port }) {
    const release = await lockfile.lock(sharedLockPath, {
      stale: 5000,
      retries: { retries: 50, minTimeout: 10, maxTimeout: 200, factor: 1.5, randomize: true },
    });
    try {
      const raw = readFileSync(sharedPath, 'utf8') || '[]';
      const arr = JSON.parse(raw);
      if (arr.includes(port)) {
        throw new Error(`UNIQUE port violated: ${port}`);
      }
      arr.push(port);
      writeFileSync(sharedPath, JSON.stringify(arr));
      return { appPortId: BigInt(arr.length) };
    } finally {
      await release();
    }
  },
};

const allocator = new PortAllocator({
  adapter,
  lockPath,
  // Skip bind-check — we test file-lock semantics, not real socket binding.
  isPortFree: async () => true,
  staleMs: 10_000,
  retries: 100,
});

const ports = [];
try {
  for (let i = 0; i < count; i++) {
    const result = await allocator.allocate({
      pool,
      appId: BigInt(appIdOffset + i),
      processName: `default-${i}`,
    });
    ports.push(result.port);
  }
  process.send?.({ ok: true, ports });
} catch (err) {
  process.send?.({ ok: false, error: String(err?.stack ?? err) });
} finally {
  process.exit(0);
}
