import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { connect } from 'node:net';
import { join } from 'node:path';

// bancos-gerenciados (CAP-bgr-servidores, RULE-bgr-12, IF-bgr-08) — the core's
// side of the root helper. The core asks for one operation of a fixed list by
// connecting to /run/aioson/db-helper/<op>.sock; nothing is written to the
// connection (the operation is fixed in the unit). systemd closes it when the
// helper exits. Meanwhile the helper writes its progress to <op>.status, the
// administrator credential it generated to <server>.admin, and a log snapshot
// to <server>.log — readable by the service user only, on the /run tmpfs. The
// folder is not writable by the core on purpose: a link planted there would
// become a write as root. A missing socket means the helper is not installed
// (a VPS from before this feature, or the image).

export const HELPER_DIR = '/run/aioson/db-helper';

export const HELPER_SERVERS = ['postgresql', 'mysql', 'redis-cache', 'redis-queue'] as const;
export type HelperServer = (typeof HELPER_SERVERS)[number];
export const HELPER_ACTIONS = ['install', 'restart', 'remove', 'purge', 'logs'] as const;
export type HelperAction = (typeof HELPER_ACTIONS)[number];

/** The 21 operations — the same list as `aioson-db-helper.sh --list`. */
export const HELPER_OPS: readonly string[] = [...HELPER_SERVERS.flatMap((server) => HELPER_ACTIONS.map((action) => `${server}-${action}`)), 'mariadb-logs'];

export type HelperStep = 'requested' | 'apt_wait' | 'package' | 'starting' | 'securing' | 'done' | 'failed';

export interface HelperStatusLine {
  at: string;
  run: string;
  step: HelperStep;
  detail: string;
}

export interface HelperAdmin {
  user: string;
  password: string;
  port: number;
  unit: string;
  dataDir: string;
}

export type HelperTriggerResult = { ok: true } | { ok: false; reason: 'unavailable' | 'failed'; message: string };

const UNAVAILABLE = new Set(['ENOENT', 'ENOTDIR', 'ECONNREFUSED', 'EACCES', 'EPERM', 'EROFS']);
const STEPS = new Set<HelperStep>(['requested', 'apt_wait', 'package', 'starting', 'securing', 'done', 'failed']);

export function helperOp(server: HelperServer | 'mariadb', action: HelperAction): string {
  const op = `${server}-${action}`;
  if (!HELPER_OPS.includes(op)) throw new Error(`no helper operation '${op}'`);
  return op;
}

/** The lines of a status file; anything that is not a status line is skipped. */
export function parseStatus(text: string): HelperStatusLine[] {
  const lines: HelperStatusLine[] = [];
  for (const raw of text.split('\n')) {
    if (!raw.trim()) continue;
    try {
      const value = JSON.parse(raw) as Partial<HelperStatusLine>;
      if (typeof value.run === 'string' && typeof value.step === 'string' && STEPS.has(value.step as HelperStep)) {
        lines.push({ at: String(value.at ?? ''), run: value.run, step: value.step as HelperStep, detail: String(value.detail ?? '') });
      }
    } catch {
      /* a line still being written */
    }
  }
  return lines;
}

/** `key=value` lines of a credential file. */
export function parseAdmin(text: string): HelperAdmin | null {
  const values = new Map(
    text
      .split('\n')
      .map((line) => line.split(/=(.*)/s))
      .filter((pair): pair is [string, string] => pair.length >= 2 && Boolean(pair[0]))
      .map(([key, value]) => [key.trim(), value.trim()]),
  );
  const user = values.get('user');
  const password = values.get('password');
  const port = Number(values.get('port'));
  if (!user || !password || !Number.isInteger(port)) return null;
  return { user, password, port, unit: values.get('unit') ?? '', dataDir: values.get('data_dir') ?? '' };
}

export interface DbHelper {
  /** Whether the sockets are there (the VPS installed by the current `install.sh`). */
  available(): boolean;
  /** Asks for the operation; resolves when the helper exits (the connection closes). */
  trigger(op: string): Promise<HelperTriggerResult>;
  status(op: string): Promise<HelperStatusLine[]>;
  admin(server: HelperServer): Promise<HelperAdmin | null>;
  log(server: HelperServer | 'mariadb'): Promise<string>;
}

export interface SocketDbHelperOptions {
  dir?: string;
  /** How long the core waits for the helper to exit (installs take minutes). */
  timeoutMs?: number;
}

export class SocketDbHelper implements DbHelper {
  private readonly dir: string;
  private readonly timeoutMs: number;

  constructor(opts: SocketDbHelperOptions = {}) {
    this.dir = opts.dir ?? HELPER_DIR;
    this.timeoutMs = opts.timeoutMs ?? 16 * 60_000;
  }

  available(): boolean {
    return existsSync(join(this.dir, 'postgresql-install.sock'));
  }

  trigger(op: string): Promise<HelperTriggerResult> {
    if (!HELPER_OPS.includes(op)) return Promise.resolve({ ok: false, reason: 'failed', message: `unknown operation ${op}` });
    const path = join(this.dir, `${op}.sock`);
    return new Promise((resolve) => {
      let settled = false;
      let connected = false;
      const socket = connect({ path });
      const finish = (result: HelperTriggerResult): void => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        socket.destroy();
        resolve(result);
      };
      const timer = setTimeout(() => finish({ ok: false, reason: 'failed', message: `${op}: no end within ${this.timeoutMs} ms` }), this.timeoutMs);
      socket.on('connect', () => {
        connected = true;
      });
      socket.on('error', (err: NodeJS.ErrnoException) => {
        const code = err.code ?? '';
        finish({ ok: false, reason: !connected && UNAVAILABLE.has(code) ? 'unavailable' : 'failed', message: `${op}: ${code || err.message}` });
      });
      socket.on('close', (hadError) => {
        if (hadError) return;
        finish(connected ? { ok: true } : { ok: false, reason: 'unavailable', message: `${op}: closed before connecting` });
      });
    });
  }

  async status(op: string): Promise<HelperStatusLine[]> {
    return parseStatus(await readFile(join(this.dir, `${op}.status`), 'utf8').catch(() => ''));
  }

  async admin(server: HelperServer): Promise<HelperAdmin | null> {
    return parseAdmin(await readFile(join(this.dir, `${server}.admin`), 'utf8').catch(() => ''));
  }

  async log(server: HelperServer | 'mariadb'): Promise<string> {
    return readFile(join(this.dir, `${server}.log`), 'utf8').catch(() => '');
  }
}
