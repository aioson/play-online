import { describe, expect, it, vi } from 'vitest';

import { ConnectionResolver, CredentialUnavailableError } from '../../src/sql-workbench/connection-resolver.js';
import type { CatalogDatabase } from '../../src/sql-workbench/database-catalog.js';
import { systemObjectsFor } from '../../src/sql-workbench/system-objects.js';
import type { ContainerDatabaseLocation } from '../../src/app-database/container-database.js';

// bancos-gerenciados (RULE-bgr-26, AC-bgr-46) — every origin opens with a user
// limited to its database; the panel's credential and an administrator's never
// come out of the resolver.

const PLAY_URL = 'mysql://aioson:play-secret@127.0.0.1:3306/aioson_play_online';
const PLAY_TARGET = { provider: 'mysql' as const, host: '127.0.0.1', port: 3306, database: 'aioson_play_online' };

function resolverWith(env: Record<string, Record<string, string>>, container?: { publicPort: number | null }) {
  const workbenchUsers = { credentialFor: vi.fn(async () => ({ user: 'aioson_wb_12345678', password: 'wb-password' })) };
  const resolver = new ConnectionResolver({
    prisma: {
      databaseService: {
        findUnique: vi.fn(async () =>
          container
            ? {
                databaseName: 'legacy_db',
                username: 'appuser',
                publicPort: container.publicPort,
                internalHostname: 'legacy-db.db.internal',
                internalPort: 5432,
                credentials: [{ kind: 'primary', secretEncrypted: 'e', secretIv: 'i', secretAuthTag: 't' }],
              }
            : null,
        ),
      },
    } as never,
    playTarget: () => PLAY_TARGET,
    playUser: 'aioson',
    system: systemObjectsFor({ playDatabaseUrl: PLAY_URL }),
    workbenchUsers,
    readEnv: async (path) => env[path.replace(/\\/g, '/')] ?? {},
    decrypt: () => 'container-password',
  });
  return { resolver, workbenchUsers };
}

function appRecord(kind: 'play_server' | 'external', overrides: Partial<{ databaseName: string; username: string; host: string }> = {}): CatalogDatabase {
  const record = {
    kind,
    databaseName: overrides.databaseName ?? 'aioson_app_db_probe',
    username: overrides.username ?? 'aioson_db_probe_1a2b3c4d',
    host: overrides.host ?? '127.0.0.1',
    port: kind === 'external' ? 5432 : 3306,
  };
  return {
    key: 'app:db-probe',
    name: record.databaseName,
    origin: kind === 'external' ? 'external' : 'play_server',
    engine: kind === 'external' ? 'postgresql' : 'mariadb',
    appSlug: 'db-probe',
    appId: 1n,
    ref: { kind: 'app_record', appId: 1n, slug: 'db-probe', installDir: '/apps/db-probe', record },
  };
}

const ENV_PATH = '/apps/db-probe/.env';

it('AC-vad-12: distinguishes stopped and unreachable without touching credentials or leaking internal addresses', async () => {
  const locate = vi.fn<() => Promise<ContainerDatabaseLocation>>()
    .mockResolvedValueOnce({ state: 'stopped' })
    .mockResolvedValueOnce({ state: 'unreachable' })
    .mockResolvedValueOnce({ state: 'running', id: 'database-id', name: 'aioson-app-shop-db', address: '172.18.0.2', port: 5432 });
  const credentialFor = vi.fn().mockRejectedValue(new Error('unexpected secret in driver detail'));
  const resolver = new ConnectionResolver({
    prisma: {} as never, playTarget: () => PLAY_TARGET, playUser: 'aioson', system: systemObjectsFor({ playDatabaseUrl: PLAY_URL }),
    workbenchUsers: { credentialFor: vi.fn() }, appContainers: { databases: { locate }, users: { credentialFor } },
  });
  const entry: CatalogDatabase = {
    key: 'app:shop', name: 'shop', origin: 'app_container', engine: 'postgresql', appSlug: 'shop', appId: 1n,
    ref: { kind: 'app_container', appId: 1n, slug: 'shop', engine: 'postgresql', databaseName: 'shop', username: 'shop' },
  };
  await expect(resolver.resolve(entry)).rejects.toMatchObject({ reason: 'database_stopped' });
  await expect(resolver.resolve(entry)).rejects.toMatchObject({ reason: 'database_unreachable' });
  expect(credentialFor).not.toHaveBeenCalled();
  await expect(resolver.resolve(entry)).rejects.toMatchObject({ reason: 'access_failed', message: 'The app database access could not be prepared' });
});

describe('the credential the workbench opens a database with (RULE-bgr-26, AC-bgr-46)', () => {
  it("an app database the Play created opens with the app's own user, from its .env", async () => {
    const { resolver } = resolverWith({
      [ENV_PATH]: { DATABASE_URL: 'mysql://aioson_db_probe_1a2b3c4d:app%40pw@127.0.0.1:3306/aioson_app_db_probe' },
    });
    expect(await resolver.resolve(appRecord('play_server'))).toEqual({
      engine: 'mariadb',
      host: '127.0.0.1',
      port: 3306,
      database: 'aioson_app_db_probe',
      user: 'aioson_db_probe_1a2b3c4d',
      password: 'app@pw',
    });
  });

  it("a .env edited to the Play's own credential is refused, never used", async () => {
    const { resolver } = resolverWith({ [ENV_PATH]: { DATABASE_URL: 'mysql://aioson:play-secret@127.0.0.1:3306/aioson_app_db_probe' } });
    await expect(resolver.resolve(appRecord('play_server'))).rejects.toMatchObject({ reason: 'credential_mismatch' });
  });

  it('a .env that names another database is refused', async () => {
    const { resolver } = resolverWith({
      [ENV_PATH]: { DATABASE_URL: 'mysql://aioson_db_probe_1a2b3c4d:pw@127.0.0.1:3306/aioson_play_online' },
    });
    await expect(resolver.resolve(appRecord('play_server'))).rejects.toMatchObject({ reason: 'credential_mismatch' });
  });

  it('an app without DATABASE_URL has no credential to open with', async () => {
    const { resolver } = resolverWith({});
    await expect(resolver.resolve(appRecord('play_server'))).rejects.toBeInstanceOf(CredentialUnavailableError);
  });

  it('an external connection opens with the registered credential, even a superuser of its own server', async () => {
    const { resolver } = resolverWith({ [ENV_PATH]: { DATABASE_URL: 'postgresql://postgres:ext@db.example.com:5432/crm' } });
    const target = await resolver.resolve(appRecord('external', { databaseName: 'crm', username: 'postgres', host: 'db.example.com' }));
    expect(target).toMatchObject({ host: 'db.example.com', user: 'postgres', database: 'crm', engine: 'postgresql' });
  });

  it("an external record whose .env now points at the Play's own database is refused", async () => {
    const { resolver } = resolverWith({ [ENV_PATH]: { DATABASE_URL: 'mysql://someone:pw@127.0.0.1:3306/aioson_play_online' } });
    await expect(
      resolver.resolve(appRecord('external', { databaseName: 'aioson_play_online', host: '127.0.0.1' })),
    ).rejects.toMatchObject({ reason: 'system_credential' });
  });

  it('a container database opens with its own decrypted credential on its loopback port', async () => {
    const { resolver } = resolverWith({}, { publicPort: 3500 });
    const entry: CatalogDatabase = {
      key: 'container:70',
      name: 'legacy_db',
      origin: 'container',
      engine: 'postgresql',
      appSlug: 'legacy',
      appId: 4n,
      ref: { kind: 'container', databaseServiceId: 70n, appId: 4n },
    };
    expect(await resolver.resolve(entry)).toEqual({
      engine: 'postgresql',
      host: '127.0.0.1',
      port: 3500,
      database: 'legacy_db',
      user: 'appuser',
      password: 'container-password',
    });
  });

  it('a container that publishes no loopback port cannot be opened from the host', async () => {
    const { resolver } = resolverWith({}, { publicPort: null });
    const entry: CatalogDatabase = {
      key: 'container:71',
      name: 'legacy_db',
      origin: 'container',
      engine: 'mariadb',
      appSlug: null,
      appId: null,
      ref: { kind: 'container', databaseServiceId: 71n, appId: null },
    };
    await expect(resolver.resolve(entry)).rejects.toMatchObject({ reason: 'container_unpublished' });
  });

  it("the Repository channel's database opens with the workbench's own user, never the Play's", async () => {
    const { resolver, workbenchUsers } = resolverWith({});
    const entry: CatalogDatabase = {
      key: 'app:flow-deck',
      name: 'app_flow_deck',
      origin: 'play_server',
      engine: 'mariadb',
      appSlug: 'flow-deck',
      appId: 2n,
      ref: { kind: 'repository', appId: 2n, slug: 'flow-deck', databaseName: 'app_flow_deck' },
    };
    const target = await resolver.resolve(entry);
    expect(workbenchUsers.credentialFor).toHaveBeenCalledWith('app_flow_deck');
    expect(target).toMatchObject({ user: 'aioson_wb_12345678', host: '127.0.0.1', port: 3306, database: 'app_flow_deck' });
    expect(target.user).not.toBe('aioson');
    expect(target.password).not.toBe('play-secret');
  });
});
