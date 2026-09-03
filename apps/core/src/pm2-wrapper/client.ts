// Thin promise wrapper around the `pm2` npm package.
// The pm2 npm package has no official types and uses callback APIs. We type
// only the subset we consume, and keep all platform-IPC concerns confined to
// this file so the rest of the code can be tested with a mock implementation.
//
// Architecture decision (architecture-aioson-play-online.md): use the pm2 npm
// IPC API, not `pm2` shelled out — overhead + parsing.

export interface Pm2StartOptions {
  /** Path to the ecosystem .config.js — PM2 reads `apps[]` from it. */
  config: string;
}

export interface Pm2Process {
  name: string;
  pmId: number;
  status: 'online' | 'stopping' | 'stopped' | 'launching' | 'errored' | 'one-launch-status';
  restartTime: number;
  unstableRestarts: number;
}

export interface Pm2ClientLike {
  connect(): Promise<void>;
  disconnect(): void;
  startEcosystem(opts: Pm2StartOptions): Promise<void>;
  stop(identifier: string): Promise<void>;
  restart(identifier: string): Promise<void>;
  delete(identifier: string): Promise<void>;
  describe(identifier: string): Promise<Pm2Process | null>;
  list(): Promise<Pm2Process[]>;
  /**
   * Persist the current process list to PM2's dump file (`pm2 save`).
   *
   * AC-RC-15 depende disto: `aioson-play-online-resurrect.service` roda
   * `pm2 resurrect` no boot, e o resurrect só replaya o que estiver no dump.
   * Sem uma chamada explícita, o arquivo nunca existe e um reboot derruba
   * todos os apps instalados em definitivo.
   */
  dump(): Promise<void>;
}

// Minimal shape of the pm2 npm API surface we touch. Kept private to this
// module.
interface RawPm2Module {
  connect(cb: (err: unknown) => void): void;
  disconnect(): void;
  start(cfg: unknown, cb: (err: unknown) => void): void;
  stop(id: string, cb: (err: unknown) => void): void;
  restart(id: string, cb: (err: unknown) => void): void;
  delete(id: string, cb: (err: unknown) => void): void;
  describe(id: string, cb: (err: unknown, list: RawPm2Process[]) => void): void;
  list(cb: (err: unknown, list: RawPm2Process[]) => void): void;
  /** `pm2 save` na API programática. */
  dump(cb: (err: unknown) => void): void;
}

interface RawPm2Process {
  name?: string;
  pm_id?: number;
  pm2_env?: {
    status?: Pm2Process['status'];
    restart_time?: number;
    unstable_restarts?: number;
  };
}

function adapt(raw: RawPm2Process): Pm2Process {
  return {
    name: raw.name ?? '',
    pmId: raw.pm_id ?? -1,
    status: raw.pm2_env?.status ?? 'errored',
    restartTime: raw.pm2_env?.restart_time ?? 0,
    unstableRestarts: raw.pm2_env?.unstable_restarts ?? 0,
  };
}

function promisify0(fn: (cb: (err: unknown) => void) => void): () => Promise<void> {
  return () =>
    new Promise((resolve, reject) => {
      fn((err) => (err ? reject(err) : resolve()));
    });
}

function promisify1<T>(fn: (arg: T, cb: (err: unknown) => void) => void): (arg: T) => Promise<void> {
  return (arg: T) =>
    new Promise((resolve, reject) => {
      fn(arg, (err) => (err ? reject(err) : resolve()));
    });
}

function promisifyListLike(
  fn: (cb: (err: unknown, list: RawPm2Process[]) => void) => void,
): () => Promise<Pm2Process[]> {
  return () =>
    new Promise((resolve, reject) => {
      fn((err, list) => (err ? reject(err) : resolve((list ?? []).map(adapt))));
    });
}

function promisifyDescribe(
  fn: (id: string, cb: (err: unknown, list: RawPm2Process[]) => void) => void,
): (id: string) => Promise<Pm2Process | null> {
  return (id: string) =>
    new Promise((resolve, reject) => {
      fn(id, (err, list) => {
        if (err) return reject(err);
        if (!list || list.length === 0) return resolve(null);
        resolve(adapt(list[0]!));
      });
    });
}

export class Pm2Client implements Pm2ClientLike {
  private connected = false;

  constructor(private readonly raw: RawPm2Module) {}

  async connect(): Promise<void> {
    if (this.connected) return;
    await promisify0(this.raw.connect.bind(this.raw))();
    this.connected = true;
  }

  disconnect(): void {
    if (!this.connected) return;
    this.raw.disconnect();
    this.connected = false;
  }

  async startEcosystem(opts: Pm2StartOptions): Promise<void> {
    // Shape pm2 accepts: { script: '<config-file>' }. When the path ends in
    // .config.js, pm2 reads apps[] from module.exports.
    await new Promise<void>((resolve, reject) => {
      this.raw.start(opts.config, (err) => (err ? reject(err) : resolve()));
    });
  }

  stop(identifier: string): Promise<void> {
    return promisify1(this.raw.stop.bind(this.raw))(identifier);
  }

  restart(identifier: string): Promise<void> {
    return promisify1(this.raw.restart.bind(this.raw))(identifier);
  }

  delete(identifier: string): Promise<void> {
    return promisify1(this.raw.delete.bind(this.raw))(identifier);
  }

  describe(identifier: string): Promise<Pm2Process | null> {
    return promisifyDescribe(this.raw.describe.bind(this.raw))(identifier);
  }

  list(): Promise<Pm2Process[]> {
    return promisifyListLike(this.raw.list.bind(this.raw))();
  }

  dump(): Promise<void> {
    return promisify0(this.raw.dump.bind(this.raw))();
  }
}

/**
 * Lazy factory — only requires('pm2') when called, so test files that import
 * the rest of the module don't trigger PM2 daemon spawn at import time.
 */
export async function createPm2Client(): Promise<Pm2Client> {
  const mod = (await import('pm2')) as unknown as { default?: RawPm2Module } & RawPm2Module;
  const raw = (mod.default ?? mod) as RawPm2Module;
  const client = new Pm2Client(raw);
  await client.connect();
  return client;
}
