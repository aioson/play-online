import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import lockfile from 'proper-lockfile';

// Per-hostname cross-process lock (BR-CP-10). Held during the full sequence
// `validate → admin-client.postRoute → prisma INSERT → audit log` so a second
// process can't bind the same hostname between our collision check and the
// row insert.
//
// Different hostnames lock on different files, so Caddy's native parallelism
// across distinct hostnames is preserved.
//
// SHA-256 prefix (12 hex chars / 48 bits) makes the file name cross-platform
// safe (no hostname special chars leak into the path).

export interface HostnameLockOptions {
  /**
   * Directory holding lock files. Default: /var/lock on Linux,
   * <os.tmpdir>/play-online-locks elsewhere (dev/test fallback).
   */
  lockDir?: string;
  /** Stale-lock threshold ms. Default 30_000 (same as port-allocator). */
  staleMs?: number;
  /**
   * Lock retry profile. Defaults tuned for ~5 concurrent installers; raise
   * if expected concurrency grows.
   */
  retries?: number;
}

const DEFAULT_LOCK_DIR =
  process.platform === 'linux'
    ? '/var/lock'
    : join(tmpdir(), 'play-online-locks');

export class HostnameLock {
  private readonly lockDir: string;
  private readonly staleMs: number;
  private readonly retries: number;

  constructor(opts: HostnameLockOptions = {}) {
    this.lockDir = opts.lockDir ?? DEFAULT_LOCK_DIR;
    this.staleMs = opts.staleMs ?? 30_000;
    this.retries = opts.retries ?? 10;
  }

  /** Hold a per-hostname lock for the body's lifetime. */
  async withLock<T>(hostname: string, body: () => Promise<T>): Promise<T> {
    const path = this.lockPath(hostname);
    ensureLockFile(path);
    const release = await lockfile.lock(path, {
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
      return await body();
    } finally {
      await release();
    }
  }

  /** Exposed for tests / debugging — never used at runtime by consumers. */
  lockPath(hostname: string): string {
    const digest = createHash('sha256')
      .update(hostname.toLowerCase())
      .digest('hex')
      .slice(0, 12);
    return join(this.lockDir, `play-online-caddy-${digest}.lock`);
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
