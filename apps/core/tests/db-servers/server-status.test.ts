import { describe, expect, it } from 'vitest';

import type { HelperServer } from '../../src/db-servers/helper-client.js';
import type { InstallForm } from '../../src/db-servers/install-form.js';
import type { JobView } from '../../src/db-servers/server-jobs.js';
import { serverSignals } from '../../src/db-servers/server-signals.js';
import { ServerStatusReader, type PanelEngine } from '../../src/db-servers/server-status.js';
import type { UnitState } from '../../src/db-servers/systemd.js';
import { FakeAccess, FakeRegistry } from './fakes.js';

// bancos-gerenciados (CAP-bgr-servidores, CAP-bgr-sinais, AC-bgr-20,
// AC-bgr-23, AC-bgr-25) — the rows of Serviços and what asks for attention.

const CREDENTIAL = { user: 'aioson_admin', password: 'p', port: 5432 };

function setup(opts: { panel?: PanelEngine; form?: InstallForm; distro?: string; units?: Record<string, UnitState>; jobs?: Partial<Record<HelperServer, JobView>>; apps?: Partial<Record<HelperServer, string[]>>; disk?: number } = {}) {
  const registry = new FakeRegistry();
  const access = new FakeAccess();
  registry.add({ key: 'panel', engine: opts.panel ?? 'mariadb', state: 'panel', version: '10.6.23', port: 3306, unit: 'mariadb', dataDir: '/var/lib/mysql' });
  const reader = new ServerStatusReader({
    registry: registry as never,
    jobs: { active: async (key) => opts.jobs?.[key] ?? null, latest: async (key) => opts.jobs?.[key] ?? null },
    access,
    unitState: async (unit) => opts.units?.[unit] ?? 'unknown',
    installForm: () => opts.form ?? 'vps',
    panelEngine: async () => opts.panel ?? 'mariadb',
    panelUsage: async () => ({ databases: 3, dataBytes: 4_194_304 }),
    linkedApps: async (key) => opts.apps?.[key] ?? [],
    distro: () => opts.distro ?? 'ubuntu',
    diskPercent: async () => opts.disk ?? 40,
  });
  return { reader, registry, access };
}

const byKey = async (reader: ServerStatusReader) => Object.fromEntries((await reader.list()).map((row) => [row.key, row]));

describe('the rows of Serviços (AC-bgr-20)', () => {
  it("AC-bgr-20: the panel's MariaDB: version, app databases and data, no stop nor uninstall, with the reason", async () => {
    const { reader } = setup({ units: { mariadb: 'active' } });
    const rows = await byKey(reader);
    expect(rows.panel).toMatchObject({ engine: 'mariadb', state: 'panel', version: '10.6.23', usage: { databases: 3, dataBytes: 4_194_304 }, reason: 'panel_server', actions: ['detail', 'logs'] });
    expect(rows.panel!.actions).not.toContain('uninstall');
    expect(rows.panel!.actions).not.toContain('restart');
  });

  it('AC-bgr-20: PostgreSQL not installed offers "Instalar"; MySQL is "não se aplica" beside the panel MariaDB', async () => {
    const rows = await byKey(setup().reader);
    expect(rows.postgresql).toMatchObject({ state: 'not_installed', version: null, actions: ['install'] });
    expect(rows.mysql).toMatchObject({ state: 'not_applicable', reason: 'panel_mariadb', actions: [] });
    expect(rows['redis-cache']).toMatchObject({ engine: 'redis', state: 'not_installed', actions: ['install'] });
  });

  it("BR-bgr-07: on a PostgreSQL panel, MySQL offers to install, naming the distribution's engine", async () => {
    const rows = await byKey(setup({ panel: 'postgresql', distro: 'debian' }).reader);
    expect(rows.mysql).toMatchObject({ state: 'not_installed', packageEngine: 'mariadb', actions: ['install'] });
    expect(rows.postgresql).toMatchObject({ state: 'not_applicable', reason: 'is_panel' });
    expect((await byKey(setup({ panel: 'postgresql', distro: 'ubuntu' }).reader)).mysql!.packageEngine).toBe('mysql');
  });

  it('AC-bgr-20: an installed PostgreSQL: running, its version, databases and data, the apps bound to it, every action', async () => {
    const { reader, registry } = setup({ units: { 'postgresql@14-main': 'active' }, apps: { postgresql: ['agenda-clinica'] } });
    registry.add({ key: 'postgresql', engine: 'postgresql', version: '14.13', port: 5432, unit: 'postgresql@14-main', dataDir: '/var/lib/postgresql/14/main' }, CREDENTIAL);
    expect((await byKey(reader)).postgresql).toMatchObject({
      state: 'running',
      version: '14.13',
      usage: { databases: 2, dataBytes: 8_388_608, diskPercent: 40 },
      apps: ['agenda-clinica'],
      actions: ['detail', 'restart', 'uninstall', 'logs', 'change_password'],
    });
  });

  it('AC-bgr-20: Redis: the memory used against the cap, and "Ajustar teto"', async () => {
    const { reader, registry } = setup({ units: { 'redis-server@queue': 'active' } });
    registry.add({ key: 'redis-queue', engine: 'redis', version: '6.0.16', port: 6380, unit: 'redis-server@queue' }, { ...CREDENTIAL, port: 6380 });
    const row = (await byKey(reader))['redis-queue']!;
    expect(row.usage).toMatchObject({ memoryUsedBytes: 100 * 1024 * 1024, maxmemoryBytes: 256 * 1024 * 1024 });
    expect(row.actions).toContain('set_maxmemory');
  });

  it('AC-bgr-20, AC-bgr-21, AC-bgr-42: an install running shows its progress; a removed server keeps its data and offers to install again', async () => {
    const job = { id: '1', serverKey: 'postgresql', operation: 'install', state: 'apt_wait', step: 'apt_wait', steps: [], error: null, createdAt: '', finishedAt: null } as JobView;
    const { reader } = setup({ jobs: { postgresql: job } });
    expect((await byKey(reader)).postgresql).toMatchObject({ state: 'installing', job: { state: 'apt_wait' } });
    const second = setup();
    second.registry.add({ key: 'redis-cache', engine: 'redis', state: 'removed', port: 6379 });
    expect((await byKey(second.reader))['redis-cache']).toMatchObject({ state: 'removed', reason: 'data_kept', actions: ['install'] });
  });

  it('AC-bgr-23: a VPS without the sockets asks for install.sh; the image installs nothing', async () => {
    expect((await byKey(setup({ form: 'legacy_vps' }).reader)).postgresql).toMatchObject({ state: 'not_installed', reason: 'legacy_vps', actions: [] });
    expect((await byKey(setup({ form: 'image' }).reader)).postgresql).toMatchObject({ reason: 'image', actions: [] });
  });
});

describe('"Pede atenção" (AC-bgr-25)', () => {
  it('AC-bgr-25: a server that is down, naming the apps without their database', async () => {
    const { reader, registry } = setup({ units: { 'postgresql@14-main': 'failed' }, apps: { postgresql: ['agenda-clinica'] } });
    registry.add({ key: 'postgresql', engine: 'postgresql', port: 5432, unit: 'postgresql@14-main' }, CREDENTIAL);
    expect(serverSignals(await reader.list())).toEqual([{ kind: 'server_down', target: 'postgresql', apps: ['agenda-clinica'], actions: ['restart', 'logs'] }]);
  });

  it('AC-bgr-25: a Redis at 90 % of its cap or more; for the queue, its keys', async () => {
    const { reader, registry, access } = setup({ units: { 'redis-server@queue': 'active' } });
    registry.add({ key: 'redis-queue', engine: 'redis', port: 6380, unit: 'redis-server@queue' }, { ...CREDENTIAL, port: 6380 });
    access.memory = { usedBytes: 231 * 1024 * 1024, maxBytes: 256 * 1024 * 1024 };
    expect(serverSignals(await reader.list())).toEqual([{ kind: 'redis_near_cap', target: 'redis-queue', percent: 90, actions: ['queue_keys', 'detail'] }]);
  });

  it('AC-bgr-25: a data disk at 85 % or more', async () => {
    const { reader } = setup({ units: { mariadb: 'active' }, disk: 85 });
    expect(serverSignals(await reader.list())).toEqual([{ kind: 'disk_full', target: 'panel', percent: 85, actions: ['detail'] }]);
  });

  it('AC-bgr-25: nothing to say, no block', async () => {
    const { reader, registry } = setup({ units: { mariadb: 'active', 'redis-server@cache': 'active' }, disk: 84 });
    registry.add({ key: 'redis-cache', engine: 'redis', port: 6379, unit: 'redis-server@cache' }, { ...CREDENTIAL, port: 6379 });
    expect(serverSignals(await reader.list())).toEqual([]);
  });
});
