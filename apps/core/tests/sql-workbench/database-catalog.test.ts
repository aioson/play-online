import { describe, expect, it, vi } from 'vitest';

import type { ServerAdminClient } from '../../src/db-servers/admin-client.js';
import { DatabaseCatalog } from '../../src/sql-workbench/database-catalog.js';
import { systemObjectsFor } from '../../src/sql-workbench/system-objects.js';

// bancos-gerenciados (RULE-bgr-02, RULE-bgr-18, F7, F11, AC-bgr-01, AC-bgr-47)
// — the tree lists only the databases the Play knows, grouped by origin, with
// the app (or "avulso") and never a system database.

const PLAY_URL = 'mysql://aioson:pw@127.0.0.1:3306/aioson_play_online';
const PLAY_TARGET = { provider: 'mysql' as const, host: '127.0.0.1', port: 3306, database: 'aioson_play_online' };

interface Records {
  apps: Array<{ id: bigint; slug: string; installDir: string; installSource: string; manifestSnapshot: unknown }>;
  appDatabases: Array<{ appId: bigint; kind: string; engine: string; databaseName: string; username: string; host: string; port: number }>;
  containers: Array<{ id: bigint; engine: string; databaseName: string; appId: bigint | null }>;
}

function fakePrisma(records: Records) {
  const appOf = (id: bigint | null) => records.apps.find((app) => app.id === id) ?? null;
  return {
    app: {
      findMany: vi.fn(async ({ where }: { where: { installSource: string } }) => records.apps.filter((app) => app.installSource === where.installSource)),
      findUnique: vi.fn(async ({ where }: { where: { slug: string } }) => records.apps.find((app) => app.slug === where.slug) ?? null),
    },
    appDatabase: {
      findMany: vi.fn(async () =>
        records.appDatabases.map((row) => ({ ...row, app: appOf(row.appId) })),
      ),
      findUnique: vi.fn(async ({ where }: { where: { appId: bigint } }) => records.appDatabases.find((row) => row.appId === where.appId) ?? null),
    },
    databaseService: {
      findMany: vi.fn(async () => records.containers.map((row) => ({ ...row, app: row.appId ? { slug: appOf(row.appId)!.slug } : null }))),
      findUnique: vi.fn(async ({ where }: { where: { id: bigint } }) => {
        const row = records.containers.find((container) => container.id === where.id);
        return row ? { ...row, app: row.appId ? { slug: appOf(row.appId)!.slug } : null } : null;
      }),
    },
  };
}

it('AC-vad-01 and AC-vad-02: Docker groups app databases by app and omits the platform server', async () => {
  const prisma = fakePrisma({
    apps: [{ id: 1n, slug: 'shop', installDir: '/apps/shop', installSource: 'play', manifestSnapshot: { name: 'Shop' } }],
    appDatabases: [{ appId: 1n, kind: 'container', engine: 'postgresql', databaseName: 'shop', username: 'shop', host: 'aioson-app-shop-db', port: 5432 }],
    containers: [],
  });
  const playEngine = vi.fn();
  const metadata = vi.fn(async () => ({ state: 'running' as const, version: '16.7', sizeBytes: 2048 }));
  const catalog = new DatabaseCatalog({
    prisma: prisma as never, playEngine, playTarget: () => PLAY_TARGET, playAdmin: vi.fn(),
    system: systemObjectsFor({ playDatabaseUrl: PLAY_URL }), appContainers: { metadata },
  });
  const result = await catalog.list();
  expect(result.platformReason).toBe('platform_protected');
  expect(result.origins.map(({ kind }) => kind)).toEqual(['app_container']);
  expect(result.origins[0]?.databases[0]).toMatchObject({
    key: 'app:shop', appLabel: 'Shop', engine: 'postgresql', containerStatus: { state: 'running', version: '16.7', sizeBytes: 2048 },
  });
  await expect(catalog.find('app:shop')).resolves.toMatchObject({ origin: 'app_container', ref: { appId: 1n, slug: 'shop' } });
  expect(playEngine).not.toHaveBeenCalled();
  expect(metadata).toHaveBeenCalledTimes(1);
});

function catalogOver(records: Records) {
  const admin: ServerAdminClient = {
    engine: 'mariadb',
    query: vi.fn(async () => [{ version: '10.11.6-MariaDB-0+deb12u1' }]) as ServerAdminClient['query'],
    execute: vi.fn(),
    close: vi.fn(),
  };
  return new DatabaseCatalog({
    prisma: fakePrisma(records) as never,
    playTarget: () => PLAY_TARGET,
    playEngine: async () => 'mariadb',
    playAdmin: () => admin,
    system: systemObjectsFor({ playDatabaseUrl: PLAY_URL }),
  });
}

const RECORDS: Records = {
  apps: [
    { id: 1n, slug: 'db-probe', installDir: '/opt/apps/db-probe', installSource: 'marketplace', manifestSnapshot: {} },
    { id: 2n, slug: 'flow-deck', installDir: '/opt/apps/flow-deck', installSource: 'github', manifestSnapshot: { database: 'app_flow_deck' } },
    { id: 3n, slug: 'crm', installDir: '/opt/apps/crm', installSource: 'marketplace', manifestSnapshot: {} },
    { id: 4n, slug: 'legacy', installDir: '/opt/apps/legacy', installSource: 'marketplace', manifestSnapshot: {} },
    { id: 5n, slug: 'loose-url', installDir: '/opt/apps/loose-url', installSource: 'marketplace', manifestSnapshot: {} },
  ],
  appDatabases: [
    { appId: 1n, kind: 'play_server', engine: 'mariadb', databaseName: 'aioson_app_db_probe', username: 'aioson_db_probe_1a2b3c4d', host: '127.0.0.1', port: 3306 },
    { appId: 3n, kind: 'external', engine: 'postgresql', databaseName: 'crm', username: 'crm', host: 'db.example.com', port: 5432 },
  ],
  containers: [
    { id: 70n, engine: 'postgres', databaseName: 'legacy_db', appId: 4n },
    { id: 71n, engine: 'mariadb', databaseName: 'reports', appId: null },
    { id: 72n, engine: 'mariadb', databaseName: 'aioson_auth', appId: null },
  ],
};

describe('the workbench catalog', () => {
  it('AC-bgr-01: groups the databases by origin — the Play server with its engine and version, containers, external', async () => {
    const catalog = await catalogOver(RECORDS).list();

    expect(catalog.origins.map((origin) => origin.kind)).toEqual(['play_server', 'container', 'external']);
    const play = catalog.origins[0]!;
    expect(play).toMatchObject({ engine: 'mariadb', version: '10.11.6', host: '127.0.0.1', port: 3306 });
    expect(play.databases.map((db) => [db.key, db.name, db.appSlug])).toEqual([
      ['app:db-probe', 'aioson_app_db_probe', 'db-probe'],
      ['app:flow-deck', 'app_flow_deck', 'flow-deck'],
    ]);
    expect(catalog.origins[1]!.databases.map((db) => [db.key, db.name, db.appSlug, db.engine])).toEqual([
      ['container:70', 'legacy_db', 'legacy', 'postgresql'],
      ['container:71', 'reports', null, 'mariadb'],
    ]);
    expect(catalog.origins[2]!.databases).toEqual([
      expect.objectContaining({ key: 'app:crm', name: 'crm', origin: 'external', host: 'db.example.com', engine: 'postgresql' }),
    ]);
  });

  it('AC-bgr-01 / RULE-bgr-01: system databases never appear, and the footer names the hidden ones', async () => {
    const catalog = await catalogOver(RECORDS).list();
    const names = catalog.origins.flatMap((origin) => origin.databases.map((db) => db.name));
    expect(names).not.toContain('aioson_auth');
    expect(names).not.toContain('aioson_play_online');
    expect(catalog.hiddenSystem).toEqual(['aioson_play_online', 'aioson_auth']);
  });

  it('RULE-bgr-02: a DATABASE_URL the Play never registered does not open', async () => {
    const catalog = catalogOver(RECORDS);
    const listed = (await catalog.list()).origins.flatMap((origin) => origin.databases.map((db) => db.appSlug));
    expect(listed).not.toContain('loose-url');
    expect(await catalog.find('app:loose-url')).toBeNull();
  });

  it('AC-bgr-47: a container database created before the servers is found by its key and opens', async () => {
    const entry = await catalogOver(RECORDS).find('container:70');
    expect(entry).toMatchObject({ key: 'container:70', origin: 'container', engine: 'postgresql', appSlug: 'legacy' });
    expect(entry?.ref).toEqual({ kind: 'container', databaseServiceId: 70n, appId: 4n });
  });

  it('finds an app database by the app, from its record or from the Repository channel', async () => {
    const catalog = catalogOver(RECORDS);
    expect((await catalog.find('app:db-probe'))?.ref.kind).toBe('app_record');
    expect(await catalog.find('app:flow-deck')).toMatchObject({ name: 'app_flow_deck', ref: { kind: 'repository' } });
  });

  it('refuses a key it does not know, a system container, and a malformed key', async () => {
    const catalog = catalogOver(RECORDS);
    expect(await catalog.find('container:72')).toBeNull();
    expect(await catalog.find('app:ghost')).toBeNull();
    expect(await catalog.find('app:../etc')).toBeNull();
    expect(await catalog.find('mysql')).toBeNull();
  });

  it('BR-bgr-18: an install that knows no database still answers the Play server origin, empty', async () => {
    const catalog = await catalogOver({ apps: [], appDatabases: [], containers: [] }).list();
    expect(catalog.origins).toHaveLength(1);
    expect(catalog.origins[0]!.databases).toEqual([]);
  });
});
