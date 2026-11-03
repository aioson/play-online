import { describe, expect, it, vi } from 'vitest';

import { AuditLogger } from '../../src/audit/logger.js';
import type { AuditAdapter, AuditEvent } from '../../src/audit/types.js';
import type { HelperServer } from '../../src/db-servers/helper-client.js';
import type { InstallForm } from '../../src/db-servers/install-form.js';
import { ServerActionError, ServerActions } from '../../src/db-servers/server-actions.js';
import type { JobOperation, JobView } from '../../src/db-servers/server-jobs.js';
import type { PanelEngine } from '../../src/db-servers/server-status.js';
import { DumpError } from '../../src/dumps/sql-dump.js';
import { FakeAccess, FakeRegistry } from './fakes.js';

// bancos-gerenciados (CAP-bgr-servidores, RULE-bgr-10, RULE-bgr-11,
// RULE-bgr-12, AC-bgr-22, AC-bgr-42, AC-bgr-38) — what Serviços does to a
// server: the refusals, keeping or deleting the data, the cap within its
// limits, the admin password through the server's own connection, and the
// audit of each.

class CapturingAudit implements AuditAdapter {
  events: AuditEvent[] = [];
  async write(event: AuditEvent): Promise<void> {
    this.events.push(event);
  }
  async deleteOlderThan(): Promise<number> {
    return 0;
  }
}

const MB = 1024 * 1024;

function setup(opts: { form?: InstallForm; panel?: PanelEngine; apps?: Partial<Record<HelperServer, string[]>>; dumpFails?: boolean } = {}) {
  const registry = new FakeRegistry();
  const access = new FakeAccess();
  const audit = new CapturingAudit();
  const started: Array<{ key: string; operation: JobOperation }> = [];
  const dumps = {
    dumpDatabase: vi.fn(async (input: { source: { database: string } }) => {
      if (opts.dumpFails) throw new DumpError('disk_full', 'No space left on device');
      return { id: '1', file: `${input.source.database}.sql.gz`, path: '/x', bytes: 1 };
    }),
    dumpRedis: vi.fn(async () => ({ id: '2', file: 'redis-queue.jsonl', path: '/x', bytes: 1 })),
  };
  const actions = new ServerActions({
    registry: registry as never,
    jobs: {
      start: async (key, operation) => {
        started.push({ key, operation });
        return { id: String(started.length), serverKey: key, operation, state: 'requested' } as JobView;
      },
    },
    helper: { admin: async () => null, trigger: async () => ({ ok: true }), log: async () => 'log lines' },
    access,
    dumps: dumps as never,
    audit: new AuditLogger({ adapter: audit }),
    installForm: () => opts.form ?? 'vps',
    panelEngine: async () => opts.panel ?? 'mariadb',
    linkedApps: async (key) => opts.apps?.[key] ?? [],
    distro: () => 'ubuntu',
    totalMemoryBytes: () => 4096 * MB,
    generatePassword: () => 'New-admin-password-0123456789',
  });
  registry.add({ key: 'postgresql', engine: 'postgresql', port: 5432, unit: 'postgresql@14-main' }, { user: 'aioson_admin', password: 'old', port: 5432 });
  registry.add({ key: 'redis-queue', engine: 'redis', port: 6380, unit: 'redis-server@queue' }, { user: 'aioson_admin', password: 'old', port: 6380 });
  return { actions, registry, access, audit, started, dumps };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

describe('install and restart', () => {
  it('RULE-bgr-11: only on a VPS set up by install.sh', async () => {
    await expect(setup({ form: 'image' }).actions.install('postgresql', 'u')).rejects.toMatchObject({ reason: 'install_form', detail: { installForm: 'image' } });
    await expect(setup({ form: 'legacy_vps' }).actions.install('redis-cache', 'u')).rejects.toMatchObject({ reason: 'install_form' });
  });

  it('MySQL is not installed beside the panel MariaDB; PostgreSQL is not installed over a PostgreSQL panel', async () => {
    await expect(setup().actions.install('mysql', 'u')).rejects.toMatchObject({ reason: 'not_applicable' });
    await expect(setup({ panel: 'postgresql' }).actions.install('postgresql', 'u')).rejects.toMatchObject({ reason: 'panel_server' });
    const { actions, started } = setup({ panel: 'postgresql' });
    await actions.install('mysql', 'u');
    expect(started).toEqual([{ key: 'mysql', operation: 'install' }]);
  });

  it('AC-bgr-22: restart goes to the helper as a job', async () => {
    const { actions, started } = setup();
    await actions.restart('redis-queue', 'u');
    expect(started).toEqual([{ key: 'redis-queue', operation: 'restart' }]);
  });
});

describe('"Desinstalar" (RULE-bgr-10, AC-bgr-42)', () => {
  it('AC-bgr-42: BR-bgr-14: refused while apps use the server, listing them', async () => {
    const { actions, started } = setup({ apps: { postgresql: ['agenda-clinica', 'crm'] } });
    const refusal = actions.uninstall('postgresql', { purgeData: false }, 'u');
    await expect(refusal).rejects.toBeInstanceOf(ServerActionError);
    await expect(refusal).rejects.toMatchObject({ reason: 'apps_linked', detail: { apps: ['agenda-clinica', 'crm'] } });
    expect(started).toEqual([]);
  });

  it('AC-bgr-42: keeps the data by default: the helper removes the package only', async () => {
    const { actions, started, dumps } = setup();
    await actions.uninstall('postgresql', { purgeData: false }, 'u');
    expect(started).toEqual([{ key: 'postgresql', operation: 'remove' }]);
    expect(dumps.dumpDatabase).not.toHaveBeenCalled();
  });

  it('AC-bgr-42: deleting the data needs the typed name and dumps every database first', async () => {
    const { actions, started, dumps } = setup();
    await expect(actions.uninstall('postgresql', { purgeData: true, typedName: 'postgres' }, 'u')).rejects.toMatchObject({ reason: 'typed_name' });
    await actions.uninstall('postgresql', { purgeData: true, typedName: 'postgresql' }, 'u');
    expect(dumps.dumpDatabase.mock.calls.map(([input]) => (input as { source: { database: string } }).source.database)).toEqual(['crm', 'relatorios']);
    expect(dumps.dumpDatabase).toHaveBeenCalledWith(expect.objectContaining({ reason: 'uninstall_server', serverKey: 'postgresql', source: expect.objectContaining({ via: 'tcp', host: '127.0.0.1', port: 5432 }) }));
    expect(started).toEqual([{ key: 'postgresql', operation: 'purge' }]);
  });

  it('AC-bgr-42: a Redis purge dumps every key as JSONL first', async () => {
    const { actions, dumps, started } = setup();
    await actions.uninstall('redis-queue', { purgeData: true, typedName: 'redis-queue' }, 'u');
    expect(dumps.dumpRedis).toHaveBeenCalledWith(expect.objectContaining({ targetKind: 'redis_server', source: expect.objectContaining({ match: '*', port: 6380 }) }));
    expect(started).toEqual([{ key: 'redis-queue', operation: 'purge' }]);
  });

  it('AC-bgr-42: BR-bgr-15: a dump that fails deletes nothing', async () => {
    const { actions, started } = setup({ dumpFails: true });
    await expect(actions.uninstall('postgresql', { purgeData: true, typedName: 'postgresql' }, 'u')).rejects.toMatchObject({ reason: 'dump_failed', detail: { dumpCause: 'disk_full' } });
    expect(started).toEqual([]);
  });

  it('AC-bgr-42: the job ends: kept data leaves the row as removed; purged data forgets the server', async () => {
    const { actions, registry } = setup();
    expect(await actions.finish('postgresql', 'remove', [])).toEqual({ ok: true });
    expect(registry.records.get('postgresql')!.state).toBe('removed');
    expect(await actions.finish('redis-queue', 'purge', [])).toEqual({ ok: true });
    expect(registry.records.has('redis-queue')).toBe(false);
  });
});

describe('admin password and Redis cap (AC-bgr-22, RULE-bgr-12)', () => {
  it('AC-bgr-22: a new admin password through the server itself; no app changes', async () => {
    const { actions, registry, access, audit } = setup();
    await actions.changeAdminPassword('postgresql', 'u');
    expect(access.statements).toEqual([`ALTER ROLE "aioson_admin" PASSWORD 'New-admin-password-0123456789'`]);
    expect((await registry.adminCredential('postgresql'))!.password).toBe('New-admin-password-0123456789');
    await actions.changeAdminPassword('redis-queue', 'u');
    expect(access.redisCalls).toEqual(['password aioson_admin']);
    await flush();
    expect(audit.events.map((event) => [event.action, event.result])).toEqual([
      ['db_server_password_change', 'success'],
      ['db_server_password_change', 'success'],
    ]);
    expect(JSON.stringify(audit.events)).not.toContain('New-admin-password');
  });

  it('AC-bgr-22: the cap: a whole MB above what Redis uses and below the VPS memory, kept in its configuration', async () => {
    const { actions, access, registry, audit } = setup();
    await expect(actions.setMaxmemory('redis-queue', 50, 'u')).rejects.toMatchObject({ reason: 'maxmemory_range', detail: { minMb: 101, maxMb: 4095 } });
    await expect(actions.setMaxmemory('redis-queue', 4096, 'u')).rejects.toMatchObject({ reason: 'maxmemory_range' });
    await expect(actions.setMaxmemory('redis-queue', 300.5, 'u')).rejects.toMatchObject({ reason: 'maxmemory_range' });
    expect(await actions.setMaxmemory('redis-queue', 512, 'u')).toEqual({ maxmemoryMb: 512 });
    expect(access.redisCalls).toEqual(['maxmemory 512']);
    expect(registry.records.get('redis-queue')!.maxmemoryMb).toBe(512);
    await expect(actions.setMaxmemory('postgresql', 512, 'u')).rejects.toMatchObject({ reason: 'not_redis' });
    await flush();
    expect(audit.events.at(-1)).toMatchObject({ action: 'db_server_maxmemory_change', result: 'success', metadata: { server: 'redis-queue', maxmemoryMb: 512 } });
  });
});

describe('the audit of a job (AC-bgr-38)', () => {
  it('AC-bgr-38: install, restart and uninstall, each with its result', async () => {
    const { actions, audit } = setup();
    actions.auditJob({ id: '1', serverKey: 'postgresql', operation: 'install', state: 'succeeded' } as JobView, 'u');
    actions.auditJob({ id: '2', serverKey: 'postgresql', operation: 'restart', state: 'failed', error: { class: 'helper_failed', message: 'x' } } as JobView, 'u');
    actions.auditJob({ id: '3', serverKey: 'postgresql', operation: 'purge', state: 'succeeded' } as JobView, 'u');
    await flush();
    expect(audit.events.map((event) => [event.action, event.result, event.metadata])).toEqual([
      ['db_server_install', 'success', { server: 'postgresql', operation: 'install' }],
      ['db_server_restart', 'fail', { server: 'postgresql', operation: 'restart', state: 'failed' }],
      ['db_server_uninstall', 'success', { server: 'postgresql', operation: 'purge', purged: true }],
    ]);
  });
});
