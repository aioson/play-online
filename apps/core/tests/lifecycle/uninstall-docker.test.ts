import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { DockerCommandError } from '../../src/docker/client.js';
import type { DockerCommandResult, DockerCommandRunner, DockerRunOptions } from '../../src/docker/types.js';
import { OperationStore } from '../../src/operations/operation-store.js';
import { AppDomains } from '../../src/play-channel/domain.js';
import { PlayChannelRefusal } from '../../src/play-channel/publish.js';
import { AppRemoval } from '../../src/play-channel/remove.js';

// CAP-pdvb-app-removal (AC-pdvb-26, BR-pdvb-25) and CAP-pdvb-domains
// (AC-pdvb-36, BR-pdvb-22) on the Docker engine: the data is copied before
// anything goes, a copy that fails deletes nothing, and an address another app
// has stays with it.

class DumpingDocker implements DockerCommandRunner {
  readonly calls: string[][] = [];
  failCleanup = false;
  constructor(private readonly fail: Error | null = null, private readonly failOn = 'exec') {}
  async run(args: string[], _opts?: DockerRunOptions): Promise<DockerCommandResult> {
    this.calls.push(args);
    if (args[0] === 'rm' && this.failCleanup) throw new Error('Docker unavailable');
    if (args[0] === 'ps') return { stdout: 'aioson-app-loja\naioson-app-loja-db\naioson-app-loja-redis\n', stderr: '' };
    if (args[0] === 'volume' && args[1] === 'ls') return { stdout: 'aioson-app-loja-db\n', stderr: '' };
    if (args[0] === 'inspect') return { stdout: 'running', stderr: '' };
    if (args[0] === 'exec') return { stdout: 'OK\n', stderr: '' };
    return { stdout: '', stderr: '' };
  }
  async runToFile(args: string[], file: string): Promise<{ bytes: number; stderr: string }> {
    this.calls.push(['>file', ...args]);
    if (this.fail && args[0] === this.failOn) throw this.fail;
    writeFileSync(file, `-- dump of ${args.join(' ')}\n`);
    return { bytes: 10, stderr: '' };
  }
}

function setup(over: { docker?: DumpingDocker; database?: false | 'mysql'; redis?: boolean; sqlite?: boolean } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'remove-'));
  const stateDir = join(root, 'state');
  const installRoot = join(root, 'opt');
  mkdirSync(join(installRoot, 'apps', 'loja'), { recursive: true });
  writeFileSync(join(installRoot, 'apps', 'loja', '.env'), 'X=1\n');
  if (over.sqlite) {
    mkdirSync(join(stateDir, 'apps', 'loja'), { recursive: true });
    writeFileSync(join(stateDir, 'apps', 'loja', 'data.json'), JSON.stringify({ sqlite: 'data/app.db', folders: ['data'] }));
  }
  const deleted: unknown[] = [];
  const audits: Array<Record<string, unknown>> = [];
  const app = {
    id: 9n,
    slug: 'loja',
    appDatabase: over.database === false ? null : { engine: over.database ?? 'postgresql', databaseName: 'loja', username: 'loja' },
    appRedis: over.redis ? { id: 1n } : null,
    domains: [{ hostname: 'loja.exemplo.com' }],
  };
  const credentials: unknown[] = [];
  const prisma = { $transaction: (ops: Promise<unknown>[]) => Promise.all(ops), workbenchCredential: { deleteMany: async (q: unknown) => credentials.push(q) }, app: { findUnique: async () => app, delete: async (q: unknown) => { deleted.push(q); } } };
  const docker = over.docker ?? new DumpingDocker();
  const unbound: string[] = [];
  const operations = new OperationStore(join(stateDir, 'operations'));
  const removal = new AppRemoval({
    prisma: prisma as never,
    docker,
    audit: { log: (event: Record<string, unknown>) => audits.push(event) } as never,
    operations,
    stateDir,
    installRoot,
    unbindDomain: async (_slug, host) => { unbound.push(host); },
  });
  return { removal, docker, credentials, deleted, audits, unbound, operations, installRoot };
}

describe('AC-pdvb-26 removing an app on the Docker engine', () => {
  it('AC-vad-07: dumps the database first, then removes containers, volumes, network, route and record', async () => {
    const s = setup();
    const result = await s.removal.remove('loja', 'usr_1');
    expect(result.backup_path).toMatch(/backups[\\/]loja-[^\\/]+[\\/]database\.sql$/);
    expect(readFileSync(result.backup_path!, 'utf8')).toContain('pg_dump');
    const order = s.docker.calls.map((call) => call[0] === '>file' ? 'dump' : call[0] === 'rm' ? `rm ${call.at(-1)}` : call[0]);
    expect(order.indexOf('dump')).toBeLessThan(order.indexOf('rm aioson-app-loja'));
    expect(order).toEqual(expect.arrayContaining(['rm aioson-app-loja', 'rm aioson-app-loja-db', 'rm aioson-app-loja-redis']));
    expect(s.docker.calls).toEqual(expect.arrayContaining([['network', 'rm', 'aioson-app-loja'], ['volume', 'rm', '--force', 'aioson-app-loja-db']]));
    expect(s.unbound).toEqual(['loja.exemplo.com']);
    expect(s.deleted).toHaveLength(1);
    expect(s.credentials).toEqual([{ where: { serverKey: 'app:9' } }]);
    expect(existsSync(join(s.installRoot, 'apps', 'loja'))).toBe(false);
    expect(s.audits.at(-1)).toMatchObject({ appId: null, appSlug: 'loja', action: 'uninstall', result: 'success' });
  });

  it('copies the SQLite of the data folder along with the database, into one folder', async () => {
    const s = setup({ sqlite: true });
    const result = await s.removal.remove('loja', 'u');
    expect(result.backup_path).toMatch(/loja-[^\\/]+$/);
    const metadata = JSON.parse(readFileSync(join(result.backup_path!, 'copy.json'), 'utf8'));
    expect(metadata.slug).toBe('loja');
    expect(metadata.files).toEqual(['database.sql', 'sqlite.tar']);
    expect(Number.isFinite(Date.parse(metadata.createdAt))).toBe(true);
    expect(existsSync(join(result.backup_path!, 'database.sql'))).toBe(true);
    expect(existsSync(join(result.backup_path!, 'sqlite.tar'))).toBe(true);
    const copy = s.docker.calls.find((call) => call[0] === '>file' && call[1] === 'run');
    expect(copy).toEqual(expect.arrayContaining(['type=volume,source=aioson-app-loja-data,target=/data,readonly,volume-nocopy', 'app.db']));
    expect(copy?.join(' ')).toContain('-wal -journal');
  });

  it('backs up MySQL and Redis with neither credential on the Docker command line', async () => {
    const s = setup({ database: 'mysql', redis: true });
    const { backup_path: backup } = await s.removal.remove('loja', 'u');
    expect(readFileSync(join(backup!, 'database.sql'), 'utf8')).toContain('mysqldump --single-transaction');
    expect(readFileSync(join(backup!, 'redis.rdb'), 'utf8')).toContain('/data/dump.rdb');
    expect(s.docker.calls).toContainEqual(['exec', 'aioson-app-loja-redis', 'sh', '-c', 'REDISCLI_AUTH="$REDIS_PASSWORD" exec redis-cli SAVE']);
  });

  it('an app with nothing to copy answers backup_path null', async () => {
    expect((await setup({ database: false }).removal.remove('loja', 'u')).backup_path).toBeNull();
  });

  it('BR-pdvb-25: a full disk stops the removal with disk_low and deletes nothing', async () => {
    const full = Object.assign(new Error('ENOSPC: no space left on device, write'), { code: 'ENOSPC' });
    const s = setup({ docker: new DumpingDocker(full) });
    const err = await s.removal.remove('loja', 'u').then(() => null, (e: unknown) => e);
    expect(err).toBeInstanceOf(PlayChannelRefusal);
    expect((err as PlayChannelRefusal).code).toBe('disk_low');
    expect(s.docker.calls.some((call) => call[0] === 'rm' || call[0] === 'volume' || call[0] === 'network')).toBe(false);
    expect(s.deleted).toEqual([]);
    expect(await s.operations.running()).toBeNull();
  });

  it('another failure of the copy is unknown, and still deletes nothing', async () => {
    const s = setup({ docker: new DumpingDocker(new DockerCommandError('pg_dump: error: connection refused', 1, '', '')) });
    await expect(s.removal.remove('loja', 'u')).rejects.toMatchObject({ code: 'unknown' });
    expect(s.deleted).toEqual([]);
  });

  it('unpauses the app when the SQLite copy fails and keeps every resource', async () => {
    const full = Object.assign(new Error('No space left on device'), { code: 'ENOSPC' });
    const s = setup({ docker: new DumpingDocker(full, 'run'), sqlite: true });
    await expect(s.removal.remove('loja', 'u')).rejects.toMatchObject({ code: 'disk_low' });
    expect(s.docker.calls.filter(([verb]) => verb === 'pause' || verb === 'unpause').map(([verb]) => verb)).toEqual(['pause', 'unpause']);
    expect(s.docker.calls.some(([verb, action]) => verb === 'rm' || action === 'rm')).toBe(false);
    expect(s.deleted).toEqual([]);
  });

  it('keeps the completed backup and releases the lock when cleanup must be retried', async () => {
    const s = setup();
    s.docker.failCleanup = true;
    await expect(s.removal.remove('loja', 'u')).rejects.toMatchObject({ code: 'unknown' });
    expect(await s.operations.running()).toBeNull();
    s.docker.failCleanup = false;
    const { backup_path: backup } = await s.removal.remove('loja', 'u');
    expect(existsSync(backup!)).toBe(true);
    expect(s.docker.calls.filter(([verb]) => verb === '>file')).toHaveLength(1);
    expect(s.deleted).toHaveLength(1);
    expect(s.credentials).toEqual([{ where: { serverKey: 'app:9' } }]);
  });
});

describe('AC-pdvb-36 the address of an app', () => {
  function domains(bind: unknown) {
    const unbound: string[] = [];
    const app = { id: 9n, slug: 'loja', ports: [{ port: 3301 }], domains: [{ hostname: 'antigo.exemplo.com', certStatus: 'issued' }] };
    const d = new AppDomains({
      prisma: { app: { findUnique: async () => app } } as never,
      proxy: { bind: async () => bind as never, unbind: async ({ hostname }: { hostname: string }) => { unbound.push(hostname); return { ok: true, appDomainId: 1n }; } } as never,
    });
    return { d, unbound };
  }

  it('binds the new host, asks for its certificate and lets the old one go', async () => {
    const { d, unbound } = domains({ ok: true, appDomainId: 2n, caddyRouteId: 'r', certStatus: 'pending' });
    expect(await d.set('loja', 'Loja.Exemplo.com.', 'u')).toEqual({ host: 'loja.exemplo.com', tls: false });
    expect(unbound).toEqual(['antigo.exemplo.com']);
  });

  it('the host it already has answers as it is', async () => {
    expect(await domains(null).d.set('loja', 'antigo.exemplo.com', 'u')).toEqual({ host: 'antigo.exemplo.com', tls: true });
  });

  it('BR-pdvb-22: a host of another app is host_in_use; a bad host is host_invalid', async () => {
    await expect(domains({ ok: false, reason: 'hostname_taken', errorMessage: 'taken' }).d.set('loja', 'x.com', 'u')).rejects.toMatchObject({ code: 'host_in_use', status: 409 });
    await expect(domains({ ok: false, reason: 'invalid_hostname', errorMessage: 'bad' }).d.set('loja', 'not a host', 'u')).rejects.toMatchObject({ code: 'host_invalid', status: 400 });
  });
});
