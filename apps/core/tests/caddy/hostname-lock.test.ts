import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { HostnameLock } from '../../src/caddy/hostname-lock.js';

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

describe('HostnameLock', () => {
  let dir: string;
  let lock: HostnameLock;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'play-online-hostname-lock-'));
    lock = new HostnameLock({ lockDir: dir, staleMs: 5_000, retries: 20 });
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('lockPath uses sha256(lower(hostname)) prefix — case-insensitive + deterministic', () => {
    const p1 = lock.lockPath('Demo.Example.com');
    const p2 = lock.lockPath('demo.example.com');
    expect(p1).toBe(p2);
    expect(p1).toMatch(/play-online-caddy-[0-9a-f]{12}\.lock$/);
  });

  it('different hostnames map to different lock files', () => {
    expect(lock.lockPath('a.example.com')).not.toBe(
      lock.lockPath('b.example.com'),
    );
  });

  it('withLock executes the body and releases on success', async () => {
    let ran = false;
    const result = await lock.withLock('demo.example.com', async () => {
      ran = true;
      return 42;
    });
    expect(ran).toBe(true);
    expect(result).toBe(42);

    // After release, the same hostname is lockable again immediately.
    const second = await lock.withLock('demo.example.com', async () => 7);
    expect(second).toBe(7);
  });

  it('releases the lock even when the body throws', async () => {
    await expect(
      lock.withLock('throwy.example.com', async () => {
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');

    // Lock is still acquirable.
    await expect(
      lock.withLock('throwy.example.com', async () => 'ok'),
    ).resolves.toBe('ok');
  });

  it('serializes concurrent calls for the same hostname', async () => {
    let inFlight = 0;
    let maxConcurrent = 0;
    const observations: number[] = [];

    const body = async () => {
      inFlight++;
      observations.push(inFlight);
      maxConcurrent = Math.max(maxConcurrent, inFlight);
      await wait(40);
      inFlight--;
    };

    await Promise.all([
      lock.withLock('busy.example.com', body),
      lock.withLock('busy.example.com', body),
      lock.withLock('busy.example.com', body),
    ]);

    expect(maxConcurrent).toBe(1);
    expect(observations).toEqual([1, 1, 1]);
  });

  it('parallelizes across distinct hostnames', async () => {
    let inFlight = 0;
    let maxConcurrent = 0;

    const body = async () => {
      inFlight++;
      maxConcurrent = Math.max(maxConcurrent, inFlight);
      await wait(60);
      inFlight--;
    };

    const t0 = Date.now();
    await Promise.all([
      lock.withLock('a.example.com', body),
      lock.withLock('b.example.com', body),
      lock.withLock('c.example.com', body),
    ]);
    const elapsed = Date.now() - t0;

    expect(maxConcurrent).toBeGreaterThanOrEqual(2);
    // Loose upper bound — 3 parallel ~60ms tasks finish well under 180ms
    // if they actually parallelize. We pad for CI jitter.
    expect(elapsed).toBeLessThan(150);
  });
});
