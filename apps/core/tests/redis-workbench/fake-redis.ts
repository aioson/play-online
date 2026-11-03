import type { RedisCommandClient } from '../../src/db-servers/redis-client.js';

// bancos-gerenciados (CAP-bgr-bancada-redis) — a Redis in memory that answers
// the commands the workbench sends: SCAN (MATCH, COUNT, TYPE) by an index
// cursor, TYPE, PTTL, the readers by type, EXPIRE/PERSIST, DUMP/RESTORE (a
// JSON payload; RESTORE answers BUSYKEY over an existing key), UNLINK, DBSIZE,
// INFO, FLUSHALL, GET/SET. Time is a field the test moves.

type Entry =
  | { type: 'string'; value: string; expiresAt: number | null }
  | { type: 'hash'; value: Map<string, string>; expiresAt: number | null }
  | { type: 'list'; value: string[]; expiresAt: number | null }
  | { type: 'set'; value: Set<string>; expiresAt: number | null }
  | { type: 'zset'; value: Map<string, number>; expiresAt: number | null };

export class FakeRedis {
  readonly data = new Map<string, Entry>();
  readonly commands: string[][] = [];
  now = 1_000_000;
  info = { used_memory: '2097152', maxmemory: '268435456', maxmemory_policy: 'noeviction', aof_enabled: '1', keyspace_hits: '90', keyspace_misses: '10' };
  /** Every SCAN page holds at most this many keys (to exercise the cursor). */
  scanBatch = 1000;

  set(key: string, value: string, ttlMs?: number): void {
    this.data.set(key, { type: 'string', value, expiresAt: ttlMs ? this.now + ttlMs : null });
  }
  hash(key: string, value: Record<string, string>): void {
    this.data.set(key, { type: 'hash', value: new Map(Object.entries(value)), expiresAt: null });
  }
  list(key: string, value: string[]): void {
    this.data.set(key, { type: 'list', value: [...value], expiresAt: null });
  }
  sset(key: string, value: string[]): void {
    this.data.set(key, { type: 'set', value: new Set(value), expiresAt: null });
  }
  zset(key: string, value: Record<string, number>): void {
    this.data.set(key, { type: 'zset', value: new Map(Object.entries(value)), expiresAt: null });
  }

  private live(key: string): Entry | undefined {
    const entry = this.data.get(key);
    if (entry && entry.expiresAt !== null && entry.expiresAt <= this.now) {
      this.data.delete(key);
      return undefined;
    }
    return entry;
  }

  private keys(): string[] {
    return [...this.data.keys()].filter((key) => this.live(key)).sort();
  }

  client(): RedisCommandClient {
    return {
      call: async (command, ...args) => this.run(command, args.map((arg) => (Buffer.isBuffer(arg) ? arg : String(arg))), false),
      callBuffer: async (command, ...args) => this.run(command, args.map((arg) => (Buffer.isBuffer(arg) ? arg : String(arg))), true),
      close: async () => undefined,
    };
  }

  private run(command: string, args: Array<string | Buffer>, buffer: boolean): unknown {
    const name = command.toUpperCase();
    const a = args.map((arg) => (Buffer.isBuffer(arg) ? arg.toString('latin1') : arg));
    this.commands.push([name, ...a]);
    const key = a[0]!;
    switch (name) {
      case 'SCAN': {
        const start = Number(a[0]);
        const match = a[a.findIndex((x) => x.toUpperCase() === 'MATCH') + 1] ?? '*';
        const typeAt = a.findIndex((x) => x.toUpperCase() === 'TYPE');
        const regex = new RegExp(`^${match.replace(/[.+^${}()|\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`);
        const all = this.keys();
        const slice = all.slice(start, start + this.scanBatch);
        const next = start + this.scanBatch >= all.length ? '0' : String(start + this.scanBatch);
        const found = slice.filter((k) => regex.test(k) && (typeAt < 0 || this.live(k)!.type === a[typeAt + 1]));
        return [next, found];
      }
      case 'TYPE':
        return this.live(key)?.type ?? 'none';
      case 'TTL': {
        const entry = this.live(key);
        if (!entry) return -2;
        return entry.expiresAt === null ? -1 : Math.ceil((entry.expiresAt - this.now) / 1000);
      }
      case 'PTTL': {
        const entry = this.live(key);
        if (!entry) return -2;
        return entry.expiresAt === null ? -1 : entry.expiresAt - this.now;
      }
      case 'EXISTS':
        return a.filter((k) => this.live(k)).length;
      case 'EXPIRE': {
        const entry = this.live(key);
        if (!entry) return 0;
        entry.expiresAt = this.now + Number(a[1]) * 1000;
        return 1;
      }
      case 'PERSIST': {
        const entry = this.live(key);
        if (!entry || entry.expiresAt === null) return 0;
        entry.expiresAt = null;
        return 1;
      }
      case 'DUMP': {
        const entry = this.live(key);
        if (!entry) return null;
        const value = entry.value instanceof Map ? [...entry.value] : entry.value instanceof Set ? [...entry.value] : entry.value;
        const payload = Buffer.from(JSON.stringify({ type: entry.type, value }));
        return buffer ? payload : payload.toString();
      }
      case 'RESTORE': {
        if (this.live(key)) throw new Error('BUSYKEY Target key name already exists.');
        const parsed = JSON.parse((args[2] as Buffer).toString()) as { type: Entry['type']; value: unknown };
        const ttl = Number(a[1]);
        const expiresAt = ttl > 0 ? this.now + ttl : null;
        const value = parsed.type === 'hash' || parsed.type === 'zset' ? new Map(parsed.value as Array<[string, never]>) : parsed.type === 'set' ? new Set(parsed.value as string[]) : parsed.value;
        this.data.set(key, { type: parsed.type, value, expiresAt } as Entry);
        return 'OK';
      }
      case 'UNLINK':
      case 'DEL': {
        let n = 0;
        for (const k of a) if (this.live(k) && this.data.delete(k)) n += 1;
        return n;
      }
      case 'GET': {
        const entry = this.live(key);
        if (!entry) return null;
        if (entry.type !== 'string') throw new Error('WRONGTYPE Operation against a key holding the wrong kind of value');
        return entry.value;
      }
      case 'SET':
        this.set(key, a[1]!);
        return 'OK';
      case 'STRLEN':
        return (this.live(key) as { value: string } | undefined)?.value.length ?? 0;
      case 'GETRANGE': {
        const text = ((this.live(key) as { value: string } | undefined)?.value ?? '').slice(Number(a[1]), Number(a[2]) + 1);
        return buffer ? Buffer.from(text) : text;
      }
      case 'HLEN':
        return (this.live(key)?.value as Map<string, string>).size;
      case 'HSCAN':
        return ['0', [...(this.live(key)!.value as Map<string, string>)].flat()];
      case 'LLEN':
        return (this.live(key)?.value as string[] | undefined)?.length ?? 0;
      case 'LRANGE': {
        const entry = this.live(key);
        if (!entry) return [];
        if (entry.type !== 'list') throw new Error('WRONGTYPE Operation against a key holding the wrong kind of value');
        const end = Number(a[2]) < 0 ? entry.value.length + Number(a[2]) + 1 : Number(a[2]) + 1;
        return entry.value.slice(Number(a[1]), end);
      }
      case 'SCARD':
        return (this.live(key)?.value as Set<string>).size;
      case 'SSCAN':
        return ['0', [...(this.live(key)!.value as Set<string>)]];
      case 'ZCARD':
        return (this.live(key)?.value as Map<string, number> | undefined)?.size ?? 0;
      case 'ZRANGE':
        return [...(this.live(key)!.value as Map<string, number>)].sort((x, y) => x[1] - y[1]).flatMap(([m, s]) => [m, String(s)]);
      case 'DBSIZE':
        return this.keys().length;
      case 'INFO': {
        return Object.entries(this.info).map(([k, v]) => `${k}:${v}`).join('\r\n');
      }
      case 'FLUSHALL':
        this.data.clear();
        return 'OK';
      case 'PING':
        return 'PONG';
      default:
        throw new Error(`ERR unknown command '${command}'`);
    }
  }
}
